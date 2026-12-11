<?php

declare(strict_types=1);

namespace App\Services;

use App\Exceptions\FinancialInvariantViolation;
use App\Models\CardInvoice;
use App\Models\FinancialEntry;
use App\Models\Operation;
use App\Models\PaymentAllocation;
use App\Models\PaymentReversalAllocation;
use App\Models\User;
use Illuminate\Support\Facades\DB;

final class CardInvoicePaymentReversalService
{
    /** @return array{reversed_allocations:int,already_reversed:bool,reversal_operation_id?:int} */
    public function reverse(int $userId, int $invoiceId, int $paymentId, string $idempotencyKey): array
    {
        return DB::transaction(function () use ($userId, $invoiceId, $paymentId, $idempotencyKey): array {
            User::query()->lockForUpdate()->findOrFail($userId);

            $invoice = CardInvoice::query()
                ->where('user_id', $userId)
                ->lockForUpdate()
                ->findOrFail($invoiceId);

            $payment = Operation::query()
                ->where('user_id', $userId)
                ->where('operation_type', 'INVOICE_PAYMENT')
                ->lockForUpdate()
                ->findOrFail($paymentId);

            $idempotencyHash = hash('sha256', $idempotencyKey);
            $previous = Operation::query()
                ->where('user_id', $userId)
                ->where('operation_type', 'PAYMENT_REVERSAL')
                ->where('idempotency_key', 'like', $idempotencyHash.'-%')
                ->with('entries')
                ->get();

            if ($previous->isNotEmpty()) {
                if ($previous->contains(fn (Operation $operation): bool => (int) $operation->source_operation_id !== $payment->id)) {
                    throw new FinancialInvariantViolation('A chave de idempotência já foi utilizada noutro pagamento/fatura.');
                }

                $previousInvoiceIds = $previous
                    ->flatMap(fn (Operation $operation) => $operation->entries->pluck('invoice_id'))
                    ->filter()
                    ->unique()
                    ->values();

                if (!$previousInvoiceIds->contains($invoice->id)) {
                    throw new FinancialInvariantViolation('A chave de idempotência já foi utilizada noutro pagamento/fatura.');
                }

                return [
                    'reversed_allocations' => PaymentReversalAllocation::query()
                        ->whereIn('reversal_operation_id', $previous->pluck('id'))
                        ->count(),
                    'already_reversed' => true,
                    'reversal_operation_id' => (int) $previous->first()->id,
                ];
            }

            $allocations = PaymentAllocation::query()
                ->where('payment_operation_id', $payment->id)
                ->whereHas('obligationEntry', fn ($query) => $query
                    ->where('invoice_id', $invoice->id)
                    ->where('user_id', $userId))
                ->with(['settlementEntry', 'obligationEntry'])
                ->withSum('reversals as reversed_amount', 'amount')
                ->lockForUpdate()
                ->get();

            if ($allocations->isEmpty()) {
                throw new FinancialInvariantViolation('O pagamento não tem alocações nesta fatura.');
            }

            $toReverse = [];
            $total = '0.0000';

            foreach ($allocations as $allocation) {
                $settlement = $allocation->settlementEntry;
                $obligation = $allocation->obligationEntry;

                if ($settlement === null || $obligation === null
                    || $settlement->user_id !== $userId || $obligation->user_id !== $userId
                    || (int) $settlement->account_id !== (int) $payment->account_id) {
                    throw new FinancialInvariantViolation('A alocação do pagamento não é válida para esta fatura/conta.');
                }

                $alreadyReversed = (string) ($allocation->reversed_amount ?? '0.0000');
                $remaining = bcsub((string) $allocation->amount, $alreadyReversed, 4);

                if (bccomp($remaining, '0', 4) <= 0) {
                    continue;
                }

                $toReverse[] = [
                    'allocation' => $allocation,
                    'settlement' => $settlement,
                    'obligation' => $obligation,
                    'amount' => $remaining,
                ];
                $total = bcadd($total, $remaining, 4);
            }

            if (bccomp($total, '0', 4) <= 0) {
                return ['reversed_allocations' => 0, 'already_reversed' => true];
            }

            $operationKey = $idempotencyHash.'-invoice-'.$invoice->id.'-payment-'.$payment->id;
            $operation = Operation::query()->create([
                'user_id' => $userId,
                'operation_type' => 'PAYMENT_REVERSAL',
                'state' => 'REALIZED',
                'amount' => $total,
                'description' => sprintf('Reversão pagamento fatura %s — %s', $invoice->period_end->format('m/Y'), $invoice->card()->value('name')),
                'effective_at' => now(),
                'transaction_at' => now(),
                'source_operation_id' => $payment->id,
                'idempotency_key' => $operationKey,
            ]);

            foreach ($toReverse as $item) {
                $amount = $item['amount'];
                $settlement = $item['settlement'];
                $obligation = $item['obligation'];

                $accountEntry = FinancialEntry::query()->create([
                    'user_id' => $userId,
                    'operation_id' => $operation->id,
                    'account_id' => $settlement->account_id,
                    'amount' => $amount,
                    'effect' => 'INCREASE',
                    'state' => 'REALIZED',
                    'effective_at' => now(),
                ]);

                $invoiceEntry = FinancialEntry::query()->create([
                    'user_id' => $userId,
                    'operation_id' => $operation->id,
                    'invoice_id' => $obligation->invoice_id,
                    'amount' => $amount,
                    'effect' => 'INCREASE',
                    'state' => 'REALIZED',
                    'effective_at' => now(),
                ]);

                PaymentReversalAllocation::query()->create([
                    'reversal_operation_id' => $operation->id,
                    'original_payment_allocation_id' => $item['allocation']->id,
                    'account_reversal_entry_id' => $accountEntry->id,
                    'invoice_reversal_entry_id' => $invoiceEntry->id,
                    'amount' => $amount,
                ]);
            }

            return [
                'reversed_allocations' => count($toReverse),
                'already_reversed' => false,
                'reversal_operation_id' => (int) $operation->id,
            ];
        });
    }
}
