<?php

declare(strict_types=1);

namespace App\Services;

use App\Exceptions\FinancialInvariantViolation;
use App\Models\Card;
use App\Models\CardInvoice;
use App\Models\FinancialEntry;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

final class CardRegistrationService
{
    public function __construct(
        private readonly CardOpeningBalanceService $openingBalances,
        private readonly CardOpeningBalanceReconstructionService $reconstructions,
        private readonly CardInvoiceSummaryService $invoiceSummaries,
    ) {
    }

    /**
     * @param array<int, array{invoice_month:string, amount:string}> $distributions
     */
    public function create(
        int $userId,
        string $name,
        string $creditLimit,
        int $closingDay,
        int $dueDay,
        string $openingAmount,
        array $distributions,
        array $reconstructions = [],
    ): Card {
        return DB::transaction(function () use ($userId, $name, $creditLimit, $closingDay, $dueDay, $openingAmount, $distributions, $reconstructions): Card {
            if (Card::query()->where('user_id', $userId)->where('name', $name)->exists()) {
                throw new FinancialInvariantViolation('Já existe um cartão com este nome.');
            }

            $card = Card::query()->create([
                'user_id' => $userId,
                'name' => $name,
                'credit_limit' => $creditLimit,
                'closing_day' => $closingDay,
                'due_day' => $dueDay,
                'status' => 'ACTIVE',
            ]);

            $amountCents = $this->toCents($openingAmount);
            if ($amountCents === '0' && $distributions !== []) {
                throw new FinancialInvariantViolation('Um saldo inicial zero não aceita distribuições.');
            }
            if ($amountCents !== '0' && $distributions === []) {
                throw new FinancialInvariantViolation('Distribua o saldo inicial pelas faturas correspondentes.');
            }

            $totalCents = '0';
            $months = [];
            foreach ($distributions as $distribution) {
                $period = CarbonImmutable::createFromFormat('!Y-m', $distribution['invoice_month']);
                if ($period === false) {
                    throw new FinancialInvariantViolation('Cada período deve identificar o primeiro dia de um mês.');
                }
                $key = $period->format('Y-m');
                if (isset($months[$key])) {
                    throw new FinancialInvariantViolation('Não repita o mesmo mês na distribuição.');
                }
                $months[$key] = ['period' => $period, 'amount' => $distribution['amount']];
                $totalCents = bcadd($totalCents, $this->toCents($distribution['amount']), 0);
            }

            if ($amountCents !== '0' && bccomp($totalCents, $amountCents, 0) !== 0) {
                throw new FinancialInvariantViolation('A soma distribuída deve ser exatamente igual ao saldo inicial declarado.');
            }

            $today = CarbonImmutable::today();
            $currentCycleMonth = $today->startOfMonth();
            if ($today->day > $closingDay) {
                $currentCycleMonth = $currentCycleMonth->addMonthNoOverflow();
            }
            // A distribuição representa a dívida real ao longo de todas as faturas,
            // incluindo prestações que ainda vencerão. O estado PLANNED é definido
            // pelo ciclo; não impede a associação de uma obrigação já contraída.

            $monthsToCreate = array_keys($months);
            $monthsToCreate[] = $currentCycleMonth->format('Y-m');
            foreach ($reconstructions as $reconstruction) {
                $invoiceMonth = CarbonImmutable::createFromFormat('!Y-m', $reconstruction['invoice_month']);
                foreach ($reconstruction['items'] as $item) {
                    $count = (int) $item['installments_count'];
                    $currentNumber = (int) $item['current_installment_number'];
                    if ($count < 1 || $currentNumber < 1 || $currentNumber > $count) {
                        throw new FinancialInvariantViolation('O número da prestação atual não é válido.');
                    }
                    $lastMonth = $invoiceMonth->addMonthsNoOverflow($count - $currentNumber);
                    $monthsToCreate[] = $lastMonth->format('Y-m');
                }
            }
            $monthsToCreate = array_values(array_unique($monthsToCreate));
            sort($monthsToCreate);
            $first = CarbonImmutable::createFromFormat('!Y-m', $monthsToCreate[0]);
            $last = CarbonImmutable::createFromFormat('!Y-m', $monthsToCreate[count($monthsToCreate) - 1]);
            $currentEnd = $this->dateForDay($currentCycleMonth, $closingDay);

            for ($month = $first; $month->lessThanOrEqualTo($last); $month = $month->addMonthNoOverflow()) {
                $periodEnd = $this->dateForDay($month, $closingDay);
                $periodStart = $this->dateForDay($month->subMonthNoOverflow(), $closingDay)->addDay();
                $dueMonth = $dueDay > $closingDay ? $month : $month->addMonthNoOverflow();
                $dueDate = $this->dateForDay($dueMonth, $dueDay);
                if ($dueDate->lessThanOrEqualTo($periodEnd)) {
                    $dueDate = $this->dateForDay($dueMonth->addMonthNoOverflow(), $dueDay);
                }
                $cycleState = $periodEnd->lessThan($today)
                    ? 'CLOSED'
                    : ($periodEnd->toDateString() === $currentEnd->toDateString() ? 'OPEN' : 'PLANNED');

                CardInvoice::query()->firstOrCreate(
                    [
                        'card_id' => $card->id,
                        'period_start' => $periodStart->toDateString(),
                        'period_end' => $periodEnd->toDateString(),
                    ],
                    [
                        'user_id' => $userId,
                        'due_date' => $dueDate->toDateString(),
                        'cycle_state' => $cycleState,
                    ],
                );
            }

            $invoiceIds = [];
            $invoicesByMonth = [];
            foreach ($months as $distribution) {
                $periodEnd = $this->dateForDay($distribution['period'], $closingDay);
                $periodStart = $this->dateForDay($distribution['period']->subMonthNoOverflow(), $closingDay)->addDay();
                $invoice = CardInvoice::query()
                    ->where('card_id', $card->id)
                    ->whereDate('period_start', $periodStart->toDateString())
                    ->whereDate('period_end', $periodEnd->toDateString())
                    ->firstOrFail();
                $invoiceIds[] = [
                    'invoice_id' => $invoice->id,
                    'amount' => $distribution['amount'],
                ];
                $invoicesByMonth[$distribution['period']->format('Y-m')] = $invoice;
            }

            // Map every generated cycle so reconstructed plans can link their
            // remaining installments to future invoices without creating entries.
            for ($month = $first; $month->lessThanOrEqualTo($last); $month = $month->addMonthNoOverflow()) {
                $periodEnd = $this->dateForDay($month, $closingDay);
                $periodStart = $this->dateForDay($month->subMonthNoOverflow(), $closingDay)->addDay();
                $invoicesByMonth[$month->format('Y-m')] = CardInvoice::query()
                    ->where('card_id', $card->id)
                    ->whereDate('period_start', $periodStart->toDateString())
                    ->whereDate('period_end', $periodEnd->toDateString())
                    ->firstOrFail();
            }

            if ($amountCents !== '0') {
                $opening = $this->openingBalances->create($userId, $card, $openingAmount, $invoiceIds);
                foreach ($reconstructions as $reconstruction) {
                    $invoice = $invoicesByMonth[$reconstruction['invoice_month']] ?? null;
                    if ($invoice === null) {
                        throw new FinancialInvariantViolation('A reconstrução só pode ser associada a uma fatura incluída na distribuição do saldo inicial.');
                    }
                    $this->reconstructions->createForInvoice($userId, $card, $opening, (int) $invoice->id, $reconstruction['items']);
                }
            } elseif ($reconstructions !== []) {
                throw new FinancialInvariantViolation('Não é possível reconstruir compras sem saldo inicial distribuído.');
            }

            return $card->fresh(['invoices']);
        });
    }


