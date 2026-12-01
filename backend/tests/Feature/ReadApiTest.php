<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Card;
use App\Models\CardInvoice;
use App\Models\Category;
use App\Models\FinancialAccount;
use App\Models\FinancialEntry;
use App\Models\Operation;
use App\Models\PurchaseAllocation;
use App\Models\User;
use App\Services\PaymentAllocationService;
use App\Services\PurchaseService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

final class ReadApiTest extends TestCase
{
    use RefreshDatabase;

    #[Test]
    public function authenticated_user_can_read_only_its_cards_invoices_and_operations(): void
    {
        $owner = User::factory()->create();
        $other = User::factory()->create();

        $card = Card::query()->create([
            'user_id' => $owner->id,
            'name' => 'Cartão principal',
            'credit_limit' => '5000.0000',
            'status' => 'ACTIVE',
        ]);
        CardInvoice::query()->create([
            'user_id' => $owner->id,
            'card_id' => $card->id,
            'period_start' => '2027-01-01',
            'period_end' => '2027-01-31',
            'due_date' => '2027-02-10',
            'cycle_state' => 'OPEN',
        ]);
        Operation::query()->create([
            'user_id' => $owner->id,
            'operation_type' => 'PURCHASE',
            'state' => 'REALIZED',
            'amount' => '125.0000',
            'effective_at' => '2027-01-05 10:00:00',
        ]);

        Card::query()->create([
            'user_id' => $other->id,
            'name' => 'Cartão de outro utilizador',
            'credit_limit' => '9000.0000',
            'status' => 'ACTIVE',
        ]);

        Sanctum::actingAs($owner);

        $this->getJson('/api/cards')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $card->id);

        $this->getJson('/api/invoices')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.card_id', $card->id);

