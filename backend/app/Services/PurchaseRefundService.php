<?php

declare(strict_types=1);

namespace App\Services;

use App\Exceptions\FinancialInvariantViolation;
use App\Models\Card;
use App\Models\CardInvoice;
use App\Models\FinancialAccount;
use App\Models\FinancialEntry;
use App\Models\Operation;
use App\Models\PurchaseAllocation;
use App\Models\User;
use Illuminate\Support\Facades\DB;

final class PurchaseRefundService
{
    public function refund(
        int $userId,
        Operation $purchase,
        string $amount,
        string $destinationType,
        int $destinationId,
        string $refundedAt,
        ?string $idempotencyKey = null,
        string $installmentPlanAction = 'KEEP',
        ?string $newInstallmentAmount = null,
        ?int $cancelledInstallmentsCount = null,
        ?PurchasePlanAdjustmentService $planAdjustmentService = null,
        ?array $installmentAdjustments = null,
    ): Operation {
        return DB::transaction(function () use ($userId, $purchase, $amount, $destinationType, $destinationId, $refundedAt, $idempotencyKey, $installmentPlanAction, $newInstallmentAmount, $cancelledInstallmentsCount, $planAdjustmentService, $installmentAdjustments): Operation {
            User::query()->lockForUpdate()->findOrFail($userId);

            $purchase = Operation::query()
                ->where('user_id', $userId)
                ->lockForUpdate()
                ->findOrFail($purchase->id);

            if ($purchase->operation_type !== 'PURCHASE' || $purchase->state !== 'REALIZED') {
                throw new FinancialInvariantViolation('Só é possível devolver uma compra de cartão realizada.');
            }

            if (Operation::query()
                ->where('user_id', $userId)
                ->where('operation_type', 'PURCHASE_REVERSAL')
                ->where('source_operation_id', $purchase->id)
                ->exists()) {
                throw new FinancialInvariantViolation('Uma compra cancelada não pode receber uma devolução adicional.');
            }

            $normalizedAmount = bcadd($amount, '0.0000', 4);
            $payloadHash = hash('sha256', json_encode([
                'action' => 'REFUND_PURCHASE',
                'purchase_operation_id' => (int) $purchase->id,
                'amount' => $normalizedAmount,
                'destination_type' => $destinationType,
                'destination_id' => $destinationId,
                'refunded_at' => $refundedAt,
                'installment_plan_action' => $installmentPlanAction,
                'new_installment_amount' => $newInstallmentAmount,
                'cancelled_installments_count' => $cancelledInstallmentsCount,
                'installment_adjustments' => collect($installmentAdjustments ?? [])->sortBy('allocation_id')->values()->all(),
            ], JSON_THROW_ON_ERROR));

            if ($idempotencyKey !== null) {
                $existing = Operation::query()
                    ->where('user_id', $userId)
                    ->where('idempotency_key', $idempotencyKey)
                    ->lockForUpdate()
                    ->first();

                if ($existing !== null) {
                    if ($existing->operation_type !== 'PURCHASE_REFUND'
                        || (int) $existing->source_operation_id !== (int) $purchase->id
                        || ! hash_equals((string) $existing->idempotency_payload_hash, $payloadHash)) {
                        throw new FinancialInvariantViolation('A chave de idempotência já foi utilizada com outro pedido.');
                    }

                    return $existing->load(['entries.invoice', 'entries.account', 'source']);
                }
            }

            if (bccomp($normalizedAmount, '0.0000', 4) <= 0) {
                throw new FinancialInvariantViolation('O valor da devolução deve ser positivo.');
            }

            $alreadyRefunded = (string) Operation::query()
                ->where('user_id', $userId)
                ->where('operation_type', 'PURCHASE_REFUND')
                ->where('source_operation_id', $purchase->id)
                ->where('state', 'REALIZED')
                ->sum('amount');
            $remainingRefundable = bcsub((string) $purchase->amount, $alreadyRefunded, 4);

            if (bccomp($normalizedAmount, $remainingRefundable, 4) > 0) {
                throw new FinancialInvariantViolation('O total das devoluções efetivadas não pode exceder o valor original da compra.');
            }

            $entryAttributes = [
                'user_id' => $userId,
                'amount' => $normalizedAmount,
                'effect' => 'INCREASE',
                'state' => 'REALIZED',
                'effective_at' => $refundedAt,
            ];

            if ($destinationType === 'ACCOUNT') {
                $account = FinancialAccount::query()
                    ->where('user_id', $userId)
                    ->lockForUpdate()
                    ->findOrFail($destinationId);

                if ($account->status !== 'ACTIVE') {
                    throw new FinancialInvariantViolation('A conta de destino não está ativa.');
                }

                $entryAttributes['account_id'] = $account->id;
            } elseif ($destinationType === 'INVOICE') {
                $invoice = CardInvoice::query()
                    ->where('user_id', $userId)
                    ->lockForUpdate()
                    ->findOrFail($destinationId);

                $purchaseCardIds = PurchaseAllocation::query()
                    ->join('card_invoices', 'card_invoices.id', '=', 'purchase_allocations.invoice_id')
                    ->where('purchase_allocations.purchase_operation_id', $purchase->id)
                    ->where('card_invoices.user_id', $userId)
                    ->distinct()
                    ->pluck('card_invoices.card_id');

                if (! $purchaseCardIds->contains((int) $invoice->card_id)) {
                    throw new FinancialInvariantViolation('O crédito deve ser aplicado a uma fatura do mesmo cartão da compra original.');
                }

                Card::query()
                    ->where('user_id', $userId)
                    ->lockForUpdate()
                    ->findOrFail($invoice->card_id);

                if ($installmentPlanAction === 'KEEP') {
                    $entryAttributes['invoice_id'] = $invoice->id;
                }
            } else {
                throw new FinancialInvariantViolation('Destino de devolução inválido.');
            }

            $refund = Operation::query()->create([
                'user_id' => $userId,
                'category_id' => $purchase->category_id,
                'operation_type' => 'PURCHASE_REFUND',
                'state' => 'REALIZED',
                'amount' => $normalizedAmount,
                'description' => 'Devolução de compra: '.($purchase->description ?: 'Compra no cartão'),
                'effective_at' => $refundedAt,
                'transaction_at' => $refundedAt,
                'account_id' => $destinationType === 'ACCOUNT' ? $destinationId : null,
                'source_operation_id' => $purchase->id,
                'idempotency_key' => $idempotencyKey,
                'idempotency_payload_hash' => $idempotencyKey === null ? null : $payloadHash,
            ]);

            $entryAttributes['operation_id'] = $refund->id;
            if ($destinationType === 'ACCOUNT' || $installmentPlanAction === 'KEEP') {
                FinancialEntry::query()->create($entryAttributes);
            }

            if ($installmentPlanAction !== 'KEEP') {
                ($planAdjustmentService ?? app(PurchasePlanAdjustmentService::class))->apply(
                    $userId,
                    $purchase,
                    $refund,
                    $installmentPlanAction,
                    $normalizedAmount,
                    $refundedAt,
                    $newInstallmentAmount,
                    $cancelledInstallmentsCount,
                    $installmentAdjustments,
                );
            }

            return $refund->load(['entries.invoice', 'entries.account', 'source', 'planAdjustment.items.allocation.invoice']);
        });
    }
}
