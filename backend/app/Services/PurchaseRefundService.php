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
    public function createPending(
        int $userId,
        Operation $purchase,
        string $amount,
        ?string $expectedAt,
        string $idempotencyKey,
    ): Operation {
        return DB::transaction(function () use ($userId, $purchase, $amount, $expectedAt, $idempotencyKey): Operation {
            User::query()->lockForUpdate()->findOrFail($userId);
            $purchase = Operation::query()->where('user_id', $userId)->lockForUpdate()->findOrFail($purchase->id);

            if ($purchase->operation_type !== 'PURCHASE' || $purchase->state !== 'REALIZED') {
                throw new FinancialInvariantViolation('Só é possível registar reembolso pendente de uma compra realizada.');
            }
            if (Operation::query()->where('user_id', $userId)->where('operation_type', 'PURCHASE_REVERSAL')->where('source_operation_id', $purchase->id)->exists()) {
                throw new FinancialInvariantViolation('Uma compra cancelada não pode receber um reembolso.');
            }

            $normalizedAmount = bcadd($amount, '0.0000', 4);
            if (bccomp($normalizedAmount, '0.0000', 4) <= 0) {
                throw new FinancialInvariantViolation('O valor do reembolso deve ser positivo.');
            }
            $payloadHash = hash('sha256', json_encode([
                'action' => 'PENDING_PURCHASE_REFUND',
                'purchase_operation_id' => (int) $purchase->id,
                'amount' => $normalizedAmount,
                'expected_at' => $expectedAt,
            ], JSON_THROW_ON_ERROR));

            $existing = Operation::query()->where('user_id', $userId)->where('idempotency_key', $idempotencyKey)->lockForUpdate()->first();
            if ($existing !== null) {
                if ($existing->operation_type !== 'PURCHASE_REFUND' || (int) $existing->source_operation_id !== (int) $purchase->id
                    || ! hash_equals((string) $existing->idempotency_payload_hash, $payloadHash)) {
                    throw new FinancialInvariantViolation('A chave de idempotência já foi utilizada com outro pedido.');
                }
                return $existing->load(['entries.invoice', 'entries.account', 'source']);
            }

            $reserved = (string) Operation::query()
                ->where('user_id', $userId)
                ->where('operation_type', 'PURCHASE_REFUND')
                ->where('source_operation_id', $purchase->id)
                ->whereIn('state', ['PENDING', 'REALIZED'])
                ->sum('amount');
            $remaining = bcsub((string) $purchase->amount, $reserved, 4);
            if (bccomp($normalizedAmount, $remaining, 4) > 0) {
                throw new FinancialInvariantViolation('O total dos reembolsos recebidos e pendentes não pode exceder o valor original da compra.');
            }

            return Operation::query()->create([
                'user_id' => $userId,
                'category_id' => $purchase->category_id,
                'operation_type' => 'PURCHASE_REFUND',
                'state' => 'PENDING',
                'amount' => $normalizedAmount,
                'description' => 'Reembolso pendente: '.($purchase->description ?: 'Compra no cartão'),
                'transaction_at' => now()->toDateString(),
                'planned_at' => $expectedAt,
                'source_operation_id' => $purchase->id,
                'idempotency_key' => $idempotencyKey,
                'idempotency_payload_hash' => $payloadHash,
            ])->load(['entries', 'source']);
        });
    }

    public function confirmPending(
        int $userId,
        Operation $refund,
        string $destinationType,
        int $destinationId,
        string $refundedAt,
    ): Operation {
        return DB::transaction(function () use ($userId, $refund, $destinationType, $destinationId, $refundedAt): Operation {
            User::query()->lockForUpdate()->findOrFail($userId);
            $refund = Operation::query()->where('user_id', $userId)->lockForUpdate()->with('entries')->findOrFail($refund->id);
            if ($refund->operation_type !== 'PURCHASE_REFUND' || $refund->source_operation_id === null) {
                throw new FinancialInvariantViolation('A operação não é um reembolso de compra válido.');
            }
            $purchase = Operation::query()->where('user_id', $userId)->lockForUpdate()->findOrFail($refund->source_operation_id);
            if ($purchase->operation_type !== 'PURCHASE' || $purchase->state !== 'REALIZED') {
                throw new FinancialInvariantViolation('A compra original não está disponível para confirmação.');
            }

            if ($refund->state === 'REALIZED') {
                $entry = $refund->entries->first();
                $sameDestination = $entry !== null && (
                    ($destinationType === 'ACCOUNT' && (int) $entry->account_id === $destinationId && $entry->invoice_id === null)
                    || ($destinationType === 'INVOICE' && (int) $entry->invoice_id === $destinationId && $entry->account_id === null)
                );
                if ($sameDestination && $refund->effective_at?->toDateString() === $refundedAt) {
                    return $refund->load(['entries.invoice', 'entries.account', 'source']);
                }
                throw new FinancialInvariantViolation('Este reembolso já foi confirmado com outro destino ou data.');
            }
            if ($refund->state !== 'PENDING' || $refund->entries->isNotEmpty()) {
                throw new FinancialInvariantViolation('Só um reembolso pendente sem efeitos financeiros pode ser confirmado.');
            }

            $entryAttributes = [
                'user_id' => $userId,
                'operation_id' => $refund->id,
                'amount' => $refund->amount,
                'effect' => 'INCREASE',
                'state' => 'REALIZED',
                'effective_at' => $refundedAt,
            ];
            $accountId = null;
            if ($destinationType === 'ACCOUNT') {
                $account = FinancialAccount::query()->where('user_id', $userId)->lockForUpdate()->findOrFail($destinationId);
                if ($account->status !== 'ACTIVE') {
                    throw new FinancialInvariantViolation('A conta de destino não está ativa.');
                }
                $accountId = (int) $account->id;
                $entryAttributes['account_id'] = $accountId;
            } elseif ($destinationType === 'INVOICE') {
                $invoice = CardInvoice::query()->where('user_id', $userId)->lockForUpdate()->findOrFail($destinationId);
                $purchaseCardIds = PurchaseAllocation::query()
                    ->join('card_invoices', 'card_invoices.id', '=', 'purchase_allocations.invoice_id')
                    ->where('purchase_allocations.purchase_operation_id', $purchase->id)
                    ->where('card_invoices.user_id', $userId)
                    ->distinct()
                    ->pluck('card_invoices.card_id');
                if (! $purchaseCardIds->contains((int) $invoice->card_id)) {
                    throw new FinancialInvariantViolation('O crédito deve ser aplicado a uma fatura do mesmo cartão da compra original.');
                }
                Card::query()->where('user_id', $userId)->lockForUpdate()->findOrFail($invoice->card_id);
                $entryAttributes['invoice_id'] = $invoice->id;
            } else {
                throw new FinancialInvariantViolation('Destino de reembolso inválido.');
            }

            $refund->update([
                'state' => 'REALIZED',
                'account_id' => $accountId,
                'effective_at' => $refundedAt,
                'planned_at' => null,
                'transaction_at' => $refundedAt,
                'description' => 'Reembolso recebido: '.($purchase->description ?: 'Compra no cartão'),
            ]);
            FinancialEntry::query()->create($entryAttributes);

            return $refund->fresh()->load(['entries.invoice', 'entries.account', 'source']);
        });
    }

    public function cancelPending(int $userId, Operation $refund): Operation
    {
        return DB::transaction(function () use ($userId, $refund): Operation {
            User::query()->lockForUpdate()->findOrFail($userId);
            $refund = Operation::query()->where('user_id', $userId)->lockForUpdate()->with('entries')->findOrFail($refund->id);
            if ($refund->operation_type !== 'PURCHASE_REFUND' || $refund->source_operation_id === null) {
                throw new FinancialInvariantViolation('A operação não é um reembolso pendente válido.');
            }
            if ($refund->state === 'CANCELLED') return $refund;
            if ($refund->state !== 'PENDING' || $refund->entries->isNotEmpty()) {
                throw new FinancialInvariantViolation('Só um reembolso pendente pode ser cancelado.');
            }
            $refund->update(['state' => 'CANCELLED']);
            return $refund->fresh()->load(['entries', 'source']);
        });
    }

    public function refund(
        int $userId,
        Operation $purchase,
        string $amount,
        string $destinationType,
        int $destinationId,
        string $refundedAt,
        ?string $idempotencyKey = null,
    ): Operation {
        return DB::transaction(function () use ($userId, $purchase, $amount, $destinationType, $destinationId, $refundedAt, $idempotencyKey): Operation {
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
                ->whereIn('state', ['PENDING', 'REALIZED'])
                ->sum('amount');
            $remainingRefundable = bcsub((string) $purchase->amount, $alreadyRefunded, 4);

            if (bccomp($normalizedAmount, $remainingRefundable, 4) > 0) {
                throw new FinancialInvariantViolation('O valor acumulado das devoluções não pode exceder o valor original da compra.');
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

                $entryAttributes['invoice_id'] = $invoice->id;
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
            FinancialEntry::query()->create($entryAttributes);

            return $refund->load(['entries.invoice', 'entries.account', 'source']);
        });
    }
}
