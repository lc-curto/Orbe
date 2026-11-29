<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\Operation;
use DateTimeImmutable;

final class DashboardReadService
{
    /**
     * @return array{income:string,expenses:string,categories:array<int,array{name:string,amount:string,percentage:int}>,recent_operations:\\Illuminate\\Database\\Eloquent\\Collection<int,Operation>}
     */
    public function dashboard(int $userId, string $month): array
    {
        [$start, $end] = $this->monthBounds($month);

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

        $income = (string) ($totals->get('INCOME')?->total ?? '0.0000');
        $expenses = (string) ($totals->get('EXPENSE')?->total ?? '0.0000');

        $categoryRows = Operation::query()
            ->join('categories', function ($join): void {
                $join->on('categories.id', '=', 'operations.category_id')
                    ->on('categories.user_id', '=', 'operations.user_id');
            })
            ->where('operations.user_id', $userId)
            ->where('operations.state', 'REALIZED')
            ->where('operations.operation_type', 'EXPENSE')
            ->where('operations.effective_at', '>=', $start)
            ->where('operations.effective_at', '<', $end)
            ->selectRaw('categories.name as name, SUM(operations.amount) as amount')
            ->groupBy('categories.name')
            ->orderByRaw('SUM(operations.amount) DESC')
            ->orderBy('categories.name')
            ->limit(5)
            ->get();

        $categories = $categoryRows->map(function ($row) use ($expenses): array {
            $amount = (string) $row->amount;
            $percentage = bccomp($expenses, '0.0000', 4) > 0
                ? (int) bcdiv(
                    bcadd(bcmul($amount, '100', 4), bcdiv($expenses, '2', 4), 4),
                    $expenses,
                    0,
                )
                : 0;

            return ['name' => (string) $row->name, 'amount' => $amount, 'percentage' => $percentage];
        })->values()->all();

        $recentOperations = Operation::query()
            ->where('user_id', $userId)
            ->where('state', '!=', 'SUPERSEDED')
            ->with(['category', 'account', 'plannedAccount', 'entries.invoice', 'entries.account', 'transferLegs.account'])
            ->orderByDesc('effective_at')
            ->orderByDesc('planned_at')
            ->orderByDesc('id')
            ->limit(4)
            ->get();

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
            ->selectRaw('operation_type, SUM(amount) as total')
            ->groupBy('operation_type')
            ->get()
            ->keyBy('operation_type');

        return [
            'income' => (string) ($totals->get('INCOME')?->total ?? '0.0000'),
            'expenses' => (string) ($totals->get('EXPENSE')?->total ?? '0.0000'),
        ];
    }

    /** @return array{0:string,1:string} */
    private function monthBounds(string $month): array
    {
        $start = new DateTimeImmutable($month.'-01');

        return [$start->format('Y-m-d 00:00:00'), $start->modify('+1 month')->format('Y-m-d 00:00:00')];
    }
}
