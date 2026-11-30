<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Card;
use App\Models\CardInvoice;
use App\Models\User;
use Carbon\CarbonImmutable;
use Database\Seeders\QaCardDataSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

final class QaCardDataSeederTest extends TestCase
{
    use RefreshDatabase;

    #[Test]
    public function qa_card_seeder_is_repeatable_and_creates_one_active_card_with_current_open_invoice(): void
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
            ->where('name', 'QA — Cartão Crédito')
            ->firstOrFail();

        self::assertSame('ACTIVE', $card->status);
        self::assertSame(30, $card->closing_day);
        self::assertSame(10, $card->due_day);
        self::assertSame('2000.0000', $card->credit_limit);
        self::assertSame(1, Card::query()->where('user_id', $user->id)->count());

        $invoices = CardInvoice::query()->where('card_id', $card->id)->get();
        self::assertCount(1, $invoices);
        self::assertSame('OPEN', $invoices->first()->cycle_state);
        $today = CarbonImmutable::today()->toDateString();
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
