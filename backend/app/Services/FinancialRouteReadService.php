<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\CardInvoice;
use App\Models\FinancialAccount;
use App\Models\FinancialEntry;
use App\Models\Operation;
use App\Models\RecurrenceOccurrence;
use Illuminate\Support\Facades\DB;

final class FinancialRouteReadService
{
    private const PROJECTION_MONTHS = 24;

    public function __construct(
        private readonly CardInvoiceSummaryService $invoiceSummaries,
        private readonly AccountBalanceService $accountBalances,
    ) {}

    /** @return array<string, mixed> */
    public function build(int $userId, string $firstMonth, int $projectionMonths = self::PROJECTION_MONTHS): array
    {
        return DB::transaction(function () use ($userId, $firstMonth, $projectionMonths): array {
            $today = now()->toDateString();
            $windowStart = $firstMonth.'-01';
            $windowEnd = (new \DateTimeImmutable($windowStart))->modify('+'.$projectionMonths.' months -1 day')->format('Y-m-d');
            $actualWindowEnd = min($windowEnd, $today);
            $accountIds = FinancialAccount::query()
                ->where('user_id', $userId)
                ->whereIn('account_type', ['BANK', 'CASH', 'WALLET'])
                ->where('status', 'ACTIVE')
                ->pluck('id')
                ->map(fn ($id): int => (int) $id)
                ->all();

            $actualNetByDate = [];
            $actualFlowByDate = [];
            $plannedFlowByDate = [];
            $plannedNetByDate = [];
            $operationIdsByDate = [];
            $invoiceIdsByDate = [];
            $occurrenceIdsByDate = [];
            $overdueItems = [];
            $referenceBalance = '0.0000';
            $referenceBalanceValid = true;
            $projectionValid = true;

            if ($accountIds !== []) {
                $balanceSnapshot = $this->accountBalances->snapshot($userId, $today, $accountIds);
                $referenceBalance = bcadd((string) ($balanceSnapshot['total'] ?? '0'), '0', 4);
                $referenceBalanceValid = $balanceSnapshot['valid'];
                $projectionValid = $balanceSnapshot['future_count'] === 0;

                $openingAggregate = DB::table('financial_entries')
                    ->where('user_id', $userId)
                    ->whereIn('account_id', $accountIds)
                    ->where('state', 'REALIZED')
                    ->whereNotNull('effective_at')
                    ->where('effective_at', '<', $windowStart.' 00:00:00')
                    ->where('effective_at', '<=', $today.' 23:59:59')
                    ->where('amount', '>=', 0)
                    ->whereIn('effect', ['INCREASE', 'DECREASE'])
                    ->selectRaw("COALESCE(SUM(CASE WHEN effect = 'INCREASE' THEN amount WHEN effect = 'DECREASE' THEN -amount ELSE 0 END), 0) as balance")
                    ->value('balance');
                $openingBalanceBeforeWindow = bcadd((string) ($openingAggregate ?? '0'), '0', 4);

                $entries = FinancialEntry::query()
                    ->where('user_id', $userId)
                    ->whereIn('account_id', $accountIds)
                    ->where('state', 'REALIZED')
                    ->whereNotNull('effective_at')
                    ->where('effective_at', '>=', $windowStart.' 00:00:00')
                    ->where('effective_at', '<', $this->shiftDate($actualWindowEnd, 1).' 00:00:00')
                    ->where('amount', '>=', 0)
                    ->whereIn('effect', ['INCREASE', 'DECREASE'])
                    ->with('operation:id,operation_type,state')
                    ->get();

                foreach ($entries as $entry) {
                    $effectiveDate = $entry->effective_at?->toDateString();
                    if ($effectiveDate === null) {
                        continue;
                    }
                    $amount = (string) $entry->amount;
                    $signedAmount = $entry->effect === 'INCREASE'
                        ? bcadd($amount, '0', 4)
                        : bcsub('0', $amount, 4);
                    $actualNetByDate[$effectiveDate] = bcadd($actualNetByDate[$effectiveDate] ?? '0.0000', $signedAmount, 4);

                    $operation = $entry->operation;
                    $operationType = $operation?->operation_type;
                    if ($operationType !== 'TRANSFER' && $operationType !== 'ACCOUNT_OPENING_BALANCE' && $operationType !== 'PURCHASE_REFUND') {
                        $nature = $entry->effect === 'INCREASE' ? 'income' : 'expenses';
                        $this->addFlow($actualFlowByDate, $effectiveDate, $nature, $amount);
                    }
                    if ($operation !== null) {
                        // Opening balance affects the projected balance, not income/expenses,
                        // but must remain visible in the selected day's adjustment details.
                        $this->addId($operationIdsByDate, $effectiveDate, (int) $operation->id);
                    }
                }
            } else {
                $openingBalanceBeforeWindow = '0.0000';
            }

            $pendingOperations = Operation::query()
                ->with('installment')
                ->where('user_id', $userId)
                ->where(function ($query) use ($windowEnd): void {
                    $query->whereNull('planned_at')->orWhere('planned_at', '<=', $windowEnd.' 23:59:59');
                })
                ->where('state', 'PENDING')
                ->whereIn('operation_type', ['EXPENSE', 'INCOME'])
                ->get();

            foreach ($pendingOperations as $operation) {
                $date = $operation->planned_at?->toDateString();
                $amount = (string) $operation->amount;
                if (bccomp($amount, '0', 4) <= 0) {
                    $projectionValid = false;

                    continue;
                }

                $nature = $operation->operation_type === 'INCOME' ? 'INCOME' : 'EXPENSE';
                if ($date === null) {
                    $projectionValid = false;
                    $overdueItems[] = $this->overdueOperation($operation, null, $amount, $nature);

                    continue;
                }
                if ($date < $today) {
                    $overdueItems[] = $this->overdueOperation($operation, $date, $amount, $nature);
                    $flowNature = $nature === 'INCOME' ? 'income' : 'expenses';
                    $this->addFlow($plannedFlowByDate, $date, $flowNature, $amount);
                    $net = $nature === 'INCOME' ? bcadd($amount, '0', 4) : bcsub('0', $amount, 4);
                    $plannedNetByDate[$date] = bcadd($plannedNetByDate[$date] ?? '0.0000', $net, 4);
                    $this->addId($operationIdsByDate, $date, (int) $operation->id);

                    continue;
                }

                $flowNature = $nature === 'INCOME' ? 'income' : 'expenses';
                $this->addFlow($plannedFlowByDate, $date, $flowNature, $amount);
                $net = $nature === 'INCOME' ? bcadd($amount, '0', 4) : bcsub('0', $amount, 4);
                $plannedNetByDate[$date] = bcadd($plannedNetByDate[$date] ?? '0.0000', $net, 4);
                $this->addId($operationIdsByDate, $date, (int) $operation->id);
            }

            $pendingOccurrences = RecurrenceOccurrence::query()
                ->with('schedule:id,nature,status')
                ->where('user_id', $userId)
                ->where('state', 'PENDING')
                ->where('scheduled_at', '<=', $windowEnd.' 23:59:59')
                // An ended schedule can still contain valid pending occurrences before
                // its end date. Future occurrences are cancelled individually by the
                // cancellation action; filtering by schedule status hides prior items.
                ->get();

            foreach ($pendingOccurrences as $occurrence) {
                $date = $occurrence->scheduled_at?->toDateString();
                $amount = (string) $occurrence->amount;
                if ($date === null || bccomp($amount, '0', 4) <= 0) {
                    $projectionValid = false;

                    continue;
                }

                $nature = $occurrence->schedule?->nature;
                if (! in_array($nature, ['EXPENSE', 'INCOME'], true)) {
                    $projectionValid = false;

                    continue;
                }

                $flowNature = $nature === 'INCOME' ? 'income' : 'expenses';
                $this->addFlow($plannedFlowByDate, $date, $flowNature, $amount);
                $net = $nature === 'INCOME' ? bcadd($amount, '0', 4) : bcsub('0', $amount, 4);
                $plannedNetByDate[$date] = bcadd($plannedNetByDate[$date] ?? '0.0000', $net, 4);
                $this->addId($occurrenceIdsByDate, $date, (int) $occurrence->id);

                if ($date < $today) {
                    $overdueItems[] = [
                        'id' => 'occurrence-'.$occurrence->id,
                        'type' => 'occurrence',
                        'invoice_id' => null,
                        'operation_id' => null,
                        'occurrence_id' => (int) $occurrence->id,
                        'date' => $date,
                        'label' => $occurrence->description ?: ($nature === 'INCOME' ? 'Receita pendente' : 'Despesa pendente'),
                        'amount' => bcadd($amount, '0', 4),
                        'nature' => $nature,
                    ];
                }
            }

            $invoices = CardInvoice::query()
                ->where('user_id', $userId)
                ->where(function ($query) use ($windowEnd): void {
                    $query->whereNull('due_date')->orWhere('due_date', '<=', $windowEnd);
                })
                ->with('card:id,name')
                ->orderBy('due_date')
                ->get();
            $invoiceSummaries = $this->invoiceSummaries->forInvoices($invoices->pluck('id')->all());

            foreach ($invoices as $invoice) {
                $summary = $invoiceSummaries[$invoice->id] ?? ['open_amount' => '0.0000'];
                $amount = $summary['open_amount'];
                if (bccomp($amount, '0', 4) <= 0) {
                    continue;
                }

                $dueDate = $invoice->due_date?->toDateString();
                if ($dueDate === null || $dueDate < $today) {
                    if ($dueDate === null) {
                        $projectionValid = false;
                    }
                    $overdueItems[] = [
                        'id' => 'invoice-'.$invoice->id,
                        'type' => 'invoice',
                        'invoice_id' => (int) $invoice->id,
                        'operation_id' => null,
                        'date' => $dueDate,
                        'label' => ($invoice->card?->name ? $invoice->card->name.' · ' : '').($dueDate === null ? 'Fatura sem vencimento' : 'Fatura vencida'),
                        'amount' => $amount,
                        'nature' => 'EXPENSE',
                    ];
                    if ($dueDate !== null) {
                        $this->addFlow($plannedFlowByDate, $dueDate, 'expenses', $amount);
                        $plannedNetByDate[$dueDate] = bcsub($plannedNetByDate[$dueDate] ?? '0.0000', $amount, 4);
                        $this->addId($invoiceIdsByDate, $dueDate, (int) $invoice->id);
                    }

                    continue;
                }

                $this->addFlow($plannedFlowByDate, $dueDate, 'expenses', $amount);
                $plannedNetByDate[$dueDate] = bcsub($plannedNetByDate[$dueDate] ?? '0.0000', $amount, 4);
                $this->addId($invoiceIdsByDate, $dueDate, (int) $invoice->id);
            }

            $overdueTotal = '0.0000';
            foreach ($overdueItems as $item) {
                if ($item['nature'] === 'EXPENSE') {
                    $overdueTotal = bcadd($overdueTotal, $item['amount'], 4);
                }
            }

            $actualDates = array_keys($actualNetByDate);
            sort($actualDates);
            $actualPrefix = [];
            $actualRunning = '0.0000';
            foreach ($actualDates as $effectDate) {
                $actualRunning = bcadd($actualRunning, $actualNetByDate[$effectDate], 4);
                $actualPrefix[] = $actualRunning;
            }

            $plannedDates = array_keys($plannedNetByDate);
            sort($plannedDates);
            $plannedPrefix = [];
            $plannedRunning = '0.0000';
            foreach ($plannedDates as $effectDate) {
                $plannedRunning = bcadd($plannedRunning, $plannedNetByDate[$effectDate], 4);
                $plannedPrefix[] = $plannedRunning;
            }

            $prefixAt = static function (array $dates, array $prefix, string $date): string {
                $low = 0;
                $high = count($dates) - 1;
                $found = -1;
                while ($low <= $high) {
                    $middle = intdiv($low + $high, 2);
                    if ($dates[$middle] <= $date) {
                        $found = $middle;
                        $low = $middle + 1;
                    } else {
                        $high = $middle - 1;
                    }
                }

                return $found < 0 ? '0.0000' : $prefix[$found];
            };

            $balanceCache = [];
            $balanceAt = function (string $date) use (&$balanceCache, $referenceBalance, $referenceBalanceValid, $projectionValid, $openingBalanceBeforeWindow, $actualDates, $actualPrefix, $plannedDates, $plannedPrefix, $prefixAt, $today): ?string {
                if (array_key_exists($date, $balanceCache)) {
                    return $balanceCache[$date];
                }
                if ($referenceBalanceValid === false) {
                    return null;
                }

                if ($date < $today) {
                    $actualThroughDate = $prefixAt($actualDates, $actualPrefix, $date);
                    $plannedThroughDate = $prefixAt($plannedDates, $plannedPrefix, $date);
                    $balance = bcadd(bcadd($openingBalanceBeforeWindow, $actualThroughDate, 4), $plannedThroughDate, 4);
                } else {
                    if ($projectionValid === false) {
                        return null;
                    }
                    $plannedThroughDate = $prefixAt($plannedDates, $plannedPrefix, $date);
                    $balance = bcadd($referenceBalance, $plannedThroughDate, 4);
                }

                $balanceCache[$date] = $balance;

                return $balance;
            };

            $months = [];
            for ($index = 0; $index < $projectionMonths; $index++) {
                $month = $this->shiftMonth($firstMonth, $index);
                $bounds = $this->monthBounds($month);
                $days = [];
                $incomeTotal = '0.0000';
                $expensesTotal = '0.0000';

                for ($day = 1; $day <= $bounds['days']; $day++) {
                    $date = $bounds['prefix'].str_pad((string) $day, 2, '0', STR_PAD_LEFT);
                    $actual = $actualFlowByDate[$date] ?? ['income' => '0.0000', 'expenses' => '0.0000'];
                    $planned = $plannedFlowByDate[$date] ?? ['income' => '0.0000', 'expenses' => '0.0000'];
                    $income = bcadd($actual['income'], $planned['income'], 4);
                    $expenses = bcadd($actual['expenses'], $planned['expenses'], 4);
                    $incomeTotal = bcadd($incomeTotal, $income, 4);
                    $expensesTotal = bcadd($expensesTotal, $expenses, 4);

                    $days[] = [
                        'date' => $date,
                        'income' => $income,
                        'expenses' => $expenses,
                        'balance' => $balanceAt($date),
                        'operation_ids' => $operationIdsByDate[$date] ?? [],
                        'invoice_ids' => $invoiceIdsByDate[$date] ?? [],
                        'occurrence_ids' => $occurrenceIdsByDate[$date] ?? [],
                    ];
                }

                $previousDate = $this->shiftDate($bounds['first'], -1);
                $months[] = [
                    'month' => $month,
                    'days' => $days,
                    'totals' => ['income' => $incomeTotal, 'expenses' => $expensesTotal],
                    'opening_balance' => $balanceAt($previousDate),
                    'ending_balance' => $balanceAt($bounds['last']),
                ];
            }

            $routeOperationIds = collect($operationIdsByDate)->flatten()->unique()->values()->all();
            $routeOperations = Operation::query()
                ->where('user_id', $userId)
                ->whereIn('id', $routeOperationIds)
                ->where('state', '!=', 'SUPERSEDED')
                ->with(['category', 'account', 'plannedAccount', 'installment.plan', 'entries.invoice', 'entries.account', 'transferLegs.account', 'recurrenceOccurrence.schedule'])
                ->get()
                ->values()
                ->all();

            $routeOccurrenceIds = collect($occurrenceIdsByDate)->flatten()->unique()->values()->all();
            $routeOccurrences = RecurrenceOccurrence::query()
                ->where('user_id', $userId)
                ->whereIn('id', $routeOccurrenceIds)
                ->with(['category', 'account', 'schedule:id,nature,frequency'])
                ->get()
                ->values()
                ->all();

            $routeInvoiceIds = collect($invoiceIdsByDate)->flatten()->unique()->values()->all();
            $routeInvoices = $invoices
                ->whereIn('id', $routeInvoiceIds)
                ->map(function (CardInvoice $invoice) use ($invoiceSummaries): array {
                    $payload = $invoice->toArray();
                    $payload['summary'] = $invoiceSummaries[$invoice->id] ?? [
                        'obligation_amount' => '0.0000',
                        'paid_amount' => '0.0000',
                        'open_amount' => '0.0000',
                    ];

                    return $payload;
                })
                ->values()
                ->all();

            return [
                'reference_date' => $today,
                'reference_balance' => $referenceBalanceValid ? $referenceBalance : null,
                'months' => $months,
                'operations' => $routeOperations,
                'invoices' => $routeInvoices,
                'occurrences' => $routeOccurrences,
                'overdue_items' => $overdueItems,
                'overdue_total' => $overdueTotal,
            ];
        });
    }

