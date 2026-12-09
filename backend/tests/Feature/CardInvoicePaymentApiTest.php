<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Card;
use App\Models\Category;
use App\Models\FinancialAccount;
use App\Models\PurchaseAllocation;
use App\Models\User;
use App\Services\CardInvoiceSummaryService;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

final class CardInvoicePaymentApiTest extends TestCase
{
    use RefreshDatabase;

    #[Test]
    public function user_can_make_a_partial_invoice_payment_and_reverse_it_without_double_counting_expense(): void
    {
        Carbon::setTestNow('2026-12-01 12:00:00');

        try {
            $user = User::factory()->create();
            $card = Card::query()->create([
                'user_id' => $user->id,
                'name' => 'Cartão pagamento fatura',
                'credit_limit' => '5000.0000',
                'closing_day' => 20,
                'due_day' => 5,
                'status' => 'ACTIVE',
            ]);
            $category = Category::query()->create([
                'user_id' => $user->id,
                'name' => 'Categoria teste',
                'nature' => 'EXPENSE',
                'status' => 'ACTIVE',
            ]);
            $account = FinancialAccount::query()->create([
                'user_id' => $user->id,
                'name' => 'Conta pagamento',
                'account_type' => 'BANK',
                'status' => 'ACTIVE',
            ]);

            Sanctum::actingAs($user);
            $purchase = $this->postJson('/api/purchases', [
                'card_id' => $card->id,
                'amount' => '100.00',
                'purchased_at' => '2026-11-18',
                'installments_count' => 1,
                'category_id' => $category->id,
            ])->assertCreated();

            $allocation = PurchaseAllocation::query()
                ->where('purchase_operation_id', $purchase->json('data.id'))
                ->firstOrFail();
            $invoiceId = (int) $allocation->invoice_id;

            $input = [
                'account_id' => $account->id,
                'amount' => '40.00',
                'paid_at' => '2026-12-01',
                'idempotency_key' => 'invoice-payment-test-001',
            ];

            $payment = $this->postJson('/api/invoices/'.$invoiceId.'/payments', $input)
                ->assertCreated()
                ->assertJsonPath('data.operation_type', 'INVOICE_PAYMENT')
                ->assertJsonPath('data.description', 'Pagamento fatura 11/2026 — Cartão pagamento fatura');
            $paymentId = (int) $payment->json('data.id');

            $this->postJson('/api/invoices/'.$invoiceId.'/payments', $input)
                ->assertCreated()
                ->assertJsonPath('data.id', $paymentId);

            $this->getJson('/api/invoices/'.$invoiceId.'/payments')
                ->assertOk()
                ->assertJsonPath('data.0.payment.id', $paymentId)
                ->assertJsonPath('data.0.reversible_amount', '40.0000');

            $this->postJson('/api/invoices/'.$invoiceId.'/payments', [
                ...$input,
                'amount' => '41.00',
            ])->assertStatus(422)->assertJsonValidationErrors('financial');

            $summary = app(CardInvoiceSummaryService::class)->forInvoice($invoiceId);
            self::assertSame('40.0000', $summary['paid_amount']);
            self::assertSame('60.0000', $summary['open_amount']);
            $this->getJson('/api/financial-route?month=2026-12')
                ->assertOk()
                ->assertJsonPath('data.invoices.0.summary.open_amount', '60.0000')
                ->assertJsonPath('data.months.0.days.4.expenses', '60.0000');
            $this->assertDatabaseCount('operations', 2);
            $this->assertDatabaseHas('financial_entries', [
                'operation_id' => $paymentId,
                'account_id' => $account->id,
                'effect' => 'DECREASE',
                'amount' => '40.0000',
            ]);

            $this->postJson('/api/invoices/'.$invoiceId.'/payments', [
                ...$input,
                'amount' => '60.01',
                'idempotency_key' => 'invoice-payment-overpay',
            ])->assertStatus(422)->assertJsonValidationErrors('financial');

            $this->postJson('/api/invoices/'.$invoiceId.'/payments/'.$paymentId.'/reversal', [
                'idempotency_key' => 'invoice-payment-reversal-001',
            ])->assertOk()->assertJsonPath('data.reversed_allocations', 1);

            $summary = app(CardInvoiceSummaryService::class)->forInvoice($invoiceId);
            self::assertSame('0.0000', $summary['paid_amount']);
            self::assertSame('100.0000', $summary['open_amount']);
            $this->getJson('/api/financial-route?month=2026-12')
                ->assertOk()
                ->assertJsonPath('data.invoices.0.summary.open_amount', '100.0000')
                ->assertJsonPath('data.months.0.days.4.expenses', '100.0000');
            $this->getJson('/api/invoices/'.$invoiceId.'/payments')
                ->assertOk()
                ->assertJsonPath('data.0.reversible_amount', '0.0000');
            $this->assertDatabaseHas('operations', [
                'operation_type' => 'PAYMENT_REVERSAL',
                'description' => 'Reversão pagamento fatura 11/2026 — Cartão pagamento fatura',
            ]);
            $this->assertDatabaseHas('financial_entries', [
                'operation_id' => DB::table('operations')->where('operation_type', 'PAYMENT_REVERSAL')->value('id'),
                'account_id' => $account->id,
                'effect' => 'INCREASE',
                'amount' => '40.0000',
            ]);

            $this->postJson('/api/invoices/'.$invoiceId.'/payments/'.$paymentId.'/reversal', [
                'idempotency_key' => 'invoice-payment-reversal-001',
            ])->assertOk()->assertJsonPath('data.already_reversed', true);
        } finally {
            Carbon::setTestNow();
        }
    }

