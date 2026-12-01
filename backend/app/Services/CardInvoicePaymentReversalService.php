<?php

declare(strict_types=1);

namespace App\Services;

use App\Exceptions\FinancialInvariantViolation;
use App\Models\CardInvoice;
use App\Models\Operation;
use App\Models\PaymentAllocation;
use App\Models\User;
use Illuminate\Support\Facades\DB;

final class CardInvoicePaymentReversalService
{
    /** @return array{reversed_allocations:int,already_reversed:bool} */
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

            $previous = Operation::query()
                ->where('user_id', $userId)
                ->where('operation_type', 'PAYMENT_REVERSAL')
                ->where('idempotency_key', 'like', $idempotencyKey.'-allocation-%')
                ->get(['id', 'source_operation_id']);

            if ($previous->isNotEmpty()) {
                if ($previous->contains(fn (Operation $operation): bool => (int) $operation->source_operation_id !== $payment->id)) {
                    throw new FinancialInvariantViolation('A chave de idempotência já foi utilizada noutro pagamento.');
                }

                return ['reversed_allocations' => $previous->count(), 'already_reversed' => true];
            }

            $allocations = PaymentAllocation::query()
                ->where('payment_operation_id', $payment->id)
                ->whereHas('obligationEntry', fn ($query) => $query->where('invoice_id', $invoice->id)->where('user_id', $userId))
                ->with('reversals')
                ->lockForUpdate()
                ->get();

            if ($allocations->isEmpty()) {
                throw new FinancialInvariantViolation('O pagamento não tem alocações nesta fatura.');
            }

            $reversalService = app(PaymentReversalService::class);
            $reversedCount = 0;
            foreach ($allocations as $allocation) {
                $reversed = (string) $allocation->reversals->sum('amount');
                $remaining = bcsub((string) $allocation->amount, $reversed, 4);
                if (bccomp($remaining, '0', 4) <= 0) {
                    continue;
                }

                $reversalService->reverse(
                    $userId,
                    $allocation,
                    $remaining,
                    $idempotencyKey.'-allocation-'.$allocation->id,
                );
                $reversedCount++;
            }

            return [
                'reversed_allocations' => $reversedCount,
                'already_reversed' => $reversedCount === 0,
            ];
        });
    }
}