    /** @param array<string, array{income:string,expenses:string}> $map */
    private function addFlow(array &$map, string $date, string $nature, string $amount): void
    {
        $flow = $map[$date] ?? ['income' => '0.0000', 'expenses' => '0.0000'];
        $flow[$nature] = bcadd($flow[$nature], $amount, 4);
        $map[$date] = $flow;
    }

    /** @param array<string, int[]> $map */
    private function addId(array &$map, string $date, int $id): void
    {
        $ids = $map[$date] ?? [];
        if (! in_array($id, $ids, true)) {
            $ids[] = $id;
        }
        $map[$date] = $ids;
    }

    /** @return array<string, mixed> */
    private function overdueOperation(Operation $operation, ?string $date, string $amount, string $nature): array
    {
        return [
            'id' => 'operation-'.$operation->id,
            'type' => 'operation',
            'invoice_id' => null,
            'operation_id' => (int) $operation->id,
            'date' => $date,
            'label' => $operation->description ?: ($nature === 'INCOME' ? 'Ganho pendente' : 'Gasto pendente'),
            'amount' => bcadd($amount, '0', 4),
            'nature' => $nature,
        ];
    }

    private function shiftDate(string $date, int $days): string
    {
        return (new \DateTimeImmutable($date))->modify(($days >= 0 ? '+' : '').$days.' days')->format('Y-m-d');
    }

    private function shiftMonth(string $month, int $offset): string
    {
        return (new \DateTimeImmutable($month.'-01'))->modify(($offset >= 0 ? '+' : '').$offset.' months')->format('Y-m');
    }

    /** @return array{first:string,last:string,days:int} */
    private function monthBounds(string $month): array
    {
        $first = new \DateTimeImmutable($month.'-01');

        return [
            'first' => $first->format('Y-m-01'),
            'prefix' => $first->format('Y-m-'),
            'last' => $first->modify('last day of this month')->format('Y-m-d'),
            'days' => (int) $first->format('t'),
        ];
    }
}
