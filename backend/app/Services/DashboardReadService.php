<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\Operation;
use Carbon\CarbonImmutable;
use DateTimeImmutable;
use Illuminate\Support\Facades\DB;

final class DashboardReadService
{
    /**
     * @return array{income:string,expenses:string,categories:array<int,array{name:string,amount:string,percentage:int}>,recent_operations:mixed}
     */
    public function dashboard(int $userId, string $month): array
    {
        [$start, $end] = $this->monthBounds($month);
        $monthStart = substr($start, 0, 10);
        $monthEnd = substr($end, 0, 10);

        $totals = Operation::query()
            ->where('user_id', $userId)
            ->where('state', 'REALIZED')
            ->whereIn('operation_type', ['INCOME', 'EXPENSE'])
            ->where('effective_at', '>=', $start)
            ->where('effective_at', '<', $end)
            ->selectRaw('operation_type, SUM(amount) as total')
            ->groupBy('operation_type')
            ->get()
            ->keyBy('operation_type');

        $income = bcadd((string) ($totals->get('INCOME')?->total ?? '0.0000'), '0.0000', 4);
        $purchaseInstallments = $this->purchaseAllocationsForMonth($userId, $start, $end);
        $grossExpenses = bcadd((string) ($totals->get('EXPENSE')?->total ?? '0.0000'), $purchaseInstallments, 4);
        $purchaseCredits = $this->purchaseCreditsForMonth($userId, $monthStart, $monthEnd);
        $accountRefunds = $this->purchaseAccountRefundsForMonth($userId, $start, $end);
        $expenses = bcsub(bcsub($grossExpenses, $purchaseCredits, 4), $accountRefunds, 4);

        $categoryRows = Operation::query()
            ->leftJoin('categories', function ($join): void {
                $join->on('categories.id', '=', 'operations.category_id')
                    ->on('categories.user_id', '=', 'operations.user_id');
            })
            ->where('operations.user_id', $userId)
            ->where('operations.state', 'REALIZED')
            ->whereIn('operations.operation_type', ['EXPENSE', 'PURCHASE', 'PURCHASE_REFUND'])
            ->whereNotExists(function ($reversalQuery): void {
                $reversalQuery->selectRaw('1')
                    ->from('operations as purchase_reversals')
                    ->whereColumn('purchase_reversals.source_operation_id', 'operations.id')
                    ->whereColumn('purchase_reversals.user_id', 'operations.user_id')
                    ->where('purchase_reversals.operation_type', 'PURCHASE_REVERSAL');
            })
            ->where(function ($query) use ($start, $end, $monthStart, $monthEnd): void {
                $query->where(function ($query) use ($start, $end): void {
                    $query->where('operations.operation_type', 'EXPENSE')
                        ->where('operations.effective_at', '>=', $start)
                        ->where('operations.effective_at', '<', $end);
                })->orWhere(function ($query) use ($monthStart, $monthEnd): void {
                    $query->where('operations.operation_type', 'PURCHASE')
                        ->whereExists(function ($query) use ($monthStart, $monthEnd): void {
                            $query->select(DB::raw('1'))
                                ->from('purchase_allocations as pa')
                                ->join('card_invoices as ci', 'ci.id', '=', 'pa.invoice_id')
                                ->whereColumn('pa.purchase_operation_id', 'operations.id')
                                ->whereColumn('ci.user_id', 'operations.user_id')
                                ->where('ci.period_end', '>=', $monthStart)
                                ->where('ci.period_end', '<', $monthEnd);
                        });
                })->orWhere(function ($query) use ($monthStart, $monthEnd, $start, $end): void {
                    $query->where('operations.operation_type', 'PURCHASE_REFUND')
                        ->where(function ($refundQuery) use ($monthStart, $monthEnd, $start, $end): void {
                            $refundQuery->whereExists(function ($query) use ($monthStart, $monthEnd): void {
                                $query->select(DB::raw('1'))
                                    ->from('financial_entries as credit_entries')
                                    ->join('card_invoices as credit_invoices', 'credit_invoices.id', '=', 'credit_entries.invoice_id')
                                    ->whereColumn('credit_entries.operation_id', 'operations.id')
                                    ->whereColumn('credit_invoices.user_id', 'operations.user_id')
                                    ->where('credit_entries.state', 'REALIZED')
                                    ->whereNull('credit_entries.purchase_plan_adjustment_item_id')
                                    ->where('credit_invoices.period_end', '>=', $monthStart)
                                    ->where('credit_invoices.period_end', '<', $monthEnd);
                            })->orWhere(function ($accountRefundQuery) use ($start, $end): void {
                                $accountRefundQuery->whereNotNull('operations.account_id')
                                    ->where('operations.effective_at', '>=', $start)
                                    ->where('operations.effective_at', '<', $end);
                            });
                        });
                });
            })
            ->selectRaw("COALESCE(categories.name, 'Sem categoria') as name, SUM(CASE WHEN operations.operation_type = 'PURCHASE' THEN COALESCE((SELECT SUM(pa.amount) FROM purchase_allocations pa JOIN card_invoices ci ON ci.id = pa.invoice_id WHERE pa.purchase_operation_id = operations.id AND ci.user_id = operations.user_id AND ci.period_end >= ? AND ci.period_end < ?), 0) WHEN operations.operation_type = 'PURCHASE_REFUND' THEN -COALESCE((SELECT SUM(credit_entries.amount) FROM financial_entries credit_entries JOIN card_invoices credit_invoices ON credit_invoices.id = credit_entries.invoice_id WHERE credit_entries.operation_id = operations.id AND credit_entries.state = 'REALIZED' AND credit_entries.purchase_plan_adjustment_item_id IS NULL AND credit_invoices.user_id = operations.user_id AND credit_invoices.period_end >= ? AND credit_invoices.period_end < ?), 0) - CASE WHEN operations.account_id IS NOT NULL AND operations.effective_at >= ? AND operations.effective_at < ? AND NOT EXISTS (SELECT 1 FROM purchase_plan_adjustments ppa WHERE ppa.refund_operation_id = operations.id) THEN operations.amount ELSE 0 END ELSE operations.amount END) as amount", [$monthStart, $monthEnd, $monthStart, $monthEnd, $start, $end])
            ->groupByRaw("COALESCE(categories.name, 'Sem categoria')")
            ->orderByDesc('amount')
            ->orderBy('name')
            ->limit(5)
            ->get();

        $categories = $categoryRows->map(function ($row) use ($expenses): array {
            $amount = bcadd((string) $row->amount, '0.0000', 4);
            $percentage = bccomp($expenses, '0.0000', 4) > 0
                ? (int) bcdiv(
                    bcadd(bcmul($amount, '100', 4), bcdiv($expenses, '2', 4), 4),
                    $expenses,
                    0,
                )
                : 0;

            return ['name' => (string) $row->name, 'amount' => $amount, 'percentage' => $percentage];
        })->values()->all();

        $today = now()->toDateString();
        $purchaseInvoicePeriods = collect();
        $dashboardMovementDate = function (Operation $operation) use ($monthStart, &$purchaseInvoicePeriods): ?string {
            $baseDate = $operation->transaction_at ?? $operation->effective_at ?? $operation->planned_at;
            if ($operation->operation_type !== 'PURCHASE') {
                return $baseDate?->toDateString();
            }

            $periods = $purchaseInvoicePeriods->get($operation->id, collect())->pluck('period_end')->values();
            $currentMonthIndex = $periods->search(
                fn ($period): bool => substr((string) $period, 0, 7) === substr($monthStart, 0, 7),
            );

            if ($currentMonthIndex !== false && $baseDate !== null) {
                return CarbonImmutable::parse($baseDate)
                    ->addMonthsNoOverflow((int) $currentMonthIndex)
                    ->toDateString();
            }

            return $baseDate?->toDateString();
        };

        $recentOperationCandidates = Operation::query()
            ->where('user_id', $userId)
            ->where('state', '!=', 'SUPERSEDED')
            ->where('operation_type', '!=', 'CARD_OPENING_BALANCE_ADJUSTMENT')
            ->where('operation_type', '!=', 'CARD_OPENING_BALANCE')
            ->where('operation_type', '!=', 'PURCHASE_REVERSAL')
            ->whereNotExists(function ($reversalQuery): void {
                $reversalQuery->selectRaw('1')
                    ->from('operations as purchase_reversals')
                    ->whereColumn('purchase_reversals.source_operation_id', 'operations.id')
                    ->whereColumn('purchase_reversals.user_id', 'operations.user_id')
                    ->where('purchase_reversals.operation_type', 'PURCHASE_REVERSAL');
            })
            ->where(function ($query) use ($today, $monthStart, $monthEnd): void {
                $query->whereDate('transaction_at', '<=', $today)
                    ->orWhereDate('effective_at', '<=', $today)
                    ->orWhereDate('planned_at', '<=', $today)
                    ->orWhereExists(function ($query) use ($monthStart, $monthEnd): void {
                        $query->select(DB::raw('1'))
                            ->from('purchase_allocations as pa')
                            ->join('card_invoices as ci', 'ci.id', '=', 'pa.invoice_id')
                            ->whereColumn('pa.purchase_operation_id', 'operations.id')
                            ->whereColumn('ci.user_id', 'operations.user_id')
                            ->where('operations.operation_type', 'PURCHASE')
                            ->where('ci.period_end', '>=', $monthStart)
                            ->where('ci.period_end', '<', $monthEnd);
                    });
            })
            ->with(['category', 'account', 'plannedAccount', 'installment', 'entries.invoice', 'entries.account', 'purchaseAllocations.invoice', 'transferLegs.account'])
            ->orderByRaw("CASE WHEN operation_type = 'PURCHASE' AND EXISTS (SELECT 1 FROM purchase_allocations pa JOIN card_invoices ci ON ci.id = pa.invoice_id WHERE pa.purchase_operation_id = operations.id AND ci.user_id = operations.user_id AND ci.period_end >= ? AND ci.period_end < ?) THEN 0 ELSE 1 END", [$monthStart, $monthEnd])
            ->orderByRaw('COALESCE(transaction_at, effective_at, planned_at) DESC')
            ->orderByDesc('id')
            ->limit(100)
            ->get();

        $purchaseInvoicePeriods = DB::table('purchase_allocations as pa')
            ->join('card_invoices as ci', 'ci.id', '=', 'pa.invoice_id')
            ->whereIn('pa.purchase_operation_id', $recentOperationCandidates->pluck('id'))
            ->select('pa.purchase_operation_id', 'ci.period_end', 'pa.invoice_id')
            ->orderBy('ci.period_end')
            ->orderBy('pa.invoice_id')
            ->get()
            ->groupBy('purchase_operation_id');

        $recentOperations = $recentOperationCandidates
            ->filter(fn (Operation $operation): bool => ($date = $dashboardMovementDate($operation)) === null || $date <= $today)
            ->sortByDesc(fn (Operation $operation): string => $dashboardMovementDate($operation) ?? '')
            ->take(4)
            ->values();

        return [
            'income' => $income,
            'expenses' => $expenses,
            'categories' => $categories,
            'recent_operations' => $recentOperations,
        ];
    }

