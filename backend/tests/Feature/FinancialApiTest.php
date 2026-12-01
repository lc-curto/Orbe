<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Card;
use App\Models\CardInvoice;
use App\Models\Category;
use App\Models\FinancialEntry;
use App\Models\Operation;
use App\Models\PurchaseAllocation;
use App\Models\User;
use App\Services\CardInvoiceSummaryService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

final class FinancialApiTest extends TestCase
{
    use RefreshDatabase;

    #[Test]
    public function authenticated_user_can_create_a_parcelled_card_purchase_and_server_allocates_exact_amounts(): void
    {
        $user = User::factory()->create();
        $card = $this->card($user->id, 'Cartão API');

        Sanctum::actingAs($user);
        $response = $this->postJson('/api/purchases', [
            'card_id' => $card->id,
            'amount' => '100.00',
            'purchased_at' => '2027-02-20',
            'installments_count' => 3,
            'category_id' => $this->category($user->id)->id,
            'notes' => 'Compra de teste',
            'idempotency_key' => 'api-purchase-001',
        ]);

        $response->assertCreated()->assertJsonStructure(['data' => ['id', 'amount', 'transaction_at', 'purchased_at', 'installments_count', 'entries']]);
        $this->assertDatabaseCount('operations', 1);
        $this->assertDatabaseCount('purchase_allocations', 3);
        $this->assertDatabaseCount('financial_entries', 3);
        $this->assertDatabaseHas('operations', ['id' => $response->json('data.id'), 'notes' => 'Compra de teste', 'installments_count' => 3]);

        $allocations = DB::table('purchase_allocations')
            ->where('purchase_operation_id', $response->json('data.id'))
            ->orderBy('id')
            ->get();
        self::assertSame(['33.3400', '33.3300', '33.3300'], $allocations->pluck('amount')->all());

        $firstInvoice = CardInvoice::query()->findOrFail($allocations[0]->invoice_id);
        self::assertSame('2027-01-21', $firstInvoice->period_start->toDateString());
        self::assertSame('2027-02-20', $firstInvoice->period_end->toDateString());
        self::assertSame('2027-03-05', $firstInvoice->due_date->toDateString());
    }

    #[Test]
    public function card_purchase_has_no_fixed_installment_count_cap_when_each_installment_is_positive(): void
    {
        $user = User::factory()->create();
        $card = $this->card($user->id, 'Cartão sem limite fixo');

        Sanctum::actingAs($user);
        $response = $this->postJson('/api/purchases', [
            'card_id' => $card->id,
            'amount' => '1000.00',
            'purchased_at' => '2027-02-20',
            'installments_count' => 601,
            'category_id' => $this->category($user->id)->id,
        ]);

        $response->assertCreated()->assertJsonPath('data.installments_count', 601);
        $this->assertDatabaseCount('purchase_allocations', 601);
        $this->assertDatabaseCount('financial_entries', 601);

        $amounts = DB::table('purchase_allocations')
            ->where('purchase_operation_id', $response->json('data.id'))
            ->pluck('amount');
        self::assertSame('1000.0000', bcadd((string) $amounts->reduce(fn (string $sum, string $amount): string => bcadd($sum, $amount, 4), '0.0000'), '0.0000', 4));

        $this->getJson('/api/installments?purchase_operation_id='.$response->json('data.id').'&page=2&per_page=5')
            ->assertOk()
            ->assertJsonCount(5, 'data.items')
            ->assertJsonPath('data.meta.total_items', 601)
            ->assertJsonPath('data.meta.total_amount', '1000.0000');
    }

