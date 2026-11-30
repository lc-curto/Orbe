<?php

declare(strict_types=1);

namespace App\Services;

use App\Exceptions\FinancialInvariantViolation;
use App\Models\Card;
use App\Models\CardInvoice;
use App\Models\Category;
use App\Models\FinancialEntry;
use App\Models\Operation;
use App\Models\PurchaseAllocation;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

final class PurchaseService
{
    private const MAX_INSTALLMENTS_PER_PURCHASE = 600;

    /**
     * Create a card purchase and allocate its installments to invoices on the server.
     */
    public function createForCard(
        int $userId,
        int $cardId,
        string $amount,
        string $purchasedAt,
        int $installmentsCount,
        int $categoryId,
        ?string $idempotencyKey = null,
        ?string $description = null,
        ?string $notes = null,
    ): Operation {
        $totalCents = $this->amountToCents($amount);
        if (bccomp($totalCents, '0', 0) <= 0 || $installmentsCount < 1 || $installmentsCount > self::MAX_INSTALLMENTS_PER_PURCHASE) {
            throw new FinancialInvariantViolation('Compra e número de prestações devem ser positivos e tecnicamente suportados.');
        }

        if (bccomp($totalCents, (string) $installmentsCount, 0) < 0) {
            throw new FinancialInvariantViolation('O valor não permite prestações positivas em cêntimos.');
        }

        $normalizedAmount = bcadd(bcdiv($totalCents, '100', 2), '0', 4);
        $purchaseDate = CarbonImmutable::parse($purchasedAt)->startOfDay();
        $payloadHash = hash('sha256', json_encode([
            'card_id' => $cardId,
            'amount_cents' => $totalCents,
            'purchased_at' => $purchaseDate->toDateString(),
            'installments_count' => $installmentsCount,
            'category_id' => $categoryId,
            'description' => $description,
            'notes' => $notes,
        ], JSON_THROW_ON_ERROR));

        return DB::transaction(function () use ($userId, $cardId, $normalizedAmount, $totalCents, $purchaseDate, $installmentsCount, $categoryId, $idempotencyKey, $description, $notes, $payloadHash): Operation {
            // Serialize idempotency checks for this user and avoid duplicate concurrent writes.
            User::query()->lockForUpdate()->findOrFail($userId);

            if ($idempotencyKey !== null) {
                $existing = Operation::query()
                    ->where('user_id', $userId)
                    ->where('idempotency_key', $idempotencyKey)
                    ->lockForUpdate()
                    ->first();

                if ($existing !== null) {
                    if ($existing->idempotency_payload_hash !== $payloadHash) {
                        throw new FinancialInvariantViolation('A chave de idempotência já foi utilizada com outro pedido.');
                    }

                    return $existing->fresh(['category', 'entries.invoice']);
                }
            }

            $card = Card::query()->lockForUpdate()->findOrFail($cardId);
            if ($card->user_id !== $userId || $card->status !== 'ACTIVE') {
                throw new FinancialInvariantViolation('O cartão não pertence ao utilizador ou não está ativo.');
            }
            if ($card->closing_day === null || $card->due_day === null) {
                throw new FinancialInvariantViolation('O cartão precisa de dia de fecho e dia de vencimento configurados.');
            }

            $category = Category::query()
                ->where('id', $categoryId)
                ->where('user_id', $userId)
                ->where('nature', 'EXPENSE')
                ->where('status', 'ACTIVE')
                ->lockForUpdate()
                ->first();

            if ($category === null) {
                throw new FinancialInvariantViolation('A categoria deve ser ativa, de despesa e pertencer ao utilizador.');
            }

            $closingDay = (int) $card->closing_day;
            $dueDay = (int) $card->due_day;
            $today = CarbonImmutable::today();
            $currentCycleMonth = $today->startOfMonth();
            if ($today->day > $closingDay) {
                $currentCycleMonth = $currentCycleMonth->addMonthNoOverflow();
            }
            $currentCycleEnd = $this->dateForDay($currentCycleMonth, $closingDay);
            $currentCycleStart = $this->dateForDay($currentCycleMonth->subMonthNoOverflow(), $closingDay)->addDay();
            $openInvoice = CardInvoice::query()
                ->where('card_id', $card->id)
                ->where('cycle_state', 'OPEN')
                ->lockForUpdate()
                ->first();

            if ($openInvoice !== null && ($openInvoice->period_end->toDateString() !== $currentCycleEnd->toDateString() || $openInvoice->period_start->toDateString() !== $currentCycleStart->toDateString())) {
                throw new FinancialInvariantViolation('Existe uma fatura aberta incompatível com o ciclo configurado do cartão.');
            }

            $firstMonth = $purchaseDate->startOfMonth();
            if ($purchaseDate->day > $closingDay) {
                $firstMonth = $firstMonth->addMonthNoOverflow();
            }
            $periodStart = $this->dateForDay($firstMonth->subMonthNoOverflow(), $closingDay)->addDay();
            $installmentAmounts = $this->splitCents($totalCents, $installmentsCount);

            $operation = Operation::query()->create([
                'user_id' => $userId,
                'category_id' => $category->id,
                'operation_type' => 'PURCHASE',
                'state' => 'REALIZED',
                'amount' => $normalizedAmount,
                'description' => $description,
                'notes' => $notes,
                'installments_count' => $installmentsCount,
                'transaction_at' => $purchaseDate,
                'effective_at' => $purchaseDate,
                'idempotency_key' => $idempotencyKey,
                'idempotency_payload_hash' => $idempotencyKey === null ? null : $payloadHash,
            ]);

            for ($index = 0; $index < $installmentsCount; $index++) {
                $cycleMonth = $firstMonth->addMonthsNoOverflow($index);
                $closingDate = $this->dateForDay($cycleMonth, $closingDay);
                $cycleStart = $index === 0
                    ? $periodStart
                    : $this->dateForDay($cycleMonth->subMonthNoOverflow(), $closingDay)->addDay();
                $dueMonth = $dueDay > $closingDay ? $cycleMonth : $cycleMonth->addMonthNoOverflow();
                $dueDate = $this->dateForDay($dueMonth, $dueDay);
                if ($dueDate->lessThanOrEqualTo($closingDate)) {
                    $dueMonth = $dueMonth->addMonthNoOverflow();
                    $dueDate = $this->dateForDay($dueMonth, $dueDay);
                }

                $invoice = CardInvoice::query()
                    ->where('card_id', $card->id)
                    ->where('period_start', $cycleStart->toDateString())
                    ->where('period_end', $closingDate->toDateString())
                    ->lockForUpdate()
                    ->first();

                if ($invoice === null) {
                    $cycleState = $closingDate->lessThan($today)
                        ? 'CLOSED'
                        : ($closingDate->toDateString() === $currentCycleEnd->toDateString() ? 'OPEN' : 'PLANNED');

                    $invoice = CardInvoice::query()->create([
                        'user_id' => $userId,
                        'card_id' => $card->id,
                        'period_start' => $cycleStart->toDateString(),
                        'period_end' => $closingDate->toDateString(),
                        'due_date' => $dueDate->toDateString(),
                        'cycle_state' => $cycleState,
                    ]);
                } else {
                    if ($invoice->user_id !== $userId || $invoice->card_id !== $card->id) {
                        throw new FinancialInvariantViolation('A fatura calculada não pertence ao cartão/utilizador.');
                    }
                    if ($invoice->due_date === null || $invoice->due_date->toDateString() !== $dueDate->toDateString()) {
                        throw new FinancialInvariantViolation('A data de vencimento da fatura diverge da configuração do cartão.');
                    }
                }

                $allocation = PurchaseAllocation::query()->create([
                    'purchase_operation_id' => $operation->id,
                    'invoice_id' => $invoice->id,
                    'amount' => $installmentAmounts[$index],
                ]);

                FinancialEntry::query()->create([
                    'user_id' => $userId,
                    'operation_id' => $operation->id,
                    'invoice_id' => $invoice->id,
                    'purchase_allocation_id' => $allocation->id,
                    'amount' => $installmentAmounts[$index],
                    'effect' => 'DECREASE',
                    'state' => 'REALIZED',
                    'effective_at' => $purchaseDate,
                ]);
            }

            return $operation->fresh(['category', 'entries.invoice']);
        });
    }

