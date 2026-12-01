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

        // 60 small, single-installment purchases create more than two pages
        // (25 rows/page) in invoice detail without distorting the QA balance.
        $category = Category::query()->updateOrCreate(
            ['user_id' => $user->id, 'name' => 'QA — Compras pequenas', 'nature' => 'EXPENSE'],
            ['status' => 'ACTIVE'],
        );

        for ($index = 1; $index <= 60; $index++) {
            $key = 'qa:pagination:card-purchase:'.$index;
            $purchaseDate = CarbonImmutable::now()->subMinutes($index)->startOfMinute();
            $operation = Operation::query()->firstOrNew([
                'user_id' => $user->id,
                'idempotency_key' => $key,
            ]);
            $operation->fill([
                'category_id' => $category->id,
                'account_id' => null,
                'operation_type' => 'PURCHASE',
                'state' => 'REALIZED',
                'amount' => '1.5000',
                'description' => 'QA — Compra pequena cartão #'.str_pad((string) $index, 2, '0', STR_PAD_LEFT),
                'effective_at' => $purchaseDate,
                'planned_at' => null,
                'transaction_at' => $purchaseDate,
                'installments_count' => 1,
            ]);
            $operation->save();

            PurchaseAllocation::query()->updateOrCreate(
                ['purchase_operation_id' => $operation->id, 'invoice_id' => $invoice->id],
                ['amount' => '1.5000'],
            );

            FinancialEntry::query()->updateOrCreate(
                ['operation_id' => $operation->id, 'invoice_id' => $invoice->id],
                [
                    'user_id' => $user->id,
                    'account_id' => null,
                    'amount' => '1.5000',
                    'effect' => 'DECREASE',
                    'state' => 'REALIZED',
                    'effective_at' => $purchaseDate,
                ],
            );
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
