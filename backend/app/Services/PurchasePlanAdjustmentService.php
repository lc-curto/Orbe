<?php

declare(strict_types=1);

namespace App\Services;

use App\Exceptions\FinancialInvariantViolation;
use App\Models\FinancialEntry;
use App\Models\Operation;
use App\Models\PurchaseAllocation;
use App\Models\PurchasePlanAdjustment;
use App\Models\PurchasePlanAdjustmentItem;
use Illuminate\Support\Facades\DB;

final class PurchasePlanAdjustmentService
{
    /**
     * Adjust only future, unpaid installments. The sum of obligation reductions
     * must equal the effective refund, preventing a second financial benefit.
     */
    public function apply(
        int $userId,
        Operation $purchase,
        Operation $refund,
        string $action,
        string $refundAmount,
        string $effectiveAt,
        ?string $newInstallmentAmount = null,
        ?int $cancelledInstallmentsCount = null,
    ): ?PurchasePlanAdjustment {
        if ($action === 'KEEP') {
            return null;
        }

        if (! in_array($action, ['REDUCED', 'CANCELLED'], true)) {
            throw new FinancialInvariantViolation('Ajuste do plano de prestações inválido.');
        }

        $allocations = PurchaseAllocation::query()
            ->where('purchase_operation_id', $purchase->id)
            ->join('card_invoices', 'card_invoices.id', '=', 'purchase_allocations.invoice_id')
            ->where('card_invoices.user_id', $userId)
            ->whereDate('card_invoices.period_end', '>=', $effectiveAt)
            ->select('purchase_allocations.*')
            ->with('invoice')
            ->orderBy('card_invoices.period_end')
            ->orderBy('purchase_allocations.id')
            ->lockForUpdate()
            ->get();

        $eligible = $allocations->filter(function (PurchaseAllocation $allocation): bool {
            $entry = FinancialEntry::query()
                ->where('purchase_allocation_id', $allocation->id)
                ->where('effect', 'DECREASE')
                ->where('state', 'REALIZED')
                ->first();

            if ($entry === null) {
                throw new FinancialInvariantViolation('Uma prestação futura não tem lançamento financeiro original.');
            }

            $paid = (string) DB::table('payment_allocations')
                ->where('obligation_entry_id', $entry->id)
                ->sum('amount');
            $reversed = (string) DB::table('payment_reversal_allocations as reversals')
                ->join('payment_allocations as allocations', 'allocations.id', '=', 'reversals.original_payment_allocation_id')
                ->where('allocations.obligation_entry_id', $entry->id)
                ->sum('reversals.amount');

            if (bccomp(bcsub($paid, $reversed, 4), '0.0000', 4) > 0) {
                return false;
            }

            return true;
        })->values();

        if ($eligible->isEmpty()) {
            throw new FinancialInvariantViolation('Não existem prestações futuras e não liquidadas para ajustar.');
        }

        $changes = [];
        if ($action === 'REDUCED') {
            if ($newInstallmentAmount === null || ! preg_match('/^\d{1,15}(?:\.\d{1,2})?$/', $newInstallmentAmount)
                || bccomp($newInstallmentAmount, '0.0000', 4) <= 0) {
                throw new FinancialInvariantViolation('Indique um valor positivo para cada prestação futura.');
            }

            foreach ($eligible as $allocation) {
                $newAmount = bcadd($newInstallmentAmount, '0.0000', 4);
                if (bccomp($newAmount, (string) $allocation->amount, 4) > 0) {
                    throw new FinancialInvariantViolation('O novo valor não pode aumentar uma prestação existente.');
                }
                $difference = bcsub((string) $allocation->amount, $newAmount, 4);
                if (bccomp($difference, '0.0000', 4) > 0) {
                    $changes[] = [$allocation, $newAmount, $difference, false];
                }
            }
        } else {
            if ($cancelledInstallmentsCount === null || $cancelledInstallmentsCount < 1
                || $cancelledInstallmentsCount > $eligible->count()) {
                throw new FinancialInvariantViolation('A quantidade de prestações canceladas é inválida.');
            }

            $toCancel = $eligible->sortByDesc(fn (PurchaseAllocation $allocation): string => $allocation->invoice->period_end->toDateString())
                ->take($cancelledInstallmentsCount);
            foreach ($toCancel as $allocation) {
                $changes[] = [$allocation, '0.0000', bcadd((string) $allocation->amount, '0.0000', 4), true];
            }
        }

        $differenceTotal = '0.0000';
        foreach ($changes as [, , $difference]) {
            $differenceTotal = bcadd($differenceTotal, $difference, 4);
        }

        if ($changes === [] || bccomp($differenceTotal, $refundAmount, 4) !== 0) {
            throw new FinancialInvariantViolation('O ajuste das prestações deve corresponder exatamente ao valor efetivamente devolvido.');
        }

        $adjustment = PurchasePlanAdjustment::query()->create([
            'user_id' => $userId,
            'purchase_operation_id' => $purchase->id,
            'refund_operation_id' => $refund->id,
            'action' => $action,
            'refund_amount' => $refundAmount,
        ]);

        foreach ($changes as [$allocation, $newAmount, $difference, $cancelled]) {
            $item = PurchasePlanAdjustmentItem::query()->create([
                'adjustment_id' => $adjustment->id,
                'purchase_allocation_id' => $allocation->id,
                'original_amount' => $allocation->amount,
                'adjusted_amount' => $newAmount,
                'difference_amount' => $difference,
                'cancelled' => $cancelled,
            ]);

            $allocation->amount = $newAmount;\n            $allocation->save();\n\n            FinancialEntry::query()->create([
                'user_id' => $userId,
                'operation_id' => $refund->id,
                'invoice_id' => $allocation->invoice_id,
                'purchase_allocation_id' => $allocation->id,
                'purchase_plan_adjustment_item_id' => $item->id,
                'amount' => $difference,
                'effect' => 'INCREASE',
                'state' => 'REALIZED',
                'effective_at' => $effectiveAt,
            ]);
        }

        return $adjustment->load('items.allocation.invoice');
    }
}
