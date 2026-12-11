<?php

declare(strict_types=1);

namespace App\Services;

use App\Exceptions\FinancialInvariantViolation;
use App\Models\Card;
use App\Models\CardInvoice;
use App\Models\CardOpeningBalance;
use App\Models\FinancialEntry;
use App\Models\Operation;
use App\Models\OpeningBalanceDistribution;
use App\Models\OpeningBalanceAdjustment;
use Illuminate\Support\Str;
use Carbon\CarbonImmutable;
use App\Models\CardOpeningBalanceReconstruction;
use App\Models\CardOpeningBalanceReconstructionInstallment;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

final class CardOpeningBalanceService
{
    public function __construct(private readonly CardInvoiceSummaryService $invoiceSummaries) {}

    /** @param array<int, array{invoice_id:int, amount:numeric}> $distributions */
    public function create(int $userId, Card $card, string $declaredAmount, array $distributions): CardOpeningBalance
    {
        if ((int) $card->user_id !== $userId || ! preg_match('/^\d{1,15}(?:\.\d{1,2}0{0,2})?$/', $declaredAmount) || bccomp($declaredAmount, '0', 4) <= 0) {
            throw new FinancialInvariantViolation('Cartão ou valor inicial inválido.');
        }
        if ($distributions === []) {
            throw new InvalidArgumentException('É necessária pelo menos uma distribuição.');
        }

        return DB::transaction(function () use ($userId, $card, $declaredAmount, $distributions): CardOpeningBalance {
            $card = Card::query()->lockForUpdate()->findOrFail($card->id);
            if (CardOpeningBalance::query()->where('card_id', $card->id)->exists()) {
                throw new FinancialInvariantViolation('O cartão já possui saldo inicial.');
            }

            $total = '0.0000';
            foreach ($distributions as $item) {
                if (! preg_match('/^\d{1,15}(?:\.\d{1,2}0{0,2})?$/', (string) $item['amount']) || bccomp((string) $item['amount'], '0', 4) <= 0) {
                    throw new FinancialInvariantViolation('A distribuição deve ser positiva e ter até duas casas decimais.');
                }
                $total = bcadd($total, (string) $item['amount'], 4);
            }
            if (bccomp($total, $declaredAmount, 4) !== 0) {
                throw new FinancialInvariantViolation('A soma das distribuições deve ser exatamente igual ao saldo inicial declarado.');
            }

            $operation = Operation::query()->create([
                'user_id' => $userId, 'operation_type' => 'CARD_OPENING_BALANCE',
                'state' => 'REALIZED', 'amount' => $declaredAmount,
                'effective_at' => now(), 'idempotency_key' => 'opening-balance:'.$card->id,
            ]);
            $opening = CardOpeningBalance::query()->create([
                'user_id' => $userId, 'card_id' => $card->id,
                'operation_id' => $operation->id, 'declared_amount' => $declaredAmount,
            ]);

            foreach ($distributions as $item) {
                $invoice = CardInvoice::query()->lockForUpdate()->findOrFail($item['invoice_id']);
                if ((int) $invoice->user_id !== $userId || (int) $invoice->card_id !== (int) $card->id) {
                    throw new FinancialInvariantViolation('A fatura não pertence ao cartão/utilizador.');
                }

                if ($invoice->cycle_state === 'CANCELLED') {
                    throw new FinancialInvariantViolation('Não é possível distribuir dívida numa fatura cancelada.');
                }
                $invoiceSummary = $this->invoiceSummaries->forInvoice((int) $invoice->id);
                if (bccomp($invoiceSummary['obligation_amount'], '0.0000', 4) > 0
                    && bccomp($invoiceSummary['open_amount'], '0.0000', 4) <= 0) {
                    throw new FinancialInvariantViolation('A distribuição só pode usar faturas elegíveis e ainda não totalmente pagas.');
                }
                $entry = FinancialEntry::query()->create([
                    'user_id' => $userId, 'operation_id' => $operation->id,
                    'invoice_id' => $invoice->id, 'amount' => $item['amount'],
                    'effect' => 'DECREASE', 'state' => 'REALIZED',
                ]);
                OpeningBalanceDistribution::query()->create([
                    'opening_balance_id' => $opening->id, 'invoice_id' => $invoice->id,
                    'obligation_entry_id' => $entry->id, 'amount' => $item['amount'],
                ]);
            }
            return $opening->fresh();
        });
    }