    /** @return array{income:string,expenses:string} */
    public function operationsSummary(int $userId, string $month): array
    {
        [$start, $end] = $this->monthBounds($month);

        $totals = Operation::query()
            ->where('user_id', $userId)
            ->where('state', 'REALIZED')
            ->whereIn('operation_type', ['INCOME', 'EXPENSE'])
            ->whereRaw('COALESCE(transaction_at, effective_at, planned_at) >= ?', [$start])
            ->whereRaw('COALESCE(transaction_at, effective_at, planned_at) < ?', [$end])
            ->when($month === now()->format('Y-m'), fn ($query) => $query->whereRaw('DATE(COALESCE(transaction_at, effective_at, planned_at)) <= ?', [now()->toDateString()]))
            ->selectRaw('operation_type, SUM(amount) as total')
            ->groupBy('operation_type')
            ->get()
            ->keyBy('operation_type');

        $monthStart = substr($start, 0, 10);
        $monthEnd = substr($end, 0, 10);
        $purchaseInstallments = $this->purchaseAllocationsForMonth($userId, $start, $end);
        $purchaseCredits = $this->purchaseCreditsForMonth($userId, $monthStart, $monthEnd);
        $accountRefunds = $this->purchaseAccountRefundsForMonth($userId, $start, $end);

        return [
            'income' => bcadd((string) ($totals->get('INCOME')?->total ?? '0.0000'), '0.0000', 4),
            'expenses' => bcsub(
                bcsub(
                    bcadd((string) ($totals->get('EXPENSE')?->total ?? '0.0000'), $purchaseInstallments, 4),
                    $purchaseCredits,
                    4,
                ),
                $accountRefunds,
                4,
            ),
        ];
    }