        $this->getJson('/api/operations')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.operation_type', 'PURCHASE');
    }

    #[Test]
    public function operations_page_is_filtered_and_paginated_for_the_authenticated_user(): void
    {
        $owner = User::factory()->create();
        $other = User::factory()->create();
        $created = [];

        for ($index = 0; $index < 31; $index++) {
            $created[] = Operation::query()->create([
                'user_id' => $owner->id,
                'operation_type' => 'EXPENSE',
                'state' => 'REALIZED',
                'amount' => '10.0000',
                'description' => 'Gasto '.$index,
                'effective_at' => '2026-11-15 12:00:00',
            ]);
        }

        Operation::query()->create([
            'user_id' => $other->id,
            'operation_type' => 'EXPENSE',
            'state' => 'REALIZED',
            'amount' => '99.0000',
            'effective_at' => '2026-11-15 12:00:00',
        ]);

        Sanctum::actingAs($owner);

        $this->getJson('/api/operations/page?date=2026-11-15&page=2&per_page=10')
            ->assertOk()
            ->assertJsonCount(10, 'data.items')
            ->assertJsonPath('data.meta.current_page', 2)
            ->assertJsonPath('data.meta.last_page', 4)
            ->assertJsonPath('data.meta.total', 31)
            ->assertJsonPath('data.items.0.id', $created[20]->id);
    }

    #[Test]
    public function operations_page_without_type_filter_returns_all_day_operation_types(): void
    {
        $user = User::factory()->create();
        $income = Operation::query()->create([
            'user_id' => $user->id,
            'operation_type' => 'INCOME',
            'state' => 'PENDING',
            'amount' => '75.0000',
            'description' => 'Rendimento previsto',
            'planned_at' => '2026-12-01 09:00:00',
        ]);
        $expense = Operation::query()->create([
            'user_id' => $user->id,
            'operation_type' => 'EXPENSE',
            'state' => 'PENDING',
            'amount' => '20.0000',
            'description' => 'Despesa prevista',
            'planned_at' => '2026-12-01 10:00:00',
        ]);
        $opening = Operation::query()->create([
            'user_id' => $user->id,
            'operation_type' => 'ACCOUNT_OPENING_BALANCE',
            'state' => 'REALIZED',
            'amount' => '500.0000',
            'description' => 'Saldo inicial',
            'effective_at' => '2026-12-01 08:00:00',
        ]);

        Sanctum::actingAs($user);

        $this->getJson('/api/operations/page?date=2026-12-01&page=1&per_page=20')
            ->assertOk()
            ->assertJsonPath('data.meta.total', 3)
            ->assertJsonFragment(['id' => $income->id])
            ->assertJsonFragment(['id' => $expense->id])
            ->assertJsonFragment(['id' => $opening->id]);

        $this->getJson('/api/operations/page?date=2026-12-01&type=ACCOUNT_OPENING_BALANCE&page=1&per_page=20')
            ->assertOk()
            ->assertJsonPath('data.meta.total', 1)
            ->assertJsonPath('data.items.0.id', $opening->id);
    }

    #[Test]
    public function operations_page_applies_state_type_account_and_category_filters_together(): void
    {
        $user = User::factory()->create();
        $category = Category::query()->create([
            'user_id' => $user->id,
            'name' => 'QA categoria filtrada',
            'nature' => 'EXPENSE',
            'status' => 'ACTIVE',
        ]);
        $account = FinancialAccount::query()->create([
            'user_id' => $user->id,
            'name' => 'QA conta filtrada',
            'account_type' => 'BANK',
            'status' => 'ACTIVE',
        ]);
        $matching = Operation::query()->create([
            'user_id' => $user->id,
            'operation_type' => 'EXPENSE',
            'state' => 'REALIZED',
            'amount' => '15.0000',
            'category_id' => $category->id,
            'account_id' => $account->id,
            'effective_at' => '2026-12-01 10:00:00',
        ]);
        Operation::query()->create([
            'user_id' => $user->id,
            'operation_type' => 'EXPENSE',
            'state' => 'PENDING',
            'amount' => '20.0000',
            'category_id' => $category->id,
            'account_id' => $account->id,
            'planned_at' => '2026-12-01 11:00:00',
        ]);

        Sanctum::actingAs($user);

        $this->getJson('/api/operations/page?month=2026-12&state=REALIZED&type=EXPENSE&account_id='.$account->id.'&category_id='.$category->id.'&page=1&per_page=25')
            ->assertOk()
            ->assertJsonPath('data.meta.total', 1)
            ->assertJsonPath('data.items.0.id', $matching->id);
    }

    #[Test]
    public function operations_page_includes_card_purchase_allocations_for_monthly_installment_rows(): void
    {
        $user = User::factory()->create();
        $card = Card::query()->create([
            'user_id' => $user->id,
            'name' => 'Cartão mensal QA',
            'credit_limit' => '2000.0000',
            'status' => 'ACTIVE',
        ]);
        $invoice = CardInvoice::query()->create([
            'user_id' => $user->id,
            'card_id' => $card->id,
            'period_start' => '2026-12-01',
            'period_end' => '2026-12-31',
            'due_date' => '2027-01-10',
            'cycle_state' => 'OPEN',
        ]);
        $purchase = Operation::query()->create([
            'user_id' => $user->id,
            'operation_type' => 'PURCHASE',
            'state' => 'REALIZED',
            'amount' => '300.0000',
            'installments_count' => 3,
            'transaction_at' => '2026-11-15 12:00:00',
            'effective_at' => '2026-11-15 12:00:00',
        ]);
        PurchaseAllocation::query()->create([
            'purchase_operation_id' => $purchase->id,
            'invoice_id' => $invoice->id,
            'amount' => '100.0000',
        ]);

        Sanctum::actingAs($user);

        $this->getJson('/api/operations/page?month=2026-12&type=PURCHASE&page=1&per_page=25')
            ->assertOk()
            ->assertJsonPath('data.meta.total', 1)
            ->assertJsonPath('data.items.0.id', $purchase->id)
            ->assertJsonPath('data.items.0.purchase_allocations.0.amount', '100.0000')
            ->assertJsonPath('data.items.0.purchase_allocations.0.invoice.period_end', '2026-12-31T00:00:00.000000Z');
    }

    #[Test]
    public function invoice_installment_page_exposes_the_installment_number_within_the_original_purchase(): void
    {
        $user = User::factory()->create();
        $card = Card::query()->create([
            'user_id' => $user->id,
            'name' => 'Cartão prestações',
            'credit_limit' => '2000.0000',
            'status' => 'ACTIVE',
        ]);
        $invoices = [];
        foreach ([
            ['2026-01-01', '2026-01-31', '2026-02-10'],
            ['2026-02-01', '2026-02-28', '2026-03-10'],
            ['2026-03-01', '2026-03-31', '2026-04-10'],
        ] as [$start, $end, $due]) {
            $invoices[] = CardInvoice::query()->create([
                'user_id' => $user->id,
                'card_id' => $card->id,
                'period_start' => $start,
                'period_end' => $end,
                'due_date' => $due,
                'cycle_state' => 'CLOSED',
            ]);
        }
        $purchase = Operation::query()->create([
            'user_id' => $user->id,
            'operation_type' => 'PURCHASE',
            'state' => 'REALIZED',
            'amount' => '300.0000',
            'installments_count' => 3,
            'purchased_at' => '2026-01-15',
            'transaction_at' => '2026-01-15 12:00:00',
            'effective_at' => '2026-01-15 12:00:00',
        ]);
        foreach ($invoices as $invoice) {
            PurchaseAllocation::query()->create([
                'purchase_operation_id' => $purchase->id,
                'invoice_id' => $invoice->id,
                'amount' => '100.0000',
            ]);
        }

        Sanctum::actingAs($user);

        $this->getJson('/api/installments?invoice_id='.$invoices[1]->id.'&page=1&per_page=10')
            ->assertOk()
            ->assertJsonCount(1, 'data.items')
            ->assertJsonPath('data.items.0.installment_number', 2)
            ->assertJsonPath('data.items.0.operation.id', $purchase->id)
            ->assertJsonPath('data.meta.total_items', 1);
    }

    #[Test]
    public function user_cannot_read_another_users_card(): void
    {
        $owner = User::factory()->create();
        $other = User::factory()->create();
        $card = Card::query()->create([
            'user_id' => $other->id,
            'name' => 'Privado',
            'credit_limit' => '1000.0000',
            'status' => 'ACTIVE',
        ]);

        Sanctum::actingAs($owner);

        $this->getJson("/api/cards/{$card->id}")->assertNotFound();
    }

    #[Test]
    public function unauthenticated_user_cannot_use_read_endpoints(): void
    {
        $this->getJson('/api/cards')->assertUnauthorized();
        $this->getJson('/api/invoices')->assertUnauthorized();
        $this->getJson('/api/operations')->assertUnauthorized();
        $this->getJson('/api/dashboard?month=2026-11')->assertUnauthorized();
        $this->getJson('/api/operations/summary?month=2026-11')->assertUnauthorized();
    }

    #[Test]
    public function invoice_summary_reconstructs_open_amount_from_obligations_payments_and_reversals(): void
    {
        $user = User::factory()->create();
        $account = FinancialAccount::query()->create([
            'user_id' => $user->id,
            'name' => 'Conta resumo',
            'account_type' => 'BANK',
            'status' => 'ACTIVE',
        ]);
        $card = Card::query()->create([
            'user_id' => $user->id,
            'name' => 'Cartão resumo',
            'credit_limit' => '5000.0000',
            'status' => 'ACTIVE',
        ]);
        $invoice = CardInvoice::query()->create([
            'user_id' => $user->id,
            'card_id' => $card->id,
            'period_start' => '2027-02-01',
            'period_end' => '2027-02-28',
            'due_date' => '2027-03-10',
            'cycle_state' => 'OPEN',
        ]);

        $purchase = app(PurchaseService::class)->create(
            $user->id,
            '1000.0000',
            [['invoice_id' => $invoice->id, 'amount' => '1000.0000']],
        );
        $obligation = $purchase->entries()->firstOrFail();
        $payment = Operation::query()->create([
            'user_id' => $user->id,
            'operation_type' => 'PAYMENT',
            'state' => 'REALIZED',
            'amount' => '300.0000',
        ]);
        $settlement = FinancialEntry::query()->create([
            'user_id' => $user->id,
            'operation_id' => $payment->id,
            'account_id' => $account->id,
            'amount' => '300.0000',
            'effect' => 'DECREASE',
            'state' => 'REALIZED',
        ]);

        app(PaymentAllocationService::class)->allocate($payment, $settlement->id, [[
            'obligation_entry_id' => $obligation->id,
            'amount' => '300.0000',
        ]]);

        Sanctum::actingAs($user);

        $this->getJson('/api/invoices')
            ->assertOk()
            ->assertJsonPath('data.0.summary.obligation_amount', '1000.0000')
            ->assertJsonPath('data.0.summary.paid_amount', '300.0000')
            ->assertJsonPath('data.0.summary.open_amount', '700.0000');

        $this->getJson('/api/cards/'.$card->id)
            ->assertOk()
            ->assertJsonPath('data.summary.used_amount', '700.0000')
            ->assertJsonPath('data.summary.available_amount', '4300.0000');
    }

    #[Test]
    public function dashboard_read_model_returns_month_totals_top_categories_and_four_recent_operations_for_user(): void
    {
        $owner = User::factory()->create();
        $other = User::factory()->create();
        $category = Category::query()->create([
            'user_id' => $owner->id,
            'name' => 'Alimentação',
            'nature' => 'EXPENSE',
            'status' => 'ACTIVE',
        ]);

        Operation::query()->create([
            'user_id' => $owner->id,
            'operation_type' => 'INCOME',
            'state' => 'REALIZED',
            'amount' => '250.0000',
            'effective_at' => '2026-11-10 12:00:00',
        ]);
        Operation::query()->create([
            'user_id' => $owner->id,
            'operation_type' => 'EXPENSE',
            'state' => 'REALIZED',
            'amount' => '40.0000',
            'category_id' => $category->id,
            'effective_at' => '2026-11-12 12:00:00',
        ]);
        Operation::query()->create([
            'user_id' => $owner->id,
            'operation_type' => 'EXPENSE',
            'state' => 'PENDING',
            'amount' => '900.0000',
            'category_id' => $category->id,
            'planned_at' => '2026-11-20 12:00:00',
        ]);
        Operation::query()->create([
            'user_id' => $other->id,
            'operation_type' => 'EXPENSE',
            'state' => 'REALIZED',
            'amount' => '800.0000',
            'effective_at' => '2026-11-15 12:00:00',
        ]);

        for ($index = 0; $index < 6; $index++) {
            Operation::query()->create([
                'user_id' => $owner->id,
                'operation_type' => 'EXPENSE',
                'state' => 'REALIZED',
                'amount' => '1.0000',
                'effective_at' => '2026-11-'.str_pad((string) ($index + 1), 2, '0', STR_PAD_LEFT).' 09:00:00',
            ]);
        }

        Sanctum::actingAs($owner);

        $this->getJson('/api/dashboard?month=2026-11')
            ->assertOk()
            ->assertJsonPath('data.income', '250.0000')
            ->assertJsonPath('data.expenses', '46.0000')
            ->assertJsonPath('data.categories.0.name', 'Alimentação')
            ->assertJsonPath('data.categories.0.amount', '40.0000')
            ->assertJsonPath('data.categories.0.percentage', 87)
            ->assertJsonCount(4, 'data.recent_operations');
    }

    #[Test]
    public function dashboard_recent_operations_excludes_future_dated_movements_and_future_installments(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 1)->setTime(12, 0));

        $user = User::factory()->create();
        $card = Card::query()->create([
            'user_id' => $user->id,
            'name' => 'Cartão QA futuro',
            'credit_limit' => '2000.0000',
            'status' => 'ACTIVE',
        ]);
        $invoices = [];
        foreach ([
            ['2026-11-01', '2026-11-30', '2026-12-10'],
            ['2026-12-01', '2026-12-30', '2027-01-10'],
            ['2026-12-31', '2027-01-30', '2027-02-10'],
        ] as [$start, $end, $due]) {
            $invoices[] = CardInvoice::query()->create([
                'user_id' => $user->id,
                'card_id' => $card->id,
                'period_start' => $start,
                'period_end' => $end,
                'due_date' => $due,
                'cycle_state' => 'PLANNED',
            ]);
        }

        $purchase = Operation::query()->create([
            'user_id' => $user->id,
            'operation_type' => 'PURCHASE',
            'state' => 'REALIZED',
            'amount' => '100.0000',
            'installments_count' => 3,
            'transaction_at' => '2026-11-30 12:00:00',
            'effective_at' => '2026-11-30 12:00:00',
        ]);
        foreach (['33.3400', '33.3300', '33.3300'] as $index => $amount) {
            PurchaseAllocation::query()->create([
                'purchase_operation_id' => $purchase->id,
                'invoice_id' => $invoices[$index]->id,
                'amount' => $amount,
            ]);
        }

        $todayOperation = Operation::query()->create([
            'user_id' => $user->id,
            'operation_type' => 'EXPENSE',
            'state' => 'REALIZED',
            'amount' => '25.0000',
            'transaction_at' => '2026-12-01 10:00:00',
            'effective_at' => '2026-12-01 10:00:00',
        ]);
        $futureOperation = Operation::query()->create([
            'user_id' => $user->id,
            'operation_type' => 'EXPENSE',
            'state' => 'PENDING',
            'amount' => '90.0000',
            'planned_at' => '2026-12-30 10:00:00',
            'effective_at' => '2026-12-30 10:00:00',
        ]);

        Sanctum::actingAs($user);

        $this->getJson('/api/dashboard?month=2026-12')
            ->assertOk()
            ->assertJsonCount(1, 'data.recent_operations')
            ->assertJsonPath('data.recent_operations.0.id', $todayOperation->id);
    }

    #[Test]
    public function dashboard_counts_each_card_installment_in_its_invoice_month_not_purchase_month(): void
    {
        $user = User::factory()->create();
        $category = Category::query()->create([
            'user_id' => $user->id,
            'name' => 'Lazer',
            'nature' => 'EXPENSE',
            'status' => 'ACTIVE',
        ]);
        $card = Card::query()->create([
            'user_id' => $user->id,
            'name' => 'Cartão QA',
            'credit_limit' => '2000.0000',
            'closing_day' => 30,
            'due_day' => 10,
            'status' => 'ACTIVE',
        ]);
        $invoices = [];
        foreach ([
            ['2026-11-01', '2026-11-30', '2026-12-10'],
            ['2026-12-01', '2026-12-30', '2027-01-10'],
            ['2026-12-31', '2027-01-30', '2027-02-10'],
        ] as [$start, $end, $due]) {
            $invoices[] = CardInvoice::query()->create([
                'user_id' => $user->id,
                'card_id' => $card->id,
                'period_start' => $start,
                'period_end' => $end,
                'due_date' => $due,
                'cycle_state' => 'PLANNED',
            ]);
        }
        $purchase = Operation::query()->create([
            'user_id' => $user->id,
            'operation_type' => 'PURCHASE',
            'state' => 'REALIZED',
            'amount' => '100.0000',
            'category_id' => $category->id,
            'transaction_at' => '2026-11-30 12:00:00',
            'effective_at' => '2026-11-30 12:00:00',
        ]);
        foreach (['33.3400', '33.3300', '33.3300'] as $index => $amount) {
            PurchaseAllocation::query()->create([
                'purchase_operation_id' => $purchase->id,
                'invoice_id' => $invoices[$index]->id,
                'amount' => $amount,
            ]);
        }

        Sanctum::actingAs($user);

        $this->getJson('/api/dashboard?month=2026-11')
            ->assertOk()
            ->assertJsonPath('data.expenses', '33.3400')
            ->assertJsonPath('data.categories.0.amount', '33.3400');
        $this->getJson('/api/dashboard?month=2026-12')
            ->assertOk()
            ->assertJsonPath('data.expenses', '33.3300')
            ->assertJsonPath('data.categories.0.amount', '33.3300');
    }

    #[Test]
    public function operations_summary_uses_transaction_date_and_excludes_pending_and_other_users(): void
    {
        $owner = User::factory()->create();
        $other = User::factory()->create();

        Operation::query()->create([
            'user_id' => $owner->id,
            'operation_type' => 'INCOME',
            'state' => 'REALIZED',
            'amount' => '120.0000',
            'transaction_at' => '2026-11-30 12:00:00',
            'effective_at' => '2026-12-01 12:00:00',
        ]);
        Operation::query()->create([
            'user_id' => $owner->id,
            'operation_type' => 'EXPENSE',
            'state' => 'REALIZED',
            'amount' => '35.0000',
            'transaction_at' => '2026-12-01 12:00:00',
            'effective_at' => '2026-11-30 12:00:00',
        ]);
        Operation::query()->create([
            'user_id' => $owner->id,
            'operation_type' => 'EXPENSE',
            'state' => 'PENDING',
            'amount' => '500.0000',
            'planned_at' => '2026-11-20 12:00:00',
        ]);
        Operation::query()->create([
            'user_id' => $other->id,
            'operation_type' => 'EXPENSE',
            'state' => 'REALIZED',
            'amount' => '900.0000',
            'effective_at' => '2026-11-20 12:00:00',
        ]);

        Sanctum::actingAs($owner);

        $this->getJson('/api/operations/summary?month=2026-11')
            ->assertOk()
            ->assertJsonPath('data.income', '120.0000')
            ->assertJsonPath('data.expenses', '0.0000');
    }

    #[Test]
    public function movements_month_summary_counts_the_installment_allocated_to_each_invoice_month(): void
    {
        $user = User::factory()->create();
        $card = Card::query()->create([
            'user_id' => $user->id,
            'name' => 'Cartão QA',
            'credit_limit' => '2000.0000',
            'closing_day' => 30,
            'due_day' => 10,
            'status' => 'ACTIVE',
        ]);
        $invoices = [];
        foreach ([
            ['2026-11-01', '2026-11-30', '2026-12-10'],
            ['2026-12-01', '2026-12-30', '2027-01-10'],
            ['2026-12-31', '2027-01-30', '2027-02-10'],
        ] as $index => [$start, $end, $due]) {
            $invoices[] = CardInvoice::query()->create([
                'user_id' => $user->id,
                'card_id' => $card->id,
                'period_start' => $start,
                'period_end' => $end,
                'due_date' => $due,
                'cycle_state' => $index === 0 ? 'OPEN' : 'PLANNED',
            ]);
        }
        $purchase = Operation::query()->create([
            'user_id' => $user->id,
            'operation_type' => 'PURCHASE',
            'state' => 'REALIZED',
            'amount' => '100.0000',
            'transaction_at' => '2026-11-30 12:00:00',
            'effective_at' => '2026-11-30 12:00:00',
        ]);
        foreach (['33.3400', '33.3300', '33.3300'] as $index => $amount) {
            PurchaseAllocation::query()->create([
                'purchase_operation_id' => $purchase->id,
                'invoice_id' => $invoices[$index]->id,
                'amount' => $amount,
            ]);
        }

        Sanctum::actingAs($user);

        $this->getJson('/api/operations/summary?month=2026-11')
            ->assertOk()
            ->assertJsonPath('data.expenses', '33.3400');
        $this->getJson('/api/operations/summary?month=2026-12')
            ->assertOk()
            ->assertJsonPath('data.expenses', '33.3300');
    }
}