    /**
     * Redistribute the effective opening balance across eligible invoice cycles.
     * Existing allocations and payments remain immutable; changes are recorded as correction operations.
     *
     * @param array<int, array{invoice_month:string, amount:string}> $distributions
     */
    public function update(int $userId, Card $card, string $declaredAmount, array $distributions): CardOpeningBalance
    {
        if (! preg_match('/^\d{1,15}(?:\.\d{1,2}0{0,2})?$/', $declaredAmount)) {
            throw new FinancialInvariantViolation('O saldo inicial deve ter até duas casas decimais.');
        }

        return DB::transaction(function () use ($userId, $card, $declaredAmount, $distributions): CardOpeningBalance {
            $lockedCard = Card::query()
                ->where('user_id', $userId)
                ->lockForUpdate()
                ->findOrFail($card->id);
            $opening = CardOpeningBalance::query()
                ->where('card_id', $lockedCard->id)
                ->where('user_id', $userId)
                ->lockForUpdate()
                ->firstOrFail();
            $existing = $opening->distributions()->lockForUpdate()->get()->keyBy('invoice_id');
            $currentDistributed = (string) $existing->sum('amount');
            $currentCorrections = DB::table('financial_entries')
                ->join('operations', 'operations.id', '=', 'financial_entries.operation_id')
                ->where('operations.source_operation_id', $opening->operation_id)
                ->where('operations.operation_type', 'CARD_OPENING_BALANCE_ADJUSTMENT')
                ->selectRaw("COALESCE(SUM(CASE WHEN financial_entries.effect = 'DECREASE' THEN financial_entries.amount ELSE -financial_entries.amount END), 0) as amount")
                ->value('amount');
            $currentDistributed = bcadd($currentDistributed, (string) $currentCorrections, 4);

            $requested = [];
            $hasNewInvoice = false;
            $total = '0.0000';
            $periods = [];
            foreach ($distributions as $item) {
                $amount = (string) $item['amount'];
                if (! preg_match('/^\d{1,15}(?:\.\d{1,2}0{0,2})?$/', $amount)) {
                    throw new FinancialInvariantViolation('A distribuição contém valores inválidos.');
                }
                if (! empty($item['invoice_id'])) {
                    $invoice = CardInvoice::query()
                        ->where('user_id', $userId)
                        ->where('card_id', $lockedCard->id)
                        ->findOrFail((int) $item['invoice_id']);
                    $periodKey = CarbonImmutable::parse($invoice->period_end)->format('Y-m');
                } else {
                    $periodKey = (string) ($item['invoice_month'] ?? '');
                    $period = CarbonImmutable::createFromFormat('!Y-m', $periodKey);
                    if ($period === false) {
                        throw new FinancialInvariantViolation('Indica um mês de fatura válido.');
                    }
                    $invoice = $this->findOrCreateInvoiceForPeriod($userId, $lockedCard, $period);
                }
                if (isset($periods[$periodKey])) {
                    throw new FinancialInvariantViolation('A distribuição contém faturas repetidas.');
                }
                $periods[$periodKey] = true;
                $invoiceId = (int) $invoice->id;
                if (! $existing->has($invoiceId)) {
                    $hasNewInvoice = true;
                }
                if (isset($requested[$invoiceId])) {
                    throw new FinancialInvariantViolation('Cada fatura só pode aparecer uma vez na distribuição.');
                }
                $requested[$invoiceId] = $amount;
                $total = bcadd($total, $amount, 4);
            }

            if (array_diff(array_keys($existing->all()), array_keys($requested)) !== []) {
                throw new FinancialInvariantViolation('As distribuições existentes devem ser mantidas; redistribui os valores sem remover os ciclos já registados.');
            }
            if ($hasNewInvoice && bccomp($declaredAmount, $currentDistributed, 4) <= 0) {
                throw new FinancialInvariantViolation('Só podes adicionar outra fatura quando existir saldo por distribuir.');
            }
            if (bccomp($total, $declaredAmount, 4) !== 0) {
                throw new FinancialInvariantViolation('A soma das distribuições deve ser exatamente igual ao saldo total informado.');
            }

            $invoiceIds = array_map('intval', array_keys($requested));
            $invoices = CardInvoice::query()
                ->where('user_id', $userId)
                ->where('card_id', $lockedCard->id)
                ->whereIn('id', $invoiceIds)
                ->orderBy('id')
                ->lockForUpdate()
                ->get()
                ->keyBy('id');

            if ($invoices->count() !== count($invoiceIds)) {
                throw new FinancialInvariantViolation('Uma das faturas selecionadas não pertence a este cartão.');
            }

            $corrections = DB::table('financial_entries')
                ->join('operations', 'operations.id', '=', 'financial_entries.operation_id')
                ->where('operations.source_operation_id', $opening->operation_id)
                ->where('operations.operation_type', 'CARD_OPENING_BALANCE_ADJUSTMENT')
                ->whereIn('financial_entries.invoice_id', $invoiceIds)
                ->select('financial_entries.invoice_id')
                ->selectRaw("SUM(CASE WHEN financial_entries.effect = 'DECREASE' THEN financial_entries.amount ELSE -financial_entries.amount END) as amount")
                ->groupBy('financial_entries.invoice_id')
                ->pluck('amount', 'invoice_id');

            $reductions = [];
            $increases = [];

            foreach ($invoiceIds as $invoiceId) {
                $distribution = $existing->get($invoiceId);
                $isNewDistribution = $distribution === null;
                if ($invoices->get($invoiceId)->cycle_state === 'CANCELLED') {
                    throw new FinancialInvariantViolation('Não é possível distribuir dívida numa fatura cancelada.');
                }
                $baseAmount = $distribution ? (string) $distribution->amount : '0.0000';
                $correctionAmount = bcadd((string) ($corrections[$invoiceId] ?? '0.0000'), '0.0000', 4);
                $currentAmount = bcadd($baseAmount, $correctionAmount, 4);
                $targetAmount = (string) $requested[$invoiceId];
                $delta = bcsub($targetAmount, $currentAmount, 4);

                $obligationEntryIds = DB::table('financial_entries')
                    ->join('operations', 'operations.id', '=', 'financial_entries.operation_id')
                    ->where('financial_entries.invoice_id', $invoiceId)
                    ->where('financial_entries.effect', 'DECREASE')
                    ->where(function ($query) use ($opening): void {
                        $query->where('operations.id', $opening->operation_id)
                            ->orWhere(function ($adjustmentQuery) use ($opening): void {
                                $adjustmentQuery->where('operations.source_operation_id', $opening->operation_id)
                                    ->where('operations.operation_type', 'CARD_OPENING_BALANCE_ADJUSTMENT');
                            });
                    })
                    ->pluck('financial_entries.id');

                $paid = '0.0000';
                if ($obligationEntryIds->isNotEmpty()) {
                    $allocated = (string) DB::table('payment_allocations')
                        ->whereIn('obligation_entry_id', $obligationEntryIds)
                        ->sum('amount');
                    $reversed = (string) DB::table('payment_reversal_allocations')
                        ->join('payment_allocations', 'payment_allocations.id', '=', 'payment_reversal_allocations.original_payment_allocation_id')
                        ->whereIn('payment_allocations.obligation_entry_id', $obligationEntryIds)
                        ->sum('payment_reversal_allocations.amount');
                    $paid = bcsub($allocated, $reversed, 4);
                }

                $identified = (string) CardOpeningBalanceReconstructionInstallment::query()
                    ->where('invoice_id', $invoiceId)
                    ->whereHas('reconstruction', fn ($query) => $query->where('opening_balance_id', $opening->id))
                    ->sum('amount');
                $legacyIdentified = (string) CardOpeningBalanceReconstruction::query()
                    ->where('opening_balance_id', $opening->id)
                    ->where('invoice_id', $invoiceId)
                    ->whereDoesntHave('installments', fn ($query) => $query->where('invoice_id', $invoiceId))
                    ->sum('current_amount');
                $identified = bcadd($identified, $legacyIdentified, 4);

                if (bccomp($targetAmount, $paid, 4) < 0) {
                    throw new FinancialInvariantViolation('A distribuição não pode ficar abaixo dos pagamentos líquidos já realizados.');
                }
                if (bccomp($targetAmount, $identified, 4) < 0) {
                    throw new FinancialInvariantViolation('A distribuição não pode ficar abaixo das prestações identificadas. Ajusta primeiro as reconstruções.');
                }
                if (! $isNewDistribution && bccomp($currentAmount, '0.0000', 4) > 0
                    && bccomp($paid, $currentAmount, 4) >= 0
                    && bccomp($delta, '0.0000', 4) !== 0) {
                    throw new FinancialInvariantViolation('Uma fatura totalmente paga não pode ter a sua distribuição alterada.');
                }

                if (bccomp($delta, '0.0000', 4) !== 0) {
                    $invoiceSummary = $this->invoiceSummaries->forInvoice($invoiceId);
                    if (bccomp($invoiceSummary['obligation_amount'], '0.0000', 4) > 0
                        && bccomp($invoiceSummary['open_amount'], '0.0000', 4) <= 0) {
                        throw new FinancialInvariantViolation('Uma fatura totalmente paga não pode ter a sua distribuição alterada.');
                    }
                }

                if (bccomp($delta, '0.0000', 4) < 0) {
                    if ($isNewDistribution) {
                        throw new FinancialInvariantViolation('Não é possível reduzir uma fatura que ainda não recebeu distribuição.');
                    }
                    $reductions[] = ['invoice_id' => $invoiceId, 'distribution_id' => $distribution->id, 'amount' => bcmul($delta, '-1', 4)];
                } elseif (bccomp($delta, '0.0000', 4) > 0) {
                    $increases[] = ['invoice_id' => $invoiceId, 'distribution_id' => $distribution?->id, 'is_new' => $isNewDistribution, 'target_amount' => $targetAmount, 'destination_entry_id' => null, 'amount' => $delta];
                }
            }

            $reductionIndex = 0;
            $increaseIndex = 0;
            while (isset($reductions[$reductionIndex], $increases[$increaseIndex])) {
                $source = &$reductions[$reductionIndex];
                $destination = &$increases[$increaseIndex];
                $amount = bccomp($source['amount'], $destination['amount'], 4) <= 0
                    ? $source['amount']
                    : $destination['amount'];

                if ($destination['is_new'] && $destination['distribution_id'] === null) {
                    $destinationEntry = FinancialEntry::query()->create([
                        'user_id' => $userId,
                        'operation_id' => $opening->operation_id,
                        'invoice_id' => $destination['invoice_id'],
                        'amount' => $destination['target_amount'],
                        'effect' => 'DECREASE',
                        'state' => 'REALIZED',
                    ]);
                    $newDistribution = OpeningBalanceDistribution::query()->create([
                        'opening_balance_id' => $opening->id,
                        'invoice_id' => $destination['invoice_id'],
                        'obligation_entry_id' => $destinationEntry->id,
                        'amount' => $destination['target_amount'],
                    ]);
                    $destination['distribution_id'] = $newDistribution->id;
                    $destination['destination_entry_id'] = $destinationEntry->id;
                    $existing->put($destination['invoice_id'], $newDistribution);
                }

                $operation = $this->createCorrectionOperation($userId, $opening, $amount);
                $sourceEntry = $this->createCorrectionEntry($userId, $operation, $source['invoice_id'], $amount, 'INCREASE');
                $destinationEntry = $destination['is_new']
                    ? FinancialEntry::query()->findOrFail($destination['destination_entry_id'])
                    : $this->createCorrectionEntry($userId, $operation, $destination['invoice_id'], $amount, 'DECREASE');

                OpeningBalanceAdjustment::query()->create([
                    'source_distribution_id' => $source['distribution_id'],
                    'correction_operation_id' => $operation->id,
                    'adjustment_type' => 'REDISTRIBUTION',
                    'source_reduction_entry_id' => $sourceEntry->id,
                    'destination_increase_entry_id' => $destinationEntry->id,
                    'amount' => $amount,
                ]);

                $source['amount'] = bcsub($source['amount'], $amount, 4);
                $destination['amount'] = bcsub($destination['amount'], $amount, 4);
                if (bccomp($source['amount'], '0.0000', 4) === 0) {
                    $reductionIndex++;
                }
                if (bccomp($destination['amount'], '0.0000', 4) === 0) {
                    $increaseIndex++;
                }
                unset($source, $destination);
            }

            foreach (array_slice($reductions, $reductionIndex) as $reduction) {
                if (bccomp($reduction['amount'], '0.0000', 4) <= 0) {
                    continue;
                }
                $operation = $this->createCorrectionOperation($userId, $opening, $reduction['amount']);
                $this->createCorrectionEntry($userId, $operation, $reduction['invoice_id'], $reduction['amount'], 'INCREASE');
            }

            foreach (array_slice($increases, $increaseIndex) as $increase) {
                if (bccomp($increase['amount'], '0.0000', 4) <= 0) {
                    continue;
                }
                if ($increase['is_new']) {
                    $entry = FinancialEntry::query()->create([
                        'user_id' => $userId,
                        'operation_id' => $opening->operation_id,
                        'invoice_id' => $increase['invoice_id'],
                        'amount' => $increase['amount'],
                        'effect' => 'DECREASE',
                        'state' => 'REALIZED',
                    ]);
                    OpeningBalanceDistribution::query()->create([
                        'opening_balance_id' => $opening->id,
                        'invoice_id' => $increase['invoice_id'],
                        'obligation_entry_id' => $entry->id,
                        'amount' => $increase['amount'],
                    ]);

                    continue;
                }

                $operation = $this->createCorrectionOperation($userId, $opening, $increase['amount']);
                $this->createCorrectionEntry($userId, $operation, $increase['invoice_id'], $increase['amount'], 'DECREASE');
            }

            return $opening->fresh(['distributions.invoice']);
        });
    }

