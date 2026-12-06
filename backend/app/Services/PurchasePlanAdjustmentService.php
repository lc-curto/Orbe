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
     * Adjust only future, unpaid installments. Keep original purchase allocations
     * immutable; adjustment entries represent the reduction in invoice obligations.
     * The total reduction must equal the effective refund.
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
        ?array $installmentAdjustments = null,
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

        $allocationIds = $allocations->pluck('id')->all();
        $activeAdjustments = DB::table('purchase_plan_adjustment_items as items')
            ->join('purchase_plan_adjustments as adjustments', 'adjustments.id', '=', 'items.adjustment_id')
            ->join('operations as refunds', 'refunds.id', '=', 'adjustments.refund_operation_id')
            ->whereIn('items.purchase_allocation_id', $allocationIds)
            ->where('refunds.user_id', $userId)
            ->where('refunds.state', 'REALIZED')
            ->groupBy('items.purchase_allocation_id')
            ->selectRaw('items.purchase_allocation_id, SUM(items.difference_amount) as discounted_amount, MAX(CASE WHEN items.cancelled = 1 THEN 1 ELSE 0 END) as cancelled')
            ->get()
            ->keyBy('purchase_allocation_id');

        $eligible = $allocations->filter(function (PurchaseAllocation $allocation) use ($activeAdjustments): bool {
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

            $adjustment = $activeAdjustments->get($allocation->id);
            if ((bool) ($adjustment->cancelled ?? false)) {
                return false;
            }

            $discounted = bcadd((string) ($adjustment->discounted_amount ?? '0.0000'), '0.0000', 4);
            $remaining = bcsub((string) $allocation->amount, $discounted, 4);
            if (bccomp($remaining, '0.0000', 4) <= 0) {
                return false;
            }

            $allocation->setAttribute('remaining_adjustable_amount', $remaining);
            $allocation->setAttribute('previous_discount_amount', $discounted);

            return true;
        })->values();

        if ($eligible->isEmpty()) {
            throw new FinancialInvariantViolation('Não existem prestações futuras e não liquidadas para ajustar.');
        }

        $changes = [];
        if ($action === 'REDUCED') {
            if ($installmentAdjustments === null && $newInstallmentAmount === null) {
                $remainingCents = (int) bcmul($refundAmount, '100', 0);
                $active = $eligible->map(fn (PurchaseAllocation $allocation): array => [
                    'allocation' => $allocation,
                    'available' => (int) bcmul((string) $allocation->remaining_adjustable_amount, '100', 0),
                    'discount' => 0,
                ])->values();
                while ($remainingCents > 0) {
                    $indexes = $active->keys()->filter(fn (int $index): bool => $active[$index]['discount'] < $active[$index]['available'])->values();
                    if ($indexes->isEmpty()) {
                        throw new FinancialInvariantViolation('Não existem prestações futuras elegíveis suficientes para corresponder à devolução.');
                    }
                    $base = intdiv($remainingCents, $indexes->count());
                    $extra = $remainingCents % $indexes->count();
                    $distributed = 0;
                    foreach ($indexes as $position => $index) {
                        $capacity = $active[$index]['available'] - $active[$index]['discount'];
                        $applied = min($base + ($position < $extra ? 1 : 0), $capacity);
                        $active[$index]['discount'] += $applied;
                        $distributed += $applied;
                    }
                    if ($distributed === 0) {
                        throw new FinancialInvariantViolation('Não foi possível distribuir integralmente o valor devolvido.');
                    }
                    $remainingCents -= $distributed;
                }
                foreach ($active as $item) {
                    if ($item['discount'] === 0) continue;
                    $newCents = $item['available'] - $item['discount'];
                    $changes[] = [$item['allocation'], bcdiv((string) $newCents, '100', 2), bcdiv((string) $item['discount'], '100', 2), false];
                }
            }
            if ($installmentAdjustments === null && ($newInstallmentAmount === null || ! preg_match('/^\d{1,15}(?:\.\d{1,2})?$/', $newInstallmentAmount)
                || bccomp($newInstallmentAmount, '0.0000', 4) <= 0)) {
                throw new FinancialInvariantViolation('Indique um valor positivo para cada prestação futura.');
            }

            elseif ($installmentAdjustments !== null) {
                $adjustmentsById = [];
                foreach ($installmentAdjustments as $item) {
                    if (! isset($item['allocation_id'], $item['new_amount'])
                        || ! is_numeric($item['allocation_id'])
                        || ! preg_match('/^\d{1,15}(?:\.\d{1,2})?$/', (string) $item['new_amount'])) {
                        throw new FinancialInvariantViolation('A distribuição das prestações é inválida.');
                    }
                    $allocationId = (int) $item['allocation_id'];
                    if (isset($adjustmentsById[$allocationId])) {
                        throw new FinancialInvariantViolation('A distribuição contém prestações duplicadas.');
                    }
                    $adjustmentsById[$allocationId] = (string) $item['new_amount'];
                }

                if (count($adjustmentsById) !== $eligible->count()
                    || $eligible->contains(fn (PurchaseAllocation $allocation): bool => ! array_key_exists((int) $allocation->id, $adjustmentsById))) {
                    throw new FinancialInvariantViolation('As prestações elegíveis mudaram. Atualize a compra e reveja a distribuição.');
                }

                foreach ($eligible as $allocation) {
                    $remainingAmount = (string) $allocation->remaining_adjustable_amount;
                    $newAmount = bcadd($adjustmentsById[(int) $allocation->id], '0.0000', 4);
                    if (bccomp($newAmount, '0.0000', 4) < 0
                        || bccomp($newAmount, $remainingAmount, 4) > 0) {
                        throw new FinancialInvariantViolation('O novo valor deve estar entre zero e o valor original da prestação.');
                    }
                    $difference = bcsub($remainingAmount, $newAmount, 4);
                    if (bccomp($difference, '0.0000', 4) > 0) {
                        $changes[] = [$allocation, $newAmount, $difference, false];
                    }
                }
            } else {
                foreach ($eligible as $allocation) {
                    $remainingAmount = (string) $allocation->remaining_adjustable_amount;
                    $newAmount = bcadd($newInstallmentAmount, '0.0000', 4);
                    if (bccomp($newAmount, $remainingAmount, 4) > 0) {
                        throw new FinancialInvariantViolation('O novo valor não pode aumentar uma prestação existente.');
                    }
                    $difference = bcsub($remainingAmount, $newAmount, 4);
                    if (bccomp($difference, '0.0000', 4) > 0) {
                        $changes[] = [$allocation, $newAmount, $difference, false];
                    }
                }
            }
        } else {
            $remainingCents = (int) bcmul($refundAmount, '100', 0);
            foreach ($eligible as $allocation) {
                if ($remainingCents <= 0) break;
                $remainingAmount = (string) $allocation->remaining_adjustable_amount;
                $availableCents = (int) bcmul($remainingAmount, '100', 0);
                $appliedCents = min($remainingCents, $availableCents);
                if ($appliedCents <= 0) continue;
                $newCents = $availableCents - $appliedCents;
                $changes[] = [
                    $allocation,
                    bcdiv((string) $newCents, '100', 2),
                    bcdiv((string) $appliedCents, '100', 2),
                    $newCents === 0,
                ];
                $remainingCents -= $appliedCents;
            }
            if ($remainingCents > 0) {
                throw new FinancialInvariantViolation('Não existem prestações futuras elegíveis suficientes para corresponder à devolução.');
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
                'original_amount' => $allocation->remaining_adjustable_amount ?? $allocation->amount,
                'adjusted_amount' => $newAmount,
                'difference_amount' => $difference,
                'cancelled' => $cancelled,
            ]);

            FinancialEntry::query()->create([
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