    /**
     * Legacy domain entry point retained for existing internal callers/tests.
     * New API purchases must use createForCard() so the client cannot choose invoices.
     *
     * @param  array<int, array{invoice_id:int, amount:numeric}>  $allocations
     */
    public function create(int $userId, string $amount, array $allocations, ?string $idempotencyKey = null): Operation
    {
        if (bccomp($amount, '0', 4) <= 0 || $allocations === []) {
            throw new InvalidArgumentException('Compra e alocações devem ter valores positivos.');
        }

        return DB::transaction(function () use ($userId, $amount, $allocations, $idempotencyKey): Operation {
            if ($idempotencyKey !== null) {
                $existing = Operation::query()->where('user_id', $userId)->where('idempotency_key', $idempotencyKey)->first();
                if ($existing) {
                    return $existing;
                }
            }

            $total = '0.0000';
            foreach ($allocations as $item) {
                if (bccomp((string) $item['amount'], '0', 4) <= 0) {
                    throw new FinancialInvariantViolation('Alocação inválida.');
                }
                $total = bcadd($total, (string) $item['amount'], 4);
            }
            if (bccomp($total, $amount, 4) !== 0) {
                throw new FinancialInvariantViolation('As alocações devem totalizar a compra.');
            }

            $operation = Operation::query()->create([
                'user_id' => $userId,
                'operation_type' => 'PURCHASE',
                'state' => 'REALIZED',
                'amount' => $amount,
                'effective_at' => now(),
                'idempotency_key' => $idempotencyKey,
            ]);

            foreach ($allocations as $item) {
                $invoice = CardInvoice::query()->lockForUpdate()->findOrFail($item['invoice_id']);
                if ($invoice->user_id !== $userId) {
                    throw new FinancialInvariantViolation('A fatura não pertence ao utilizador.');
                }
                $allocation = PurchaseAllocation::query()->create([
                    'purchase_operation_id' => $operation->id,
                    'invoice_id' => $invoice->id,
                    'amount' => $item['amount'],
                ]);
                FinancialEntry::query()->create([
                    'user_id' => $userId,
                    'operation_id' => $operation->id,
                    'invoice_id' => $invoice->id,
                    'purchase_allocation_id' => $allocation->id,
                    'amount' => $item['amount'],
                    'effect' => 'DECREASE',
                    'state' => 'REALIZED',
                    'effective_at' => now(),
                ]);
            }

            return $operation->fresh();
        });
    }

