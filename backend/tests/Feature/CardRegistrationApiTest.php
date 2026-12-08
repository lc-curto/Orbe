<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Card;
use App\Models\CardOpeningBalance;
use App\Models\User;
use App\Services\CardInvoiceSummaryService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

final class CardRegistrationApiTest extends TestCase
{
    use RefreshDatabase;

    #[Test]
    public function user_can_register_a_card_with_opening_balance_distributed_across_monthly_invoices(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $response = $this->postJson('/api/cards', [
            'name' => 'Cartão principal',
            'credit_limit' => '3000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '500.00',
            'distributions' => [
                ['invoice_month' => '2026-10-01', 'amount' => '300.00'],
                ['invoice_month' => '2026-11-01', 'amount' => '200.00'],
            ],
        ])->assertCreated();

        $cardId = (int) $response->json('data.id');
        self::assertSame('Cartão principal', Card::query()->findOrFail($cardId)->name);
        self::assertDatabaseCount('card_invoices', 2);
        self::assertDatabaseHas('card_opening_balances', [
            'card_id' => $cardId,
            'declared_amount' => '500.0000',
        ]);
        self::assertSame(2, CardOpeningBalance::query()->where('card_id', $cardId)->firstOrFail()->distributions()->count());
        $this->assertDatabaseHas('financial_entries', [
            'invoice_id' => $response->json('data.invoices.0.id'),
            'effect' => 'DECREASE',
            'state' => 'REALIZED',
        ]);
        $summaries = app(CardInvoiceSummaryService::class)->forInvoices(
            $response->json('data.invoices.*.id'),
        );
        self::assertEqualsCanonicalizing(['300.0000', '200.0000'], array_column($summaries, 'obligation_amount'));
    }

    #[Test]
    public function card_registration_rejects_distribution_that_does_not_equal_declared_balance(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $this->postJson('/api/cards', [
            'name' => 'Cartão inválido',
            'credit_limit' => '3000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '500.00',
            'distributions' => [
                ['invoice_month' => '2026-10-01', 'amount' => '300.00'],
                ['invoice_month' => '2026-11-01', 'amount' => '199.99'],
            ],
        ])->assertUnprocessable()->assertJsonValidationErrors('financial');

        $this->assertDatabaseCount('cards', 0);
        $this->assertDatabaseCount('operations', 0);
    }

    #[Test]
    public function zero_opening_balance_does_not_create_an_opening_balance_operation(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $this->postJson('/api/cards', [
            'name' => 'Cartão sem dívida',
            'credit_limit' => '1000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '0.00',
            'distributions' => [],
        ])->assertCreated();

        $this->assertDatabaseCount('cards', 1);
        $this->assertDatabaseCount('card_opening_balances', 0);
        $this->assertDatabaseCount('operations', 0);
    }
}
