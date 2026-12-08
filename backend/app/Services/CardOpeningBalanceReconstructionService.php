<?php

declare(strict_types=1);

namespace App\Services;

use App\Exceptions\FinancialInvariantViolation;
use App\Models\Card;
use App\Models\CardOpeningBalance;
use App\Models\CardOpeningBalanceReconstruction;
use App\Models\CardInvoice;
use Illuminate\Support\Facades\DB;

final class CardOpeningBalanceReconstructionService
{
    /**
     * @param array<int, array{description:string,purchase_amount:string,installments_count:int,current_installment_number:int,current_amount:string,schedule:array<int,array{number:int,amount:string}>}> $items
     */
    public function createForInvoice(int $userId, Card $card, CardOpeningBalance $openingBalance, int $invoiceId, array $items): array
    {
        return DB::transaction(function () use ($userId, $card, $openingBalance, $invoiceId, $items): array {
            $invoice = CardInvoice::query()->where('id', $invoiceId)->where('card_id', $card->id)->where('user_id', $userId)->lockForUpdate()->firstOrFail();
            $distribution = $openingBalance->distributions()->where('invoice_id', $invoice->id)->lockForUpdate()->first();

            if ($distribution === null) {
                throw new FinancialInvariantViolation('A fatura não pertence à distribuição do saldo inicial.');
            }

            $alreadyIdentified = (string) CardOpeningBalanceReconstruction::query()
                ->where('opening_balance_id', $openingBalance->id)
                ->where('invoice_id', $invoice->id)
                ->sum('current_amount');
            $newTotal = '0.0000';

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
                $scheduleTotal = '0.0000';
                $numbers = [];
                foreach ($schedule as $installment) {
                    $number = (int) $installment['number'];
                    $amount = (string) $installment['amount'];
                    if ($number < 1 || $number > $count || isset($numbers[$number]) || bccomp($amount, '0', 4) <= 0) {
                        throw new FinancialInvariantViolation('O calendário de prestações contém valores inválidos.');
                    }
                    $numbers[$number] = true;
                    $scheduleTotal = bcadd($scheduleTotal, $amount, 4);
                }
                if (count($numbers) !== $count || bccomp($scheduleTotal, (string) $item['purchase_amount'], 4) !== 0) {
                    throw new FinancialInvariantViolation('A soma do calendário deve corresponder ao valor original da compra.');
                }

                $currentScheduleAmount = null;
                foreach ($schedule as $installment) {
                    if ((int) $installment['number'] === $currentNumber) {
                        $currentScheduleAmount = (string) $installment['amount'];
                        break;
                    }
                }
                if (bccomp((string) $item['purchase_amount'], '0', 4) <= 0 || $currentScheduleAmount === null || bccomp((string) $item['current_amount'], $currentScheduleAmount, 4) > 0) {
                    throw new FinancialInvariantViolation('O valor em dívida na prestação atual não pode exceder o valor previsto dessa prestação.');
                }

                $newTotal = bcadd($newTotal, (string) $item['current_amount'], 4);
            }

            if (bccomp(bcadd($alreadyIdentified, $newTotal, 4), (string) $distribution->amount, 4) > 0) {
                throw new FinancialInvariantViolation('As compras identificadas ultrapassam o valor em dívida nesta fatura.');
            }

            $created = [];
            foreach ($items as $item) {
                $firstMonth = $invoice->period_end->copy()->startOfMonth()->subMonthsNoOverflow(((int) $item['current_installment_number']) - 1);
                $created[] = CardOpeningBalanceReconstruction::query()->create([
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

            return $created;
        });
    }
}
