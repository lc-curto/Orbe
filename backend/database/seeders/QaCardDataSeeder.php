<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Models\Card;
use App\Models\CardInvoice;
use App\Models\Category;
use App\Models\FinancialEntry;
use App\Models\Operation;
use App\Models\PurchaseAllocation;
use App\Models\User;
use App\Services\PurchaseService;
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
    private const CARD_NAME = 'Cartão de crédito';
    private const LEGACY_CARD_NAME = 'QA — Cartão Crédito';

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

        $legacyCard = Card::query()
            ->where('user_id', $user->id)
            ->where('name', self::LEGACY_CARD_NAME)
            ->first();

        if ($legacyCard !== null && !Card::query()
            ->where('user_id', $user->id)
            ->where('name', self::CARD_NAME)
            ->exists()) {
            $legacyCard->update(['name' => self::CARD_NAME]);
        }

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

        // One page plus one allocation (25 + 1) is enough to verify invoice
        // pagination. Prefer multi-installment purchases over dozens of one-offs.
        $category = Category::query()->updateOrCreate(
            ['user_id' => $user->id, 'name' => 'QA — Compras parceladas', 'nature' => 'EXPENSE'],
            ['status' => 'ACTIVE'],
        );

        $legacyPaginationFixtures = Operation::query()
            ->where('user_id', $user->id)
            ->where('idempotency_key', 'like', 'qa:pagination:card-purchase:%')
            ->count();

        if ($legacyPaginationFixtures > 0) {
            throw new RuntimeException(
                'A base QA contém o seed antigo de 60 compras únicas. '
                .'Executa migrate:fresh --seed apenas numa base local de QA para aplicar o novo conjunto reduzido.',
            );
        }

        $monthKey = $today->format('Y-m');
        $currentFixturePrefix = 'qa:pagination:card-installment:'.$monthKey.':';
        $fixturesFromOtherMonths = Operation::query()
            ->where('user_id', $user->id)
            ->where('idempotency_key', 'like', 'qa:pagination:card-installment:%')
            ->where('idempotency_key', 'not like', $currentFixturePrefix.'%')
            ->exists();

        if ($fixturesFromOtherMonths) {
            throw new RuntimeException(
                'A base QA contém fixtures de paginação de outro mês. '
                .'Executa migrate:fresh --seed apenas numa base local de QA para evitar acumular movimentos.',
            );
        }

        for ($index = 1; $index <= 25; $index++) {
            $key = 'qa:pagination:card-installment:'.$monthKey.':'.str_pad((string) $index, 2, '0', STR_PAD_LEFT);
            $installments = $index % 5 === 0 ? 3 : 2;
            $installmentValue = 8 + ($index % 5);
            $amount = number_format($installments * $installmentValue, 2, '.', '');

            $existing = Operation::query()
                ->where('user_id', $user->id)
                ->where('idempotency_key', $key)
                ->first();

            if ($existing === null) {
                $existing = app(PurchaseService::class)->createForCard(
                    userId: $user->id,
                    cardId: $card->id,
                    amount: $amount,
                    purchasedAt: $today->toDateString(),
                    installmentsCount: $installments,
                    categoryId: $category->id,
                    idempotencyKey: $key,
                    description: 'QA — Compra parcelada '.$installments.'x #'.str_pad((string) $index, 2, '0', STR_PAD_LEFT),
                );
            }

            // Keep the pagination fixtures in the selected/current invoice month.
            $existing->update(['transaction_at' => CarbonImmutable::now()]);
        }

        // Add one genuine three-month purchase so QA can verify monthly
        // allocation amounts and the 1/3, 2/3, 3/3 installment labels.
        // Keep one fixture per month and skip it on repeated seeder runs.
        $installmentKey = 'qa:installment:card-purchase:three-months:'.$today->format('Y-m');
        $installmentPurchaseExists = Operation::query()
            ->where('user_id', $user->id)
            ->where('idempotency_key', $installmentKey)
            ->exists();

        if (!$installmentPurchaseExists) {
            $installmentPurchase = app(PurchaseService::class)->createForCard(
                userId: $user->id,
                cardId: $card->id,
                amount: '90.00',
                purchasedAt: $today->toDateString(),
                installmentsCount: 3,
                categoryId: $category->id,
                idempotencyKey: $installmentKey,
                description: 'QA — Compra parcelada cartão (€90 / 3 prestações)',
            );
        } else {
            $installmentPurchase = Operation::query()
                ->where('user_id', $user->id)
                ->where('idempotency_key', $installmentKey)
                ->firstOrFail();
        }

        // Keep this explicit QA installment among the four latest dashboard
        // movements, even after the 60 pagination fixtures are refreshed.
        $installmentPurchase->update(['transaction_at' => CarbonImmutable::now()]);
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