    #[Test]
    public function purchase_on_day_after_close_is_allocated_to_next_invoice_cycle(): void
    {
        $user = User::factory()->create();
        $card = $this->card($user->id, 'Cartão fecho');

        Sanctum::actingAs($user);
        $response = $this->postJson('/api/purchases', [
            'card_id' => $card->id,
            'amount' => '50.00',
            'purchased_at' => '2027-02-21',
            'installments_count' => 1,
            'category_id' => $this->category($user->id)->id,
        ]);

        $response->assertCreated();
        $entry = FinancialEntry::query()->where('operation_id', $response->json('data.id'))->firstOrFail();
        $invoice = CardInvoice::query()->findOrFail($entry->invoice_id);
        self::assertSame('2027-02-21', $invoice->period_start->toDateString());
        self::assertSame('2027-03-20', $invoice->period_end->toDateString());
        self::assertSame('2027-04-05', $invoice->due_date->toDateString());
    }

    #[Test]
    public function multi_installment_purchase_uses_one_open_current_invoice_and_planned_following_invoices(): void
    {
        CarbonImmutable::setTestNow('2027-02-10 12:00:00');

        try {
            $user = User::factory()->create();
            $card = $this->card($user->id, 'Cartão ciclo atual');

            Sanctum::actingAs($user);
            $response = $this->postJson('/api/purchases', [
                'card_id' => $card->id,
                'amount' => '120.00',
                'purchased_at' => '2027-02-20',
                'installments_count' => 3,
                'category_id' => $this->category($user->id)->id,
            ])->assertCreated();

            $invoices = CardInvoice::query()
                ->where('card_id', $card->id)
                ->orderBy('period_end')
                ->get();
            self::assertCount(3, $invoices);
            self::assertSame(['OPEN', 'PLANNED', 'PLANNED'], $invoices->pluck('cycle_state')->all());
            self::assertSame(3, PurchaseAllocation::query()->where('purchase_operation_id', $response->json('data.id'))->count());
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function invoice_due_date_is_next_occurrence_after_clamped_month_end_close(): void
    {
        CarbonImmutable::setTestNow('2027-01-15 12:00:00');

        try {
            $user = User::factory()->create();
            $card = Card::query()->create([
                'user_id' => $user->id,
                'name' => 'Cartão fim do mês',
                'credit_limit' => '10000.0000',
                'closing_day' => 31,
                'due_day' => 20,
                'status' => 'ACTIVE',
            ]);

            Sanctum::actingAs($user);
            $response = $this->postJson('/api/purchases', [
                'card_id' => $card->id,
                'amount' => '10.00',
                'purchased_at' => '2027-01-31',
                'installments_count' => 1,
                'category_id' => $this->category($user->id)->id,
            ])->assertCreated();

            $entry = FinancialEntry::query()->where('operation_id', $response->json('data.id'))->firstOrFail();
            $invoice = CardInvoice::query()->findOrFail($entry->invoice_id);
            self::assertSame('2027-01-01', $invoice->period_start->toDateString());
            self::assertSame('2027-01-31', $invoice->period_end->toDateString());
            self::assertSame('2027-02-20', $invoice->due_date->toDateString());
            self::assertSame('OPEN', $invoice->cycle_state);
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function due_day_after_closing_day_is_in_the_same_month(): void
    {
        CarbonImmutable::setTestNow('2027-01-01 12:00:00');

        try {
            $user = User::factory()->create();
            $card = Card::query()->create([
                'user_id' => $user->id,
                'name' => 'Cartão vencimento no mês',
                'credit_limit' => '10000.0000',
                'closing_day' => 10,
                'due_day' => 20,
                'status' => 'ACTIVE',
            ]);

            Sanctum::actingAs($user);
            $response = $this->postJson('/api/purchases', [
                'card_id' => $card->id,
                'amount' => '10.00',
                'purchased_at' => '2027-01-10',
                'installments_count' => 1,
                'category_id' => $this->category($user->id)->id,
            ])->assertCreated();

            $entry = FinancialEntry::query()->where('operation_id', $response->json('data.id'))->firstOrFail();
            $invoice = CardInvoice::query()->findOrFail($entry->invoice_id);
            self::assertSame('2027-01-10', $invoice->period_end->toDateString());
            self::assertSame('2027-01-20', $invoice->due_date->toDateString());
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function due_day_clamped_to_close_date_moves_to_the_next_month(): void
    {
        CarbonImmutable::setTestNow('2027-01-01 12:00:00');

        try {
            $user = User::factory()->create();
            $card = Card::query()->create([
                'user_id' => $user->id,
                'name' => 'Cartão dia 31',
                'credit_limit' => '10000.0000',
                'closing_day' => 30,
                'due_day' => 31,
                'status' => 'ACTIVE',
            ]);

            Sanctum::actingAs($user);
            $response = $this->postJson('/api/purchases', [
                'card_id' => $card->id,
                'amount' => '10.00',
                'purchased_at' => '2027-02-20',
                'installments_count' => 1,
                'category_id' => $this->category($user->id)->id,
            ])->assertCreated();

            $entry = FinancialEntry::query()->where('operation_id', $response->json('data.id'))->firstOrFail();
            $invoice = CardInvoice::query()->findOrFail($entry->invoice_id);
            self::assertSame('2027-02-28', $invoice->period_end->toDateString());
            self::assertSame('2027-03-31', $invoice->due_date->toDateString());
            self::assertGreaterThan($invoice->period_end->timestamp, $invoice->due_date->timestamp);
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function api_rejects_purchase_on_another_users_card(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $foreignCard = $this->card($other->id, 'Cartão privado');

        Sanctum::actingAs($user);
        $response = $this->postJson('/api/purchases', [
            'card_id' => $foreignCard->id,
            'amount' => '100.00',
            'purchased_at' => '2027-05-10',
            'installments_count' => 1,
            'category_id' => $this->category($user->id)->id,
        ]);

        $response->assertStatus(422)->assertJsonValidationErrors('financial');
        $this->assertDatabaseCount('operations', 0);
    }

    #[Test]
    public function repeating_purchase_with_same_idempotency_key_returns_original_and_rejects_changed_payload(): void
    {
        $user = User::factory()->create();
        $card = $this->card($user->id, 'Cartão idempotência');
        $payload = [
            'card_id' => $card->id,
            'amount' => '100.00',
            'purchased_at' => '2027-06-10',
            'installments_count' => 2,
            'category_id' => $this->category($user->id)->id,
            'idempotency_key' => 'api-purchase-002',
        ];

        Sanctum::actingAs($user);
        $first = $this->postJson('/api/purchases', $payload)->assertCreated();
        Sanctum::actingAs($user);
        $second = $this->postJson('/api/purchases', $payload)->assertCreated();

        self::assertSame($first->json('data.id'), $second->json('data.id'));
        $this->assertDatabaseCount('operations', 1);
        $this->assertDatabaseCount('purchase_allocations', 2);

        Sanctum::actingAs($user);
        $changed = $this->postJson('/api/purchases', array_merge($payload, ['amount' => '101.00']));
        $changed->assertStatus(422)->assertJsonValidationErrors('financial');
        $this->assertDatabaseCount('operations', 1);
    }

    #[Test]
    public function purchase_requires_configured_card_cycle_days(): void
    {
        $user = User::factory()->create();
        $card = Card::query()->create([
            'user_id' => $user->id,
            'name' => 'Cartão sem ciclo',
            'credit_limit' => '10000.0000',
            'status' => 'ACTIVE',
        ]);

        Sanctum::actingAs($user);
        $response = $this->postJson('/api/purchases', [
            'card_id' => $card->id,
            'amount' => '10.00',
            'purchased_at' => '2027-06-10',
            'installments_count' => 1,
            'category_id' => $this->category($user->id)->id,
        ]);

        $response->assertStatus(422)->assertJsonValidationErrors('financial');
        $this->assertDatabaseCount('operations', 0);
    }

    #[Test]
    public function card_purchase_is_counted_as_expense_and_available_in_server_pagination(): void
    {
        $user = User::factory()->create();
        $card = $this->card($user->id, 'Cartão resumo');

        Sanctum::actingAs($user);
        $purchase = $this->postJson('/api/purchases', [
            'card_id' => $card->id,
            'amount' => '42.50',
            'purchased_at' => '2027-02-10',
            'installments_count' => 1,
            'category_id' => $this->category($user->id)->id,
        ])->assertCreated();

        Sanctum::actingAs($user);
        $this->getJson('/api/operations/summary?month=2027-02')
            ->assertOk()
            ->assertJsonPath('data.expenses', '42.5000');

        Sanctum::actingAs($user);
        $this->getJson('/api/dashboard?month=2027-02')
            ->assertOk()
            ->assertJsonPath('data.expenses', '42.5000');

        Sanctum::actingAs($user);
        $this->getJson('/api/operations/page?month=2027-02&type=PURCHASE&per_page=1&page=1')
            ->assertOk()
            ->assertJsonPath('data.items.0.id', $purchase->json('data.id'))
            ->assertJsonPath('data.meta.total', 1);
    }

    #[Test]
    public function monthly_movements_include_installments_allocated_to_future_invoice_months(): void
    {
        $user = User::factory()->create();
        $card = $this->card($user->id, 'Cartão prestações por mês');

        Sanctum::actingAs($user);
        $purchase = $this->postJson('/api/purchases', [
            'card_id' => $card->id,
            'amount' => '100.00',
            'purchased_at' => '2027-02-19',
            'installments_count' => 3,
            'category_id' => $this->category($user->id)->id,
        ])->assertCreated();

        Sanctum::actingAs($user);
        $this->getJson('/api/operations/page?month=2027-03&type=PURCHASE&per_page=25&page=1')
            ->assertOk()
            ->assertJsonPath('data.meta.total', 1)
            ->assertJsonPath('data.items.0.id', $purchase->json('data.id'))
            ->assertJsonPath('data.items.0.entries.1.amount', '33.3300')
            ->assertJsonPath('data.items.0.entries.1.invoice.period_end', '2027-03-20T00:00:00.000000Z');

        Sanctum::actingAs($user);
        $this->getJson('/api/operations/page?month=2027-04&type=PURCHASE&per_page=25&page=1')
            ->assertOk()
            ->assertJsonPath('data.meta.total', 1)
            ->assertJsonPath('data.items.0.entries.2.amount', '33.3300')
            ->assertJsonPath('data.items.0.entries.2.invoice.period_end', '2027-04-20T00:00:00.000000Z');

        Sanctum::actingAs($user);
        $this->getJson('/api/operations/page?month=2027-01&type=PURCHASE&per_page=25&page=1')
            ->assertOk()
            ->assertJsonPath('data.meta.total', 0);
    }

    #[Test]
    public function purchase_refund_is_an_invoice_credit_and_not_income(): void
    {
        $user = User::factory()->create();
        $card = $this->card($user->id, 'Cartão crédito');
        $category = $this->category($user->id);

        Sanctum::actingAs($user);
        $purchase = $this->postJson('/api/purchases', [
            'card_id' => $card->id,
            'amount' => '100.00',
            'purchased_at' => '2027-02-10',
            'installments_count' => 3,
            'category_id' => $category->id,
        ])->assertCreated();

        $allocation = PurchaseAllocation::query()
            ->where('purchase_operation_id', $purchase->json('data.id'))
            ->orderBy('id')
            ->firstOrFail();

        $refund = Operation::query()->create([
            'user_id' => $user->id,
            'category_id' => $category->id,
            'operation_type' => 'PURCHASE_REFUND',
            'state' => 'REALIZED',
            'amount' => '10.0000',
            'description' => 'Reembolso associado',
            'source_operation_id' => $purchase->json('data.id'),
            'transaction_at' => '2027-02-15',
            'effective_at' => '2027-02-15',
        ]);

        FinancialEntry::query()->create([
            'user_id' => $user->id,
            'operation_id' => $refund->id,
            'invoice_id' => $allocation->invoice_id,
            'amount' => '10.0000',
            'effect' => 'INCREASE',
            'state' => 'REALIZED',
            'effective_at' => '2027-02-15',
        ]);

        $summary = app(CardInvoiceSummaryService::class)->forInvoice((int) $allocation->invoice_id);
        self::assertSame('23.3400', $summary['obligation_amount']);
        self::assertSame('23.3400', $summary['open_amount']);

        Sanctum::actingAs($user);
        $this->getJson('/api/operations/summary?month=2027-02')
            ->assertOk()
            ->assertJsonPath('data.income', '0.0000')
            ->assertJsonPath('data.expenses', '23.3400');
    }

    #[Test]
    public function installment_endpoint_paginates_with_totals_over_all_filtered_rows(): void
    {
        $user = User::factory()->create();
        $card = $this->card($user->id, 'Cartão paginação');

        Sanctum::actingAs($user);
        $purchase = $this->postJson('/api/purchases', [
            'card_id' => $card->id,
            'amount' => '100.00',
            'purchased_at' => '2027-02-20',
            'installments_count' => 3,
            'category_id' => $this->category($user->id)->id,
        ])->assertCreated();

        Sanctum::actingAs($user);
        $firstPage = $this->getJson('/api/installments?card_id='.$card->id.'&per_page=2&page=1')
            ->assertOk()
            ->assertJsonPath('data.meta.total', 3)
            ->assertJsonPath('data.meta.total_items', 3)
            ->assertJsonPath('data.meta.total_amount', '100.0000');
        self::assertCount(2, $firstPage->json('data.items'));

        $invoiceId = $firstPage->json('data.items.0.invoice_id');
        $invoiceAmount = $firstPage->json('data.items.0.amount');
        Sanctum::actingAs($user);
        $this->getJson('/api/installments?card_id='.$card->id.'&invoice_id='.$invoiceId.'&per_page=1&page=1')
            ->assertOk()
            ->assertJsonPath('data.meta.total', 1)
            ->assertJsonPath('data.meta.total_items', 1)
            ->assertJsonPath('data.meta.total_amount', $invoiceAmount);

        Sanctum::actingAs($user);
        $this->getJson('/api/installments?card_id='.$card->id.'&per_page=2&page=2')
            ->assertOk()
            ->assertJsonPath('data.meta.total_amount', '100.0000');
        $this->assertDatabaseCount('purchase_allocations', 3);
        $this->assertDatabaseCount('operations', 1);
        self::assertSame(3, $purchase->json('data.installments_count'));
    }

    #[Test]
    public function purchase_rejects_amount_with_fractional_cents_and_zero_value_installments(): void
    {
        $user = User::factory()->create();
        $card = $this->card($user->id, 'Cartão precisão');
        $categoryId = $this->category($user->id)->id;

        Sanctum::actingAs($user);
        $this->postJson('/api/purchases', [
            'card_id' => $card->id,
            'amount' => '10.001',
            'purchased_at' => '2027-02-10',
            'installments_count' => 1,
            'category_id' => $categoryId,
        ])->assertStatus(422)->assertJsonValidationErrors('amount');

        Sanctum::actingAs($user);
        $this->postJson('/api/purchases', [
            'card_id' => $card->id,
            'amount' => '0.01',
            'purchased_at' => '2027-02-10',
            'installments_count' => 2,
            'category_id' => $categoryId,
        ])->assertStatus(422)->assertJsonValidationErrors('financial');

        $this->assertDatabaseCount('operations', 0);
    }

    private function category(int $userId): Category
    {
        return Category::query()->create([
            'user_id' => $userId,
            'name' => 'Categoria compra',
            'nature' => 'EXPENSE',
            'status' => 'ACTIVE',
        ]);
    }

    private function card(int $userId, string $name): Card
    {
        return Card::query()->create([
            'user_id' => $userId,
            'name' => $name,
            'credit_limit' => '10000.0000',
            'closing_day' => 20,
            'due_day' => 5,
            'status' => 'ACTIVE',
        ]);
    }
}
