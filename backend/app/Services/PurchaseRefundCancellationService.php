<?php

declare(strict_types=1);

namespace App\Services;

use App\Exceptions\FinancialInvariantViolation;
use App\Models\FinancialEntry;
use App\Models\Operation;
use App\Models\PaymentAllocation;
use App\Models\User;
use Illuminate\Support\Facades\DB;

final class PurchaseRefundCancellationService
{
    public function cancel(int $userId, Operation $refund): Operation
    {
        return DB::transaction(function () use ($userId, $refund): Operation {
            User::query()->lockForUpdate()->findOrFail($userId);

            $refund = Operation::query()
                ->where('user_id', $userId)
                ->where('operation_type', 'PURCHASE_REFUND')
                ->lockForUpdate()
                ->findOrFail($refund->id);

            if ($refund->state === 'CANCELLED') {
                return $refund->load(['entries.invoice', 'entries.account', 'source']);
            }

            if ($refund->state !== 'REALIZED') {
                throw new FinancialInvariantViolation('Só é possível anular uma devolução efetivada.');
            }

            $purchase = Operation::query()
                ->where('user_id', $userId)
                ->where('operation_type', 'PURCHASE')
                ->lockForUpdate()
                ->findOrFail($refund->source_operation_id);

            $adjustment = $refund->planAdjustment()->with('items.allocation')->first();

            if ($adjustment !== null) {
                foreach ($adjustment->items as $item) {
                    $allocation = $item->allocation;
                    $obligation = FinancialEntry::query()
                        ->where('user_id', $userId)
                        ->where('operation_id', $purchase->id)
                        ->where('purchase_allocation_id', $allocation->id)
                        ->where('effect', 'DECREASE')
                        ->where('state', 'REALIZED')
                        ->first();

                    if ($obligation === null) {
                        throw new FinancialInvariantViolation('Não foi possível validar uma prestação ajustada.');
                    }

                    $paid = (string) PaymentAllocation::query()
                        ->where('obligation_entry_id', $obligation->id)
                        ->sum('amount');
                    $reversed = (string) DB::table('payment_reversal_allocations as reversals')
                        ->join('payment_allocations as allocations', 'allocations.id', '=', 'reversals.original_payment_allocation_id')
                        ->where('allocations.obligation_entry_id', $obligation->id)
                        ->sum('reversals.amount');

                    if (bccomp(bcsub($paid, $reversed, 4), '0.0000', 4) > 0) {
                        throw new FinancialInvariantViolation('Não é possível anular: uma das prestações ajustadas já foi paga.');
                    }
                }
            }

            $invoiceIds = FinancialEntry::query()
                ->where('operation_id', $refund->id)
                ->whereNotNull('invoice_id')
                ->pluck('invoice_id')
                ->unique();

            foreach ($invoiceIds as $invoiceId) {
                $laterPaymentExists = DB::table('payment_allocations as allocations')
                    ->join('financial_entries as settlement_entries', 'settlement_entries.id', '=', 'allocations.settlement_entry_id')
                    ->join('operations as payment_operations', 'payment_operations.id', '=', 'settlement_entries.operation_id')
                    ->join('financial_entries as obligation_entries', 'obligation_entries.id', '=', 'allocations.obligation_entry_id')
                    ->where('obligation_entries.user_id', $userId)
                    ->where('obligation_entries.invoice_id', $invoiceId)
                    ->where('payment_operations.user_id', $userId)
                    ->where('payment_operations.operation_type', 'INVOICE_PAYMENT')
                    ->where('payment_operations.state', 'REALIZED')
                    ->whereDate('payment_operations.effective_at', '>=', $refund->effective_at)
                    ->exists();

                if ($laterPaymentExists) {
                    throw new FinancialInvariantViolation('Não é possível anular: o crédito já pode ter sido utilizado num pagamento da fatura.');
                }
            }

            FinancialEntry::query()
                ->where('operation_id', $refund->id)
                ->where('state', 'REALIZED')
                ->update(['state' => 'CANCELLED', 'updated_at' => now()]);

            $refund->forceFill(['state' => 'CANCELLED'])->save();

            return $refund->refresh()->load(['entries.invoice', 'entries.account', 'source']);
        });
    }
}
