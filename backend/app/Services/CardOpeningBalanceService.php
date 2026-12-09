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
     * Apply corrections to the effective opening balance across the original invoice set.
     * The original operation, distributions, payments and reconstructions remain immutable.
     *
     * @param array<int, array{invoice_id:int, amount:string}> $distributions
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

            $requested = [];
            $total = '0.0000';
            foreach ($distributions as $item) {
                $invoiceId = (int) $item['invoice_id'];
                $amount = (string) $item['amount'];
                if (isset($requested[$invoiceId]) || ! preg_match('/^\d{1,15}(?:\.\d{1,2}0{0,2})?$/', $amount)) {
                    throw new FinancialInvariantViolation('A distribuição contém faturas repetidas ou valores inválidos.');
                }
                $requested[$invoiceId] = $amount;
                $total = bcadd($total, $amount, 4);
            }

            if (array_diff(array_keys($existing->all()), array_keys($requested)) !== []
                || array_diff(array_keys($requested), array_keys($existing->all())) !== []) {
                throw new FinancialInvariantViolation('A edição só pode redistribuir entre as faturas incluídas no saldo inicial original.');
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
                if ($invoices->get($invoiceId)->cycle_state === 'CANCELLED') {
                    throw new FinancialInvariantViolation('Não é possível alterar a distribuição de uma fatura cancelada.');
                }
                $baseAmount = (string) $distribution->amount;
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
                if (bccomp($currentAmount, '0.0000', 4) > 0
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
                    $reductions[] = ['invoice_id' => $invoiceId, 'distribution_id' => $distribution->id, 'amount' => bcmul($delta, '-1', 4)];
                } elseif (bccomp($delta, '0.0000', 4) > 0) {
                    $increases[] = ['invoice_id' => $invoiceId, 'amount' => $delta];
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

                $operation = $this->createCorrectionOperation($userId, $opening, $amount);
                $sourceEntry = $this->createCorrectionEntry($userId, $operation, $source['invoice_id'], $amount, 'INCREASE');
                $destinationEntry = $this->createCorrectionEntry($userId, $operation, $destination['invoice_id'], $amount, 'DECREASE');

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
                $operation = $this->createCorrectionOperation($userId, $opening, $increase['amount']);
                $this->createCorrectionEntry($userId, $operation, $increase['invoice_id'], $increase['amount'], 'DECREASE');
            }

            return $opening->fresh(['distributions.invoice']);
        });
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
