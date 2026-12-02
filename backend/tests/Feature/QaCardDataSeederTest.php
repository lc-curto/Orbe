<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Card;
use App\Models\CardInvoice;
use App\Models\Operation;
use App\Models\PurchaseAllocation;
use App\Models\User;
use Carbon\Carbon;
use Carbon\CarbonImmutable;
use Database\Seeders\QaCardDataSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

final class QaCardDataSeederTest extends TestCase
{
    use RefreshDatabase;

    #[Test]
    public function qa_seeders_never_mark_a_future_effective_date_as_realized(): void
    {
        Carbon::setTestNow('2026-12-01 12:00:00');
        CarbonImmutable::setTestNow('2026-12-01 12:00:00');

        try {
            Artisan::call('db:seed', [
                '--class' => \Database\Seeders\QaFinancialDataSeeder::class,
                '--no-interaction' => true,
            ]);
            Artisan::call('db:seed', [
                '--class' => QaCardDataSeeder::class,
                '--no-interaction' => true,
            ]);

            $user = User::query()->where('email', 'test@example.com')->firstOrFail();
            self::assertFalse(
                Operation::query()
                    ->where('user_id', $user->id)
                    ->where('state', 'REALIZED')
                    ->whereDate('effective_at', '>', '2026-12-01')
                    ->exists(),
                'Nenhuma operação REALIZED pode ter data efetiva futura.',
            );
            self::assertSame(
                0,
                Operation::query()
                    ->where('user_id', $user->id)
                    ->where(function ($query): void {
                        $query->where('idempotency_key', 'like', 'qa:pagination:2026-%')
                            ->orWhere('idempotency_key', 'like', 'qa:pagination:2027-01:%')
                            ->orWhere('idempotency_key', 'like', 'qa:monthly:%');
                    })
                    ->count(),
                'O seed financeiro não deve criar movimentos artificiais de stress.',
            );
        } finally {
            Carbon::setTestNow();
            CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function qa_card_seeder_is_repeatable_and_creates_open_invoice_and_three_month_installment_fixture(): void
    {
        Artisan::call('db:seed', [
            '--class' => QaCardDataSeeder::class,
            '--no-interaction' => true,
        ]);
        Artisan::call('db:seed', [
            '--class' => QaCardDataSeeder::class,
            '--no-interaction' => true,
        ]);

        $user = User::query()->where('email', 'test@example.com')->firstOrFail();
        $card = Card::query()
            ->where('user_id', $user->id)
            ->where('name', 'Cartão de crédito')
            ->firstOrFail();

        self::assertSame('ACTIVE', $card->status);
        self::assertSame(30, $card->closing_day);
        self::assertSame(10, $card->due_day);
        self::assertSame('2000.0000', $card->credit_limit);
        self::assertSame(1, Card::query()->where('user_id', $user->id)->count());

        $today = CarbonImmutable::today()->toDateString();
        $monthKey = CarbonImmutable::today()->format('Y-m');
        $invoices = CardInvoice::query()->where('card_id', $card->id)->orderBy('period_start')->get();
        self::assertCount(3, $invoices);
        self::assertSame('OPEN', $invoices->first()->cycle_state);
        self::assertSame(['OPEN', 'PLANNED', 'PLANNED'], $invoices->pluck('cycle_state')->all());

        $openInvoice = $invoices->firstOrFail();
        self::assertSame(26, PurchaseAllocation::query()->where('invoice_id', $openInvoice->id)->count());

        $paginationPurchases = Operation::query()
            ->where('user_id', $user->id)
            ->where('idempotency_key', 'like', 'qa:pagination:card-installment:'.$monthKey.':%')
            ->get();
        self::assertCount(25, $paginationPurchases);
        self::assertTrue($paginationPurchases->every(fn (Operation $item): bool => (int) $item->installments_count >= 2));

        $installmentKey = 'qa:installment:card-purchase:three-months:'.CarbonImmutable::today()->format('Y-m');
        $purchase = Operation::query()
            ->where('user_id', $user->id)
            ->where('idempotency_key', $installmentKey)
            ->firstOrFail();
        self::assertSame('90.0000', $purchase->amount);
        self::assertSame(3, $purchase->installments_count);
        self::assertSame(3, PurchaseAllocation::query()->where('purchase_operation_id', $purchase->id)->count());
        self::assertSame(
            ['30.0000', '30.0000', '30.0000'],
            PurchaseAllocation::query()
                ->where('purchase_operation_id', $purchase->id)
                ->join('card_invoices', 'card_invoices.id', '=', 'purchase_allocations.invoice_id')
                ->orderBy('card_invoices.period_start')
                ->pluck('purchase_allocations.amount')
                ->all(),
        );

        Sanctum::actingAs($user);

        // Exactly 26 purchase movements: one full page plus one.
        $this->getJson('/api/operations/page?month='.$monthKey.'&per_page=25&page=1')
            ->assertOk()
            ->assertJsonCount(25, 'data.items')
            ->assertJsonPath('data.meta.last_page', 2);
        $this->getJson('/api/operations/page?month='.$monthKey.'&per_page=25&page=2')
            ->assertOk()
            ->assertJsonCount(1, 'data.items');

        // Invoice allocation pagination also contains one page plus one.
        $this->getJson('/api/installments?invoice_id='.$openInvoice->id.'&per_page=25&page=1')
            ->assertOk()
            ->assertJsonCount(25, 'data.items')
            ->assertJsonPath('data.meta.last_page', 2)
            ->assertJsonPath('data.meta.total_items', 26);
        $this->getJson('/api/installments?invoice_id='.$openInvoice->id.'&per_page=25&page=2')
            ->assertOk()
            ->assertJsonCount(1, 'data.items');

        $this->getJson('/api/dashboard?month='.$monthKey)
            ->assertOk()
            ->assertJsonPath('data.recent_operations.0.description', 'QA — Compra parcelada cartão (€90 / 3 prestações)');
        self::assertGreaterThanOrEqual(
            $invoices->first()->period_start->toDateString(),
            $today,
        );
        self::assertGreaterThanOrEqual(
            $today,
            $invoices->first()->period_end->toDateString(),
        );
        self::assertGreaterThan(
            $invoices->first()->period_end->toDateString(),
            $invoices->first()->due_date->toDateString(),
        );
    }
}