    private function findOrCreateInvoiceForPeriod(int $userId, Card $card, CarbonImmutable $period): CardInvoice
    {
        $closingDay = (int) $card->closing_day;
        $dueDay = (int) $card->due_day;
        $periodEnd = $this->dateForDay($period, $closingDay);
        $periodStart = $this->dateForDay($period->subMonthNoOverflow(), $closingDay)->addDay();

        $invoice = CardInvoice::query()
            ->where('user_id', $userId)
            ->where('card_id', $card->id)
            ->whereDate('period_start', $periodStart->toDateString())
            ->whereDate('period_end', $periodEnd->toDateString())
            ->first();
        if ($invoice) {
            return $invoice;
        }

        $today = CarbonImmutable::today();
        $currentCycleMonth = $today->startOfMonth();
        if ($today->day > $closingDay) {
            $currentCycleMonth = $currentCycleMonth->addMonthNoOverflow();
        }
        if ($period->startOfMonth()->lessThan($currentCycleMonth)) {
            throw new FinancialInvariantViolation('Só é possível adicionar faturas a partir do ciclo atual ou de ciclos futuros.');
        }

        $dueMonth = $dueDay > $closingDay ? $period : $period->addMonthNoOverflow();
        $dueDate = $this->dateForDay($dueMonth, $dueDay);
        if ($dueDate->lessThanOrEqualTo($periodEnd)) {
            $dueDate = $this->dateForDay($dueMonth->addMonthNoOverflow(), $dueDay);
        }
        $currentEnd = $this->dateForDay($currentCycleMonth, $closingDay);
        $cycleState = $periodEnd->lessThan($today)
            ? 'CLOSED'
            : ($periodEnd->toDateString() === $currentEnd->toDateString() ? 'OPEN' : 'PLANNED');

        return CardInvoice::query()->create([
            'user_id' => $userId,
            'card_id' => $card->id,
            'period_start' => $periodStart->toDateString(),
            'period_end' => $periodEnd->toDateString(),
            'due_date' => $dueDate->toDateString(),
            'cycle_state' => $cycleState,
        ]);
    }

    private function dateForDay(CarbonImmutable $month, int $day): CarbonImmutable
    {
        return $month->startOfMonth()->day(min($day, $month->daysInMonth));
    }

    private function createCorrectionOperation(int $userId, CardOpeningBalance $opening, string $amount): Operation
    {
        return Operation::query()->create([
            'user_id' => $userId,
            'operation_type' => 'CARD_OPENING_BALANCE_ADJUSTMENT',
            'state' => 'REALIZED',
            'amount' => $amount,
            'effective_at' => now(),
            'source_operation_id' => $opening->operation_id,
            'idempotency_key' => 'opening-balance-adjustment:'.$opening->id.':'.Str::uuid(),
        ]);
    }

    private function createCorrectionEntry(int $userId, Operation $operation, int $invoiceId, string $amount, string $effect): FinancialEntry
    {
        return FinancialEntry::query()->create([
            'user_id' => $userId,
            'operation_id' => $operation->id,
            'invoice_id' => $invoiceId,
            'amount' => $amount,
            'effect' => $effect,
            'state' => 'REALIZED',
        ]);
    }

}
