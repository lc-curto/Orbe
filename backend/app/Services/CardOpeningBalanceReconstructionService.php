<?php

declare(strict_types=1);

namespace App\Services;

use App\Exceptions\FinancialInvariantViolation;
use App\Models\Card;
use App\Models\CardInvoice;
use App\Models\CardOpeningBalance;
use App\Models\CardOpeningBalanceReconstruction;
use App\Models\CardOpeningBalanceReconstructionInstallment;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

final class CardOpeningBalanceReconstructionService
{
    /**
     * @param array<int, array{description:string,purchase_amount:string,installments_count:int,current_installment_number:int,current_amount:string,schedule:array<int,array{number:int,amount:string}>}> $items
     */
    public function createForInvoice(int $userId, Card $card, CardOpeningBalance $openingBalance, int $invoiceId, array $items): array
    {
        return DB::transaction(function () use ($userId, $card, $openingBalance, $invoiceId, $items): array {
            $invoice = CardInvoice::query()
                ->where('id', $invoiceId)
                ->where('card_id', $card->id)
                ->where('user_id', $userId)
                ->lockForUpdate()
                ->firstOrFail();

            $currentDistribution = $openingBalance->distributions()
                ->where('invoice_id', $invoice->id)
                ->lockForUpdate()
                ->first();

            if ($currentDistribution === null) {
                throw new FinancialInvariantViolation('A fatura não pertence à distribuição do saldo inicial.');
            }

            $pendingByInvoice = [];
            $prepared = [];

            foreach ($items as $item) {
                $count = (int) $item['installments_count'];
                $currentNumber = (int) $item['current_installment_number'];
                if ($count < 1 || $currentNumber < 1 || $currentNumber > $count) {
                    throw new FinancialInvariantViolation('O número da prestação atual não é válido.');
                }

                $schedule = $item['schedule'];
                if (count($schedule) !== $count) {
                    throw new FinancialInvariantViolation('O calendário deve conter exatamente todas as prestações.');
                }

                $scheduleByNumber = [];
                $scheduleTotal = '0.0000';
                foreach ($schedule as $installment) {
                    $number = (int) $installment['number'];
                    $amount = (string) $installment['amount'];
                    if ($number < 1 || $number > $count || isset($scheduleByNumber[$number]) || bccomp($amount, '0', 4) <= 0) {
                        throw new FinancialInvariantViolation('O calendário de prestações contém valores inválidos.');
                    }
                    $scheduleByNumber[$number] = $amount;
                    $scheduleTotal = bcadd($scheduleTotal, $amount, 4);
                }

                if (count($scheduleByNumber) !== $count || bccomp($scheduleTotal, (string) $item['purchase_amount'], 4) !== 0) {
                    throw new FinancialInvariantViolation('A soma do calendário deve corresponder ao valor original da compra.');
                }

                $currentScheduleAmount = $scheduleByNumber[$currentNumber] ?? null;
                if (bccomp((string) $item['purchase_amount'], '0', 4) <= 0
                    || $currentScheduleAmount === null
                    || bccomp((string) $item['current_amount'], '0', 4) <= 0
                    || bccomp((string) $item['current_amount'], $currentScheduleAmount, 4) > 0) {
                    throw new FinancialInvariantViolation('O saldo da prestação atual deve ser positivo e não pode exceder o valor previsto.');
                }

                $firstMonth = CarbonImmutable::parse($invoice->period_end)
                    ->startOfMonth()
                    ->subMonthsNoOverflow($currentNumber - 1);

                for ($number = $currentNumber; $number <= $count; $number++) {
                    $month = $firstMonth->addMonthsNoOverflow($number - 1);
                    $closingDay = (int) $card->closing_day;
                    $periodEnd = $month->day(min($closingDay, $month->daysInMonth))->toDateString();
                    $targetInvoice = CardInvoice::query()
                        ->where('card_id', $card->id)
                        ->where('user_id', $userId)
                        ->whereDate('period_end', $periodEnd)
                        ->lockForUpdate()
                        ->first();

                    if ($targetInvoice === null) {
                        throw new FinancialInvariantViolation('Não foi possível associar uma prestação à fatura correspondente.');
                    }

                    $distribution = $openingBalance->distributions()
                        ->where('invoice_id', $targetInvoice->id)
                        ->lockForUpdate()
                        ->first();

                    if ($distribution === null) {
                        throw new FinancialInvariantViolation('Distribui primeiro o saldo da fatura que contém cada prestação ainda por vencer.');
                    }

                    $amount = $number === $currentNumber
                        ? (string) $item['current_amount']
                        : $scheduleByNumber[$number];

                    $pendingByInvoice[$targetInvoice->id] = bcadd(
                        (string) ($pendingByInvoice[$targetInvoice->id] ?? '0.0000'),
                        $amount,
                        4,
                    );
                    $prepared[] = [
                        'item' => $item,
                        'first_month' => $firstMonth,
                        'invoice_id' => $targetInvoice->id,
                        'number' => $number,
                        'amount' => $amount,
                    ];
                }
            }

            foreach ($pendingByInvoice as $targetInvoiceId => $pendingAmount) {
                $distribution = $openingBalance->distributions()
                    ->where('invoice_id', $targetInvoiceId)
                    ->lockForUpdate()
                    ->firstOrFail();
                $alreadyIdentified = (string) CardOpeningBalanceReconstructionInstallment::query()
                    ->where('invoice_id', $targetInvoiceId)
                    ->whereHas('reconstruction', fn ($query) => $query->where('opening_balance_id', $openingBalance->id))
                    ->sum('amount');

                if (bccomp(bcadd($alreadyIdentified, $pendingAmount, 4), (string) $distribution->amount, 4) > 0) {
                    throw new FinancialInvariantViolation('As prestações reconstruídas ultrapassam o valor distribuído para uma das faturas.');
                }
            }

            $createdByItem = [];
            foreach ($items as $index => $item) {
                $firstMonth = CarbonImmutable::parse($invoice->period_end)
                    ->startOfMonth()
                    ->subMonthsNoOverflow(((int) $item['current_installment_number']) - 1);

                $createdByItem[$index] = CardOpeningBalanceReconstruction::query()->create([
                    'opening_balance_id' => $openingBalance->id,
                    'invoice_id' => $invoice->id,
                    'description' => trim($item['description']),
                    'purchase_amount' => $item['purchase_amount'],
                    'installments_count' => $item['installments_count'],
                    'current_installment_number' => $item['current_installment_number'],
                    'current_amount' => $item['current_amount'],
                    'first_installment_month' => $firstMonth->startOfMonth()->toDateString(),
                    'installment_schedule' => $item['schedule'],
                ]);
            }

            foreach ($prepared as $allocation) {
                $reconstructionIndex = array_search($allocation['item'], $items, true);
                if ($reconstructionIndex === false) {
                    throw new FinancialInvariantViolation('Não foi possível associar a prestação à compra reconstruída.');
                }
                CardOpeningBalanceReconstructionInstallment::query()->create([
                    'reconstruction_id' => $createdByItem[$reconstructionIndex]->id,
                    'invoice_id' => $allocation['invoice_id'],
                    'installment_number' => $allocation['number'],
                    'amount' => $allocation['amount'],
                ]);
            }

            return array_values($createdByItem);
        });
    }
}