    /**
     * Update card settings without rewriting financial history.
     * Closing-day changes are allowed only before the card has invoice entries.
     */
    public function update(int $userId, Card $card, string $name, string $creditLimit, int $closingDay, int $dueDay): Card
    {
        return DB::transaction(function () use ($userId, $card, $name, $creditLimit, $closingDay, $dueDay): Card {
            $lockedCard = Card::query()
                ->where('user_id', $userId)
                ->lockForUpdate()
                ->findOrFail($card->id);

            if (Card::query()
                ->where('user_id', $userId)
                ->where('name', $name)
                ->where('id', '!=', $lockedCard->id)
                ->exists()) {
                throw new FinancialInvariantViolation('Já existe um cartão com este nome.');
            }

            $closingDayChanged = (int) $lockedCard->closing_day !== $closingDay;
            $today = CarbonImmutable::today();

            if ($closingDayChanged) {
                $hasFinancialActivity = FinancialEntry::query()
                    ->whereIn('invoice_id', CardInvoice::query()->select('id')->where('card_id', $lockedCard->id))
                    ->exists();

                if ($hasFinancialActivity) {
                    throw new FinancialInvariantViolation(
                        'Não é possível alterar o dia de fecho depois de existirem movimentos ou saldo inicial. As faturas existentes preservam os seus ciclos.',
                    );
                }

                $invoices = CardInvoice::query()
                    ->where('card_id', $lockedCard->id)
                    ->orderBy('period_end')
                    ->lockForUpdate()
                    ->get();

                CardInvoice::query()
                    ->where('card_id', $lockedCard->id)
                    ->update(['cycle_state' => 'CLOSED']);

                $currentCycleMonth = $today->startOfMonth();
                if ($today->day > $closingDay) {
                    $currentCycleMonth = $currentCycleMonth->addMonthNoOverflow();
                }
                $currentPeriodEnd = $this->dateForDay($currentCycleMonth, $closingDay);

                foreach ($invoices as $invoice) {
                    $periodMonth = CarbonImmutable::parse($invoice->period_end)->startOfMonth();
                    $periodEnd = $this->dateForDay($periodMonth, $closingDay);
                    $periodStart = $this->dateForDay($periodMonth->subMonthNoOverflow(), $closingDay)->addDay();
                    $cycleState = $periodEnd->lessThan($today)
                        ? 'CLOSED'
                        : ($periodEnd->toDateString() === $currentPeriodEnd->toDateString() ? 'OPEN' : 'PLANNED');

                    $invoice->update([
                        'period_start' => $periodStart->toDateString(),
                        'period_end' => $periodEnd->toDateString(),
                        'due_date' => $this->dueDateForCycle($periodMonth, $closingDay, $dueDay)->toDateString(),
                        'cycle_state' => $cycleState,
                    ]);
                }
            } elseif ((int) $lockedCard->due_day !== $dueDay) {
                $futureInvoices = CardInvoice::query()
                    ->where('card_id', $lockedCard->id)
                    ->whereDate('period_end', '>=', $today->toDateString())
                    ->lockForUpdate()
                    ->get();

                foreach ($futureInvoices as $invoice) {
                    $summary = $this->invoiceSummaries->forInvoice((int) $invoice->id);
                    if (bccomp($summary['obligation_amount'], '0.0000', 4) > 0
                        && bccomp($summary['open_amount'], '0.0000', 4) <= 0) {
                        continue;
                    }

                    $periodMonth = CarbonImmutable::parse($invoice->period_end)->startOfMonth();
                    $invoice->update([
                        'due_date' => $this->dueDateForCycle($periodMonth, $closingDay, $dueDay)->toDateString(),
                    ]);
                }
            }

            $lockedCard->update([
                'name' => $name,
                'credit_limit' => $creditLimit,
                'closing_day' => $closingDay,
                'due_day' => $dueDay,
            ]);

            return $lockedCard->fresh(['invoices']);
        });
    }

    private function dueDateForCycle(CarbonImmutable $month, int $closingDay, int $dueDay): CarbonImmutable
    {
        $dueMonth = $dueDay > $closingDay ? $month : $month->addMonthNoOverflow();
        $dueDate = $this->dateForDay($dueMonth, $dueDay);

        if ($dueDate->lessThanOrEqualTo($this->dateForDay($month, $closingDay))) {
            $dueDate = $this->dateForDay($dueMonth->addMonthNoOverflow(), $dueDay);
        }

        return $dueDate;
    }

    private function toCents(string $amount): string
    {
        if (! preg_match('/^\d{1,15}(?:\.\d{1,2})?$/', $amount)) {
            throw new FinancialInvariantViolation('Os valores devem ser positivos e ter até duas casas decimais.');
        }

        return bcmul(bcadd($amount, '0', 2), '100', 0);
    }

    private function dateForDay(CarbonImmutable $month, int $day): CarbonImmutable
    {
        return $month->startOfMonth()->day(min($day, $month->daysInMonth));
    }
}
