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
        if ($card->user_id !== $userId || bccomp($declaredAmount, '0', 4) <= 0) {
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
                if (bccomp((string) $item['amount'], '0', 4) <= 0) {
                    throw new FinancialInvariantViolation('A distribuição deve ser positiva.');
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
                if ($invoice->user_id !== $userId || $invoice->card_id !== $card->id) {
                    throw new FinancialInvariantViolation('A fatura não pertence ao cartão/utilizador.');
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
     * Correct the declared opening debt and its allocation across existing invoices.
     * Payments and reconstructed installments are never rewritten.
     *
     * @param array<int, array{invoice_id:int, amount:string}> $distributions
     */
    public function update(int $userId, Card $card, string $declaredAmount, array $distributions): CardOpeningBalance
    {
        if (! preg_match('/^\d{1,15}(?:\.\d{1,2})?$/', $declaredAmount)) {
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
                if (isset($requested[$invoiceId]) || ! preg_match('/^\d{1,15}(?:\.\d{1,2})?$/', $amount)) {
                    throw new FinancialInvariantViolation('A distribuição contém faturas repetidas ou valores inválidos.');
                }
                $requested[$invoiceId] = $amount;
                $total = bcadd($total, $amount, 4);
            }

            if (bccomp($total, $declaredAmount, 4) !== 0) {
                throw new FinancialInvariantViolation('A soma das distribuições deve ser exatamente igual ao saldo inicial declarado.');
            }

            $invoiceIds = array_values(array_unique(array_merge(
                $existing->keys()->map(fn ($id): int => (int) $id)->all(),
                array_keys($requested),
            )));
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

            foreach ($invoiceIds as $invoiceId) {
                $amount = (string) ($requested[$invoiceId] ?? '0.00');
                $distribution = $existing->get($invoiceId);
                $oldAmount = (string) ($distribution?->amount ?? '0.0000');

                if ($distribution === null && bccomp($amount, '0.0000', 4) === 0) {
                    continue;
                }

                $entry = $distribution?->obligationEntry;
                if ($distribution !== null && $entry === null) {
                    $entry = FinancialEntry::query()->lockForUpdate()->findOrFail($distribution->obligation_entry_id);
                }

                $paid = '0.0000';
                if ($entry !== null) {
                    $allocated = (string) DB::table('payment_allocations')
                        ->where('obligation_entry_id', $entry->id)
                        ->sum('amount');
                    $reversed = (string) DB::table('payment_reversal_allocations')
                        ->join('payment_allocations', 'payment_allocations.id', '=', 'payment_reversal_allocations.original_payment_allocation_id')
                        ->where('payment_allocations.obligation_entry_id', $entry->id)
                        ->sum('payment_reversal_allocations.amount');
                    $paid = bcsub($allocated, $reversed, 4);
                }

                if (bccomp($amount, $paid, 4) < 0) {
                    throw new FinancialInvariantViolation('O valor de uma fatura não pode ficar abaixo dos pagamentos líquidos já realizados.');
                }
                if (bccomp($oldAmount, '0.0000', 4) > 0 && bccomp($paid, $oldAmount, 4) >= 0 && bccomp($amount, $oldAmount, 4) !== 0) {
                    throw new FinancialInvariantViolation('Uma fatura totalmente paga não pode ter a sua distribuição alterada.');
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

                if (bccomp($amount, $identified, 4) < 0) {
                    throw new FinancialInvariantViolation('A distribuição não pode ficar abaixo do valor das prestações já identificadas. Ajusta primeiro as reconstruções.');
                }

                if ($distribution === null) {
                    $invoiceSummary = $this->invoiceSummaries->forInvoice($invoiceId);
                    if ($invoices[$invoiceId]->cycle_state === 'CLOSED'
                        && bccomp($invoiceSummary['obligation_amount'], '0.0000', 4) > 0
                        && bccomp($invoiceSummary['open_amount'], '0.0000', 4) <= 0) {
                        throw new FinancialInvariantViolation('Não é possível adicionar dívida a uma fatura histórica totalmente paga.');
                    }

                    $entry = FinancialEntry::query()->create([
                        'user_id' => $userId,
                        'operation_id' => $opening->operation_id,
                        'invoice_id' => $invoiceId,
                        'amount' => $amount,
                        'effect' => 'DECREASE',
                        'state' => 'REALIZED',
                    ]);
                    OpeningBalanceDistribution::query()->create([
                        'opening_balance_id' => $opening->id,
                        'invoice_id' => $invoiceId,
                        'obligation_entry_id' => $entry->id,
                        'amount' => $amount,
                    ]);
                    continue;
                }

                $distribution->update(['amount' => $amount]);
                $entry?->update(['amount' => $amount]);
            }

            $opening->update(['declared_amount' => $declaredAmount]);
            $opening->operation()->update(['amount' => $declaredAmount]);

            return $opening->fresh(['distributions.invoice']);
        });
    }

}