    private function purchaseCreditsForMonth(int $userId, string $monthStart, string $monthEnd): string
    {
        $total = DB::table('financial_entries as credits')
            ->join('operations', 'operations.id', '=', 'credits.operation_id')
            ->join('card_invoices', 'card_invoices.id', '=', 'credits.invoice_id')
            ->where('operations.user_id', $userId)
            ->whereIn('operations.operation_type', ['PURCHASE_REFUND', 'PURCHASE_REVERSAL'])
            ->where('credits.state', 'REALIZED')
            ->whereNull('credits.purchase_plan_adjustment_item_id')
            ->where('card_invoices.user_id', $userId)
            ->where('card_invoices.period_end', '>=', $monthStart)
            ->where('card_invoices.period_end', '<', $monthEnd)
            ->sum('credits.amount');

        return bcadd((string) ($total ?? '0.0000'), '0.0000', 4);
    }

    private function purchaseAccountRefundsForMonth(int $userId, string $start, string $end): string
    {
        $total = Operation::query()
            ->where('user_id', $userId)
            ->where('operation_type', 'PURCHASE_REFUND')
            ->whereNotExists(function ($query): void {
                $query->select(DB::raw('1'))
                    ->from('purchase_plan_adjustments as plan_adjustments')
                    ->whereColumn('plan_adjustments.refund_operation_id', 'operations.id');
            })
            ->whereNotNull('account_id')
            ->where('state', 'REALIZED')
            ->where('effective_at', '>=', $start)
            ->where('effective_at', '<', $end)
            ->whereExists(function ($query): void {
                $query->select(DB::raw('1'))
                    ->from('financial_entries as refund_entries')
                    ->whereColumn('refund_entries.operation_id', 'operations.id')
                    ->whereColumn('refund_entries.user_id', 'operations.user_id')
                    ->whereNotNull('refund_entries.account_id')
                    ->where('refund_entries.state', 'REALIZED');
            })
            ->sum('amount');

        return bcadd((string) ($total ?? '0.0000'), '0.0000', 4);
    }

