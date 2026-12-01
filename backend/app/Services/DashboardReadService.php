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
            ->whereIn('operation_type', ['INCOME', 'EXPENSE', 'PURCHASE', 'PURCHASE_REFUND', 'PURCHASE_REVERSAL'])
            ->where('effective_at', '>=', $start)
            ->where('effective_at', '<', $end)
            ->selectRaw('operation_type, SUM(amount) as total')
            ->groupBy('operation_type')
            ->get()
            ->keyBy('operation_type');

        $income = bcadd((string) ($totals->get('INCOME')?->total ?? '0.0000'), '0.0000', 4);
        $purchaseInstallments = $this->purchaseAllocationsForMonth($userId, $start, $end);
        $grossExpenses = bcadd((string) ($totals->get('EXPENSE')?->total ?? '0.0000'), $purchaseInstallments, 4);
        $purchaseCredits = bcadd((string) ($totals->get('PURCHASE_REFUND')?->total ?? '0.0000'), (string) ($totals->get('PURCHASE_REVERSAL')?->total ?? '0.0000'), 4);
        $expenses = bcsub($grossExpenses, $purchaseCredits, 4);

        $categoryRows = Operation::query()
            ->leftJoin('categories', function ($join): void {
                $join->on('categories.id', '=', 'operations.category_id')
                    ->on('categories.user_id', '=', 'operations.user_id');
            })
            ->where('operations.user_id', $userId)
            ->where('operations.state', 'REALIZED')
            ->whereIn('operations.operation_type', ['EXPENSE', 'PURCHASE', 'PURCHASE_REFUND', 'PURCHASE_REVERSAL'])
            ->where(function ($query) use ($start, $end, $monthStart, $monthEnd): void {
                $query->where(function ($query) use ($start, $end): void {
                    $query->whereIn('operations.operation_type', ['EXPENSE', 'PURCHASE_REFUND', 'PURCHASE_REVERSAL'])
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
                });
            })
            ->selectRaw("COALESCE(categories.name, 'Sem categoria') as name, SUM(CASE WHEN operations.operation_type = 'PURCHASE' THEN COALESCE((SELECT SUM(pa.amount) FROM purchase_allocations pa JOIN card_invoices ci ON ci.id = pa.invoice_id WHERE pa.purchase_operation_id = operations.id AND ci.user_id = operations.user_id AND ci.period_end >= ? AND ci.period_end < ?), 0) WHEN operations.operation_type IN ('PURCHASE_REFUND', 'PURCHASE_REVERSAL') THEN -operations.amount ELSE operations.amount END) as amount", [$monthStart, $monthEnd])
            ->groupByRaw("COALESCE(categories.name, 'Sem categoria')")
            ->orderByRaw("SUM(CASE WHEN operations.operation_type = 'PURCHASE' THEN COALESCE((SELECT SUM(pa.amount) FROM purchase_allocations pa JOIN card_invoices ci ON ci.id = pa.invoice_id WHERE pa.purchase_operation_id = operations.id AND ci.user_id = operations.user_id AND ci.period_end >= ? AND ci.period_end < ?), 0) WHEN operations.operation_type IN ('PURCHASE_REFUND', 'PURCHASE_REVERSAL') THEN -operations.amount ELSE operations.amount END) DESC", [$monthStart, $monthEnd])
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
            ->with(['category', 'account', 'plannedAccount', 'entries.invoice', 'entries.account', 'purchaseAllocations.invoice', 'transferLegs.account'])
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
            ->whereIn('operation_type', ['INCOME', 'EXPENSE', 'PURCHASE', 'PURCHASE_REFUND', 'PURCHASE_REVERSAL'])
            ->whereRaw('COALESCE(transaction_at, effective_at, planned_at) >= ?', [$start])
            ->whereRaw('COALESCE(transaction_at, effective_at, planned_at) < ?', [$end])
            ->selectRaw('operation_type, SUM(amount) as total')
            ->groupBy('operation_type')
            ->get()
            ->keyBy('operation_type');

        $purchaseInstallments = $this->purchaseAllocationsForMonth($userId, $start, $end);

        return [
            'income' => bcadd((string) ($totals->get('INCOME')?->total ?? '0.0000'), '0.0000', 4),
            'expenses' => bcsub(
                bcadd((string) ($totals->get('EXPENSE')?->total ?? '0.0000'), $purchaseInstallments, 4),
                bcadd((string) ($totals->get('PURCHASE_REFUND')?->total ?? '0.0000'), (string) ($totals->get('PURCHASE_REVERSAL')?->total ?? '0.0000'), 4),
                4,
            ),
        ];
    }

    private function purchaseAllocationsForMonth(int $userId, string $start, string $end): string
    {
        $monthStart = substr($start, 0, 10);
        $monthEnd = substr($end, 0, 10);

        $total = DB::table('operations')
            ->where('user_id', $userId)
            ->where('state', 'REALIZED')
            ->where('operation_type', 'PURCHASE')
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