    private function amountToCents(string $amount): string
    {
        if (! preg_match('/^\\d{1,15}(?:\\.\\d{1,2})?$/', $amount)) {
            throw new FinancialInvariantViolation('O valor deve ser expresso em cêntimos, com no máximo duas casas decimais.');
        }

        [$whole, $fraction] = array_pad(explode('.', $amount, 2), 2, '');
        $whole = ltrim($whole, '0') ?: '0';
        $fraction = str_pad($fraction, 2, '0');

        return bcadd(bcmul($whole, '100', 0), $fraction, 0);
    }

    /** @return array<int, string> */
    private function splitCents(string $totalCents, int $count): array
    {
        $baseCents = bcdiv($totalCents, (string) $count, 0);
        $remainder = (int) bcmod($totalCents, (string) $count);
        $installments = [];

        for ($index = 0; $index < $count; $index++) {
            $cents = $index < $remainder ? bcadd($baseCents, '1', 0) : $baseCents;
            $installments[] = bcadd(bcdiv($cents, '100', 2), '0', 4);
        }

        return $installments;
    }

    private function dateForDay(CarbonImmutable $month, int $day): CarbonImmutable
    {
        $monthStart = $month->startOfMonth();

        return $monthStart->setDay(min($day, $monthStart->daysInMonth));
    }
}
