<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Models\Card;
use App\Models\CardInvoice;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Creates a repeatable card and current open invoice for local purchase QA.
 *
 * Development/testing only. It never deletes invoice or purchase history.
 */
final class QaCardDataSeeder extends Seeder
{
    private const CARD_NAME = 'QA — Cartão Crédito';

    public function run(): void
    {
        DB::transaction(function (): void {
            $this->seedFixture();
        });
    }

    private function seedFixture(): void
    {
        $user = User::firstOrCreate(
            ['email' => 'test@example.com'],
            ['name' => 'Orbe QA', 'password' => 'password'],
        );

        $card = Card::query()->updateOrCreate(
            ['user_id' => $user->id, 'name' => self::CARD_NAME],
            [
                'credit_limit' => '2000.0000',
                'closing_day' => 30,
                'due_day' => 10,
                'status' => 'ACTIVE',
            ],
        );

        $today = CarbonImmutable::today();
        $closingDay = (int) $card->closing_day;
        $dueDay = (int) $card->due_day;

        $cycleMonth = $today->startOfMonth();
        if ($today->day > $closingDay) {
            $cycleMonth = $cycleMonth->addMonthNoOverflow();
        }

        $periodEnd = $this->dateForDay($cycleMonth, $closingDay);
        $periodStart = $this->dateForDay($cycleMonth->subMonthNoOverflow(), $closingDay)->addDay();

        $dueMonth = $dueDay > $closingDay
            ? $cycleMonth
            : $cycleMonth->addMonthNoOverflow();
        $dueDate = $this->dateForDay($dueMonth, $dueDay);

        if ($dueDate->lessThanOrEqualTo($periodEnd)) {
            $dueDate = $this->dateForDay($dueMonth->addMonthNoOverflow(), $dueDay);
        }

        $openInvoice = CardInvoice::query()
            ->where('card_id', $card->id)
            ->where('cycle_state', 'OPEN')
            ->first();

        if ($openInvoice !== null
            && ($openInvoice->period_start->toDateString() !== $periodStart->toDateString()
                || $openInvoice->period_end->toDateString() !== $periodEnd->toDateString())) {
            if ($openInvoice->purchaseAllocations()->exists()) {
                throw new RuntimeException(
                    'A fatura QA aberta tem compras associadas e não pode ser deslocada. '
                    .'Revê os dados QA antes de executar novamente o seeder.',
                );
            }

            // Release the unique open-card constraint before preparing the current cycle.
            $openInvoice->update(['cycle_state' => 'PLANNED']);
        }

        $invoice = CardInvoice::query()->firstOrNew([
            'card_id' => $card->id,
            'period_start' => $periodStart->toDateString(),
            'period_end' => $periodEnd->toDateString(),
        ]);

        $invoice->fill([
            'user_id' => $user->id,
            'due_date' => $dueDate->toDateString(),
            'cycle_state' => 'OPEN',
        ]);
        $invoice->save();
    }

    private function dateForDay(CarbonImmutable $month, int $day): CarbonImmutable
    {
        $clampedDay = min($day, $month->daysInMonth);

        return $month->startOfMonth()->setDate(
            $month->year,
            $month->month,
            $clampedDay,
        );
    }
}
