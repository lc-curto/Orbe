<?php

declare(strict_types=1);

namespace App\Services;

use App\Exceptions\FinancialInvariantViolation;
use App\Models\Card;
use App\Models\CardInvoice;
use App\Models\FinancialEntry;
use App\Models\Operation;
use App\Models\PaymentAllocation;
use App\Models\PurchaseAllocation;
use App\Models\User;
use Illuminate\Support\Facades\DB;

final class PurchaseCancellationService
{
    public function cancel(int $userId, Operation $purchase, ?string $idempotencyKey = null): Operation
    {
        return DB::transaction(function () use ($userId, $purchase, $idempotencyKey): Operation {
            User::query()->lockForUpdate()->findOrFail($userId);

            $purchase = Operation::query()
                ->where('user_id', $userId)
                ->lockForUpdate()
                ->findOrFail($purchase->id);

            if ($purchase->operation_type !== 'PURCHASE' || $purchase->state !== 'REALIZED') {
                throw new FinancialInvariantViolation('Só uma compra de cartão realizada pode ser cancelada.');
            }

            $payloadHash = hash('sha256', json_encode([
                'action' => 'CANCEL_PURCHASE',
                'purchase_operation_id' => (int) $purchase->id,
            ], JSON_THROW_ON_ERROR));

            if ($idempotencyKey !== null) {
                $existing = Operation::query()
                    ->where('user_id', $userId)
                    ->where('idempotency_key', $idempotencyKey)
                    ->lockForUpdate()
                    ->first();

                if ($existing !== null) {
                    if ($existing->operation_type !== 'PURCHASE_REVERSAL'
                        || (int) $existing->source_operation_id !== (int) $purchase->id
                        || ! hash_equals((string) $existing->idempotency_payload_hash, $payloadHash)) {
                        throw new FinancialInvariantViolation('A chave de idempotência já foi utilizada com outro pedido.');
                    }

                    return $existing->load(['entries.invoice', 'source']);
                }
            }

            $hasRefund = Operation::query()
                ->where('user_id', $userId)
                ->where('operation_type', 'PURCHASE_REFUND')
                ->where('state', 'REALIZED')
                ->where('source_operation_id', $purchase->id)
                ->exists();

            if ($hasRefund) {
                throw new FinancialInvariantViolation('Esta compra já tem uma devolução registada; não pode ser cancelada integralmente.');
            }

            $alreadyReversed = Operation::query()
                ->where('user_id', $userId)
                ->where('operation_type', 'PURCHASE_REVERSAL')
                ->where('source_operation_id', $purchase->id)
                ->exists();

            if ($alreadyReversed) {
                throw new FinancialInvariantViolation('Esta compra já foi cancelada ou revertida.');
            }

            $allocations = PurchaseAllocation::query()
                ->where('purchase_operation_id', $purchase->id)
                ->with('invoice')
                ->orderBy('id')
                ->lockForUpdate()
                ->get();

            if ($allocations->isEmpty()) {
                throw new FinancialInvariantViolation('A compra não possui prestações/faturas para reverter.');
            }

            $allocationTotal = '0.0000';
            $today = now()->toDateString();
            $invoicesByAllocation = [];

            foreach ($allocations as $allocation) {
                $invoice = CardInvoice::query()
                    ->where('user_id', $userId)
                    ->lockForUpdate()
                    ->findOrFail($allocation->invoice_id);

                Card::query()
                    ->where('user_id', $userId)
                    ->lockForUpdate()
                    ->findOrFail($invoice->card_id);

                if (! in_array(strtoupper((string) $invoice->cycle_state), ['OPEN', 'PLANNED'], true)
                    || $invoice->period_end->toDateString() < $today) {
                    throw new FinancialInvariantViolation('Compra com fatura fechada: é necessário registar uma devolução/crédito, não um cancelamento simples.');
                }

                $entry = FinancialEntry::query()
                    ->where('user_id', $userId)
                    ->where('operation_id', $purchase->id)
                    ->where('purchase_allocation_id', $allocation->id)
                    ->where('invoice_id', $invoice->id)
                    ->where('effect', 'DECREASE')
                    ->where('state', 'REALIZED')
                    ->lockForUpdate()
                    ->first();

                if ($entry === null) {
                    throw new FinancialInvariantViolation('A prestação original não tem um lançamento válido para reversão.');
                }

                $allocatedAmount = (string) PaymentAllocation::query()
                    ->where('obligation_entry_id', $entry->id)
                    ->sum('amount');

                $reversedAmount = (string) DB::table('payment_reversal_allocations as pra')
                    ->join('payment_allocations as pa', 'pa.id', '=', 'pra.original_payment_allocation_id')
                    ->where('pa.obligation_entry_id', $entry->id)
                    ->sum('pra.amount');

                if (bccomp($reversedAmount, $allocatedAmount, 4) > 0) {
                    throw new FinancialInvariantViolation('O valor revertido excede o total de pagamentos alocados à compra.');
                }

                $netPaidAmount = bcsub($allocatedAmount, $reversedAmount, 4);

                if (bccomp($netPaidAmount, '0.0000', 4) > 0) {
                    throw new FinancialInvariantViolation('A compra tem valor efetivamente pago; use o fluxo de devolução/reversão avançada.');
                }

                $invoicesByAllocation[$allocation->id] = $invoice;
                $allocationTotal = bcadd($allocationTotal, (string) $allocation->amount, 4);
            }

            if (bccomp($allocationTotal, (string) $purchase->amount, 4) !== 0) {
                throw new FinancialInvariantViolation('O total das prestações não corresponde ao valor original da compra.');
            }

            $reversal = Operation::query()->create([
                'user_id' => $userId,
                'category_id' => $purchase->category_id,
                'operation_type' => 'PURCHASE_REVERSAL',
                'state' => 'REALIZED',
                'amount' => bcadd((string) $purchase->amount, '0.0000', 4),
                'description' => 'Cancelamento de compra: '.($purchase->description ?: 'Compra no cartão'),
                'effective_at' => now(),
                'transaction_at' => now(),
                'source_operation_id' => $purchase->id,
                'idempotency_key' => $idempotencyKey,
                'idempotency_payload_hash' => $idempotencyKey === null ? null : $payloadHash,
            ]);

            foreach ($allocations as $allocation) {
                $invoice = $invoicesByAllocation[$allocation->id];

                FinancialEntry::query()->create([
                    'user_id' => $userId,
                    'operation_id' => $reversal->id,
                    'invoice_id' => $invoice->id,
                    'purchase_allocation_id' => $allocation->id,
                    'amount' => bcadd((string) $allocation->amount, '0.0000', 4),
                    'effect' => 'INCREASE',
                    'state' => 'REALIZED',
                    'effective_at' => now(),
                ]);
            }

            return $reversal->load(['entries.invoice', 'source']);
        });
    }
}