    #[Test]
    public function invoice_payment_rejects_a_future_payment_date_and_inactive_account(): void
    {
        Carbon::setTestNow('2026-12-01 12:00:00');

        try {
            $user = User::factory()->create();
            $card = Card::query()->create([
                'user_id' => $user->id,
                'name' => 'Cartão pagamento inválido',
                'credit_limit' => '5000.0000',
                'closing_day' => 20,
                'due_day' => 5,
                'status' => 'ACTIVE',
            ]);
            $category = Category::query()->create([
                'user_id' => $user->id,
                'name' => 'Categoria teste',
                'nature' => 'EXPENSE',
                'status' => 'ACTIVE',
            ]);
            $account = FinancialAccount::query()->create([
                'user_id' => $user->id,
                'name' => 'Conta encerrada',
                'account_type' => 'BANK',
                'status' => 'CLOSED',
            ]);

            Sanctum::actingAs($user);
            $purchase = $this->postJson('/api/purchases', [
                'card_id' => $card->id,
                'amount' => '25.00',
                'purchased_at' => '2026-11-18',
                'installments_count' => 1,
                'category_id' => $category->id,
            ])->assertCreated();
            $allocation = PurchaseAllocation::query()
                ->where('purchase_operation_id', $purchase->json('data.id'))
                ->firstOrFail();
            $invoiceId = (int) $allocation->invoice_id;

            $this->postJson('/api/invoices/'.$invoiceId.'/payments', [
                'account_id' => $account->id,
                'amount' => '10.00',
                'paid_at' => '2026-12-02',
                'idempotency_key' => 'invoice-payment-future-date',
            ])->assertStatus(422)->assertJsonValidationErrors('financial');

            $this->postJson('/api/invoices/'.$invoiceId.'/payments', [
                'account_id' => $account->id,
                'amount' => '10.00',
                'paid_at' => '2026-12-01',
                'idempotency_key' => 'invoice-payment-closed-account',
            ])->assertStatus(422)->assertJsonValidationErrors('financial');

            $this->assertDatabaseCount('operations', 1);
        } finally {
            Carbon::setTestNow();
        }
    }
}