    private function purchaseAllocationsForMonth(int $userId, string $start, string $end): string
    {
        $monthStart = substr($start, 0, 10);
        $monthEnd = substr($end, 0, 10);

        $query = DB::table('operations')
            ->where('user_id', $userId)
            ->where('state', 'REALIZED')
            ->where('operation_type', 'PURCHASE');

        if (substr($monthStart, 0, 7) === now()->format('Y-m')) {
            $query->whereDate('transaction_at', '<=', now()->toDateString());
        }

        $total = $query
            ->selectRaw('COALESCE(SUM((SELECT SUM(pa.amount) FROM purchase_allocations pa JOIN card_invoices ci ON ci.id = pa.invoice_id WHERE pa.purchase_operation_id = operations.id AND ci.user_id = operations.user_id AND ci.period_end >= ? AND ci.period_end < ?)), 0) as total', [$monthStart, $monthEnd])
            ->value('total');

        return bcadd((string) ($total ?? '0.0000'), '0.0000', 4);
    }

    /** @return array{0:string,1:string} */
    private function monthBounds(string $month): array
    {
        $start = new DateTimeImmutable($month.'-01');

        return [$start->format('Y-m-d 00:00:00'), $start->modify('+1 month')->format('Y-m-d 00:00:00')];
    }
}
