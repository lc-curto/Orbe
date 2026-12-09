<?php

declare(strict_types=1);

namespace App\Services;

use App\Exceptions\FinancialInvariantViolation;
use App\Models\CardInvoice;
use App\Models\FinancialAccount;
use App\Models\FinancialEntry;
use App\Models\Operation;
use App\Models\PaymentAllocation;
use App\Models\PaymentReversalAllocation;
use App\Models\User;
use Illuminate\Support\Facades\DB;

final class CardInvoicePaymentService
{
    public function pay(
        int $userId,
        int $invoiceId,
        int $accountId,
        string $amount,
        string $paidAt,
        ?string $idempotencyKey = null,
    ): Operation {
        return DB::transaction(function () use ($userId, $invoiceId, $accountId, $amount, $paidAt, $idempotencyKey): Operation {
            User::query()->lockForUpdate()->findOrFail($userId);

            $payloadHash = hash('sha256', json_encode([
                'invoice_id' => $invoiceId,
                'account_id' => $accountId,
                'amount' => bcadd($amount, '0', 4),
                'paid_at' => $paidAt,
            ], JSON_THROW_ON_ERROR));

            if ($idempotencyKey !== null) {
                $existing = Operation::query()
                    ->where('user_id', $userId)
                    ->where('idempotency_key', $idempotencyKey)
                    ->lockForUpdate()
                    ->first();

                if ($existing !== null) {
                    if ($existing->operation_type !== 'INVOICE_PAYMENT'
                        || !hash_equals((string) $existing->idempotency_payload_hash, $payloadHash)) {
                        throw new FinancialInvariantViolation('A chave de idempotência já foi utilizada com dados diferentes.');
                    }

                    return $existing->load('entries');
                }
            }

            if (bccomp($amount, '0', 4) <= 0) {
                throw new FinancialInvariantViolation('O valor do pagamento deve ser positivo.');
            }

            if ($paidAt > now()->toDateString()) {
                throw new FinancialInvariantViolation('A data do pagamento não pode estar no futuro.');
            }

            $invoice = CardInvoice::query()
                ->where('user_id', $userId)
                ->lockForUpdate()
                ->findOrFail($invoiceId);

            $cycleState = strtoupper((string) $invoice->cycle_state);
            if (str_contains($cycleState, 'CANCEL')) {
                throw new FinancialInvariantViolation('Não é possível pagar uma fatura cancelada.');
            }
            if (str_contains($cycleState, 'PLANNED') || $invoice->period_start->toDateString() > now()->toDateString()) {
                throw new FinancialInvariantViolation('Não é possível pagar uma fatura prevista.');
            }

            $account = FinancialAccount::query()
                ->where('user_id', $userId)
                ->lockForUpdate()
                ->findOrFail($accountId);

            if ($account->status !== 'ACTIVE') {
                throw new FinancialInvariantViolation('A conta selecionada não está ativa.');
            }

            $summary = app(CardInvoiceSummaryService::class)->forInvoice($invoice->id);
            if (bccomp($summary['open_amount'], '0', 4) <= 0) {
                throw new FinancialInvariantViolation('A fatura não tem saldo em aberto.');
            }
            if (bccomp($amount, $summary['open_amount'], 4) > 0) {
                throw new FinancialInvariantViolation('O pagamento excede o saldo em aberto da fatura.');
            }

            $payment = Operation::query()->create([
                'user_id' => $userId,
                'operation_type' => 'INVOICE_PAYMENT',
                'state' => 'REALIZED',
                'amount' => bcadd($amount, '0', 4),
                'description' => sprintf('Pagamento fatura %s — %s', $invoice->period_end->format('m/Y'), $invoice->card()->value('name')),
                'account_id' => $account->id,
                'effective_at' => $paidAt,
                'transaction_at' => $paidAt,
                'idempotency_key' => $idempotencyKey,
                'idempotency_payload_hash' => $idempotencyKey === null ? null : $payloadHash,
            ]);

            $settlement = FinancialEntry::query()->create([
                'user_id' => $userId,
                'operation_id' => $payment->id,
                'account_id' => $account->id,
                'amount' => bcadd($amount, '0', 4),
                'effect' => 'DECREASE',
                'state' => 'REALIZED',
                'effective_at' => $paidAt,
            ]);

            $remaining = bcadd($amount, '0', 4);
            $obligations = FinancialEntry::query()
                ->where('user_id', $userId)
                ->where('invoice_id', $invoice->id)
                ->where('effect', 'DECREASE')
                ->where('state', 'REALIZED')
                ->whereHas('operation', fn ($query) => $query->whereIn('operation_type', ['PURCHASE', 'CARD_OPENING_BALANCE']))
                ->orderBy('id')
                ->lockForUpdate()
                ->get();

            foreach ($obligations as $obligation) {
                if (bccomp($remaining, '0', 4) <= 0) {
                    break;
                }

                $allocated = (string) PaymentAllocation::query()
                    ->where('obligation_entry_id', $obligation->id)
                    ->sum('amount');
                $reversed = (string) PaymentReversalAllocation::query()
                    ->join('payment_allocations', 'payment_allocations.id', '=', 'payment_reversal_allocations.original_payment_allocation_id')
                    ->where('payment_allocations.obligation_entry_id', $obligation->id)
                    ->sum('payment_reversal_allocations.amount');
                $available = bcsub((string) $obligation->amount, bcsub($allocated, $reversed, 4), 4);
                if (bccomp($available, '0', 4) <= 0) {
                    continue;
                }

                $allocationAmount = bccomp($available, $remaining, 4) < 0 ? $available : $remaining;
                PaymentAllocation::query()->create([
                    'payment_operation_id' => $payment->id,
                    'settlement_entry_id' => $settlement->id,
                    'obligation_entry_id' => $obligation->id,
                    'amount' => $allocationAmount,
                ]);
                $remaining = bcsub($remaining, $allocationAmount, 4);
            }

            if (bccomp($remaining, '0', 4) !== 0) {
                throw new FinancialInvariantViolation('Não foi possível alocar integralmente o pagamento às obrigações da fatura.');
            }

            return $payment->load('entries');
        });
    }
}
