<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Card;
use App\Models\CardInvoice;
use App\Models\Category;
use App\Models\FinancialAccount;
use App\Models\Operation;
use App\Models\PurchaseAllocation;
use App\Models\User;
use App\Services\AccountBalanceService;
use App\Services\CardInvoiceSummaryService;
use App\Services\DashboardReadService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

final class PurchaseRefundApiTest extends TestCase
{
    use RefreshDatabase;

    #[Test]
    public function partial_refund_can_be_applied_to_the_original_cards_invoice_and_nets_the_expense(): void
    {
        CarbonImmutable::setTestNow('2026-11-18 12:00:00');

        try {
            $user = User::factory()->create();
            Sanctum::actingAs($user);
            $card = $this->card($user->id);
            $purchase = $this->purchase($user, $card, '100.00', 3);
            Sanctum::actingAs($user);

            $invoice = PurchaseAllocation::query()
                ->where('purchase_operation_id', $purchase->id)
                ->with('invoice')
                ->orderBy('id')
                ->firstOrFail()
                ->invoice;

            $response = $this->postJson('/api/purchases/'.$purchase->id.'/refunds', [
                'amount' => '30.00',
                'destination_type' => 'INVOICE',
                'destination_id' => $invoice->id,
                'refunded_at' => '2026-11-18',
                'idempotency_key' => 'refund-card-invoice-001',
            ])->assertCreated()
                ->assertJsonPath('data.operation_type', 'PURCHASE_REFUND')
                ->assertJsonPath('data.source_operation_id', $purchase->id)
                ->assertJsonPath('data.amount', '30.0000')
                ->assertJsonCount(1, 'data.entries');

            $refundId = (int) $response->json('data.id');
            $summary = app(CardInvoiceSummaryService::class)->forInvoice((int) $invoice->id);
            self::assertSame('3.3400', $summary['open_amount']);

            $dashboard = app(DashboardReadService::class);
            self::assertSame('3.3400', $dashboard->operationsSummary((int) $user->id, '2026-11')['expenses']);

            $repeat = $this->postJson('/api/purchases/'.$purchase->id.'/refunds', [
                'amount' => '30.00',
                'destination_type' => 'INVOICE',
                'destination_id' => $invoice->id,
                'refunded_at' => '2026-11-18',
                'idempotency_key' => 'refund-card-invoice-001',
            ])->assertCreated()->assertJsonPath('data.id', $refundId);

            $this->assertDatabaseCount('operations', 2);
            $this->assertDatabaseCount('financial_entries', 4);
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function refund_received_in_an_account_increases_cash_and_nets_dashboard_expenses(): void
    {
        CarbonImmutable::setTestNow('2026-11-18 12:00:00');

        try {
            $user = User::factory()->create();
            Sanctum::actingAs($user);
            $card = $this->card($user->id);
            $account = FinancialAccount::query()->create([
                'user_id' => $user->id,
                'name' => 'Conta reembolso',
                'account_type' => 'BANK',
                'status' => 'ACTIVE',
            ]);
            $purchase = $this->purchase($user, $card, '100.00', 1);
            Sanctum::actingAs($user);

            $this->postJson('/api/purchases/'.$purchase->id.'/refunds', [
                'amount' => '20.00',
                'destination_type' => 'ACCOUNT',
                'destination_id' => $account->id,
                'refunded_at' => '2026-11-18',
                'idempotency_key' => 'refund-bank-001',
            ])->assertCreated()->assertJsonPath('data.entries.0.account_id', $account->id);

            $balance = app(AccountBalanceService::class)->snapshot((int) $user->id, '2026-11-18');
            self::assertSame('20.0000', $balance['accounts'][$account->id]);
            self::assertSame('80.0000', app(DashboardReadService::class)->operationsSummary((int) $user->id, '2026-11')['expenses']);
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function cumulative_refunds_cannot_exceed_purchase_and_refunded_purchase_cannot_be_cancelled(): void
    {
        CarbonImmutable::setTestNow('2026-11-18 12:00:00');

        try {
            $user = User::factory()->create();
            Sanctum::actingAs($user);
            $card = $this->card($user->id);
            $purchase = $this->purchase($user, $card, '50.00', 1);
            $invoiceId = (int) PurchaseAllocation::query()->where('purchase_operation_id', $purchase->id)->value('invoice_id');
            Sanctum::actingAs($user);

            $this->postJson('/api/purchases/'.$purchase->id.'/refunds', [
                'amount' => '30.00',
                'destination_type' => 'INVOICE',
                'destination_id' => $invoiceId,
                'refunded_at' => '2026-11-18',
                'idempotency_key' => 'refund-limit-001',
            ])->assertCreated();

            $this->postJson('/api/purchases/'.$purchase->id.'/refunds', [
                'amount' => '20.01',
                'destination_type' => 'INVOICE',
                'destination_id' => $invoiceId,
                'refunded_at' => '2026-11-18',
                'idempotency_key' => 'refund-limit-002',
            ])->assertUnprocessable()->assertJsonValidationErrors('financial');

            $this->postJson('/api/purchases/'.$purchase->id.'/cancel', [
                'idempotency_key' => 'refund-then-cancel',
            ])->assertUnprocessable()->assertJsonValidationErrors('financial');

            $this->assertDatabaseCount('operations', 2);
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function refund_destination_must_be_an_invoice_of_the_same_card(): void
    {
        CarbonImmutable::setTestNow('2026-11-18 12:00:00');

        try {
            $user = User::factory()->create();
            Sanctum::actingAs($user);
            $card = $this->card($user->id);
            $otherCard = $this->card($user->id, 'Outro cartão');
            $purchase = $this->purchase($user, $card, '25.00', 1);
            $otherInvoice = CardInvoice::query()->create([
                'user_id' => $user->id,
                'card_id' => $otherCard->id,
                'period_start' => '2026-10-21',
                'period_end' => '2026-11-20',
                'due_date' => '2026-12-05',
                'cycle_state' => 'OPEN',
            ]);
            Sanctum::actingAs($user);

            $this->postJson('/api/purchases/'.$purchase->id.'/refunds', [
                'amount' => '10.00',
                'destination_type' => 'INVOICE',
                'destination_id' => $otherInvoice->id,
                'refunded_at' => '2026-11-18',
                'idempotency_key' => 'refund-wrong-card',
            ])->assertUnprocessable()->assertJsonValidationErrors('financial');

            $this->assertDatabaseCount('operations', 1);
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function full_refund_of_a_paid_purchase_preserves_payment_history_and_creates_invoice_credit(): void
    {
        CarbonImmutable::setTestNow('2026-11-18 12:00:00');

        try {
            $user = User::factory()->create();
            Sanctum::actingAs($user);
            $card = $this->card($user->id);
            $account = FinancialAccount::query()->create([
                'user_id' => $user->id, 'name' => 'Conta pagamento', 'account_type' => 'BANK', 'status' => 'ACTIVE',
            ]);
            $purchase = $this->purchase($user, $card, '100.00', 1);
            $invoiceId = (int) PurchaseAllocation::query()->where('purchase_operation_id', $purchase->id)->value('invoice_id');
            Sanctum::actingAs($user);

            $payment = $this->postJson('/api/invoices/'.$invoiceId.'/payments', [
                'account_id' => $account->id,
                'amount' => '100.00',
                'paid_at' => '2026-11-18',
                'idempotency_key' => 'refund-paid-invoice-payment',
            ])->assertCreated();
            $paymentId = (int) $payment->json('data.id');

            $this->postJson('/api/purchases/'.$purchase->id.'/refunds', [
                'amount' => '100.00',
                'destination_type' => 'INVOICE',
                'destination_id' => $invoiceId,
                'refunded_at' => '2026-11-18',
                'idempotency_key' => 'refund-paid-invoice-full',
            ])->assertCreated();

            $summary = app(CardInvoiceSummaryService::class)->forInvoice($invoiceId);
            self::assertSame('0.0000', $summary['obligation_amount']);
            self::assertSame('100.0000', $summary['paid_amount']);
            self::assertSame('-100.0000', $summary['open_amount']);
            self::assertSame('0.0000', app(DashboardReadService::class)->operationsSummary((int) $user->id, '2026-11')['expenses']);

            $this->assertDatabaseHas('operations', ['id' => $paymentId, 'operation_type' => 'INVOICE_PAYMENT']);
            $this->assertDatabaseHas('operations', ['id' => $purchase->id, 'operation_type' => 'PURCHASE', 'amount' => '100.0000']);
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function account_refund_after_invoice_payment_is_cash_inflow_not_operating_income(): void
    {
        CarbonImmutable::setTestNow('2026-11-18 12:00:00');

        try {
            $user = User::factory()->create();
            Sanctum::actingAs($user);
            $card = $this->card($user->id);
            $account = FinancialAccount::query()->create([
                'user_id' => $user->id, 'name' => 'Conta reembolso pago', 'account_type' => 'BANK', 'status' => 'ACTIVE',
            ]);
            $purchase = $this->purchase($user, $card, '100.00', 1);
            $invoiceId = (int) PurchaseAllocation::query()->where('purchase_operation_id', $purchase->id)->value('invoice_id');
            Sanctum::actingAs($user);

            $this->postJson('/api/invoices/'.$invoiceId.'/payments', [
                'account_id' => $account->id,
                'amount' => '100.00',
                'paid_at' => '2026-11-18',
                'idempotency_key' => 'refund-account-payment',
            ])->assertCreated();

            $this->postJson('/api/purchases/'.$purchase->id.'/refunds', [
                'amount' => '25.00',
                'destination_type' => 'ACCOUNT',
                'destination_id' => $account->id,
                'refunded_at' => '2026-11-18',
                'idempotency_key' => 'refund-account-after-payment',
            ])->assertCreated();

            $balance = app(AccountBalanceService::class)->snapshot((int) $user->id, '2026-11-19');
            self::assertSame('-75.0000', $balance['accounts'][$account->id]);
            $summary = app(DashboardReadService::class)->operationsSummary((int) $user->id, '2026-11');
            self::assertSame('0.0000', $summary['income']);
            self::assertSame('75.0000', $summary['expenses']);
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function pending_refund_reserves_amount_without_financial_effect_until_confirmed(): void
    {
        CarbonImmutable::setTestNow('2026-11-18 12:00:00');

        try {
            $user = User::factory()->create();
            Sanctum::actingAs($user);
            $card = $this->card($user->id);
            $account = FinancialAccount::query()->create([
                'user_id' => $user->id, 'name' => 'Conta reembolso pendente', 'account_type' => 'BANK', 'status' => 'ACTIVE',
            ]);
            $purchase = $this->purchase($user, $card, '100.00', 1);
            $invoiceId = (int) PurchaseAllocation::query()->where('purchase_operation_id', $purchase->id)->value('invoice_id');

            $pending = $this->postJson('/api/purchases/'.$purchase->id.'/refunds/pending', [
                'amount' => '40.00',
                'expected_at' => '2026-11-25',
                'idempotency_key' => 'refund-pending-reserve-001',
            ])->assertCreated()
                ->assertJsonPath('data.operation_type', 'PURCHASE_REFUND')
                ->assertJsonPath('data.state', 'PENDING')
                ->assertJsonPath('data.amount', '40.0000')
                ->assertJsonCount(0, 'data.entries');
            $pendingId = (int) $pending->json('data.id');

            $balanceBefore = app(AccountBalanceService::class)->snapshot((int) $user->id, '2026-11-19');
            self::assertSame('0.0000', $balanceBefore['accounts'][$account->id] ?? '0.0000');
            self::assertSame('100.0000', app(DashboardReadService::class)->operationsSummary((int) $user->id, '2026-11')['expenses']);

            $this->postJson('/api/purchases/'.$purchase->id.'/refunds', [
                'amount' => '61.00',
                'destination_type' => 'INVOICE',
                'destination_id' => $invoiceId,
                'refunded_at' => '2026-11-18',
                'idempotency_key' => 'refund-pending-over-reserve-001',
            ])->assertUnprocessable()->assertJsonValidationErrors('financial');

            $this->postJson('/api/purchase-refunds/'.$pendingId.'/confirm', [
                'destination_type' => 'ACCOUNT',
                'destination_id' => $account->id,
                'refunded_at' => '2026-11-18',
            ])->assertOk()
                ->assertJsonPath('data.state', 'REALIZED')
                ->assertJsonPath('data.entries.0.account_id', $account->id);

            $balanceAfter = app(AccountBalanceService::class)->snapshot((int) $user->id, '2026-11-19');
            self::assertSame('40.0000', $balanceAfter['accounts'][$account->id]);
            self::assertSame('60.0000', app(DashboardReadService::class)->operationsSummary((int) $user->id, '2026-11')['expenses']);

            $this->postJson('/api/purchase-refunds/'.$pendingId.'/confirm', [
                'destination_type' => 'ACCOUNT',
                'destination_id' => $account->id,
                'refunded_at' => '2026-11-18',
            ])->assertOk()->assertJsonPath('data.id', $pendingId);
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function cancelling_pending_refund_releases_reserved_amount_without_financial_effect(): void
    {
        CarbonImmutable::setTestNow('2026-11-18 12:00:00');

        try {
            $user = User::factory()->create();
            Sanctum::actingAs($user);
            $card = $this->card($user->id);
            $purchase = $this->purchase($user, $card, '50.00', 1);
            $invoiceId = (int) PurchaseAllocation::query()->where('purchase_operation_id', $purchase->id)->value('invoice_id');

            $pending = $this->postJson('/api/purchases/'.$purchase->id.'/refunds/pending', [
                'amount' => '50.00',
                'expected_at' => null,
                'idempotency_key' => 'refund-pending-cancel-001',
            ])->assertCreated();
            $pendingId = (int) $pending->json('data.id');

            $this->postJson('/api/purchase-refunds/'.$pendingId.'/cancel')
                ->assertOk()->assertJsonPath('data.state', 'CANCELLED');

            $this->postJson('/api/purchases/'.$purchase->id.'/refunds', [
                'amount' => '50.00',
                'destination_type' => 'INVOICE',
                'destination_id' => $invoiceId,
                'refunded_at' => '2026-11-18',
                'idempotency_key' => 'refund-after-pending-cancel-001',
            ])->assertCreated();

            $this->assertDatabaseHas('operations', ['id' => $pendingId, 'state' => 'CANCELLED']);
            self::assertSame('0.0000', app(DashboardReadService::class)->operationsSummary((int) $user->id, '2026-11')['expenses']);
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function reversing_a_card_invoice_payment_creates_one_operation_for_all_purchase_allocations(): void
    {
        CarbonImmutable::setTestNow('2026-11-18 12:00:00');

        try {
            $user = User::factory()->create();
            Sanctum::actingAs($user);
            $card = $this->card($user->id);
            $account = FinancialAccount::query()->create([
                'user_id' => $user->id,
                'name' => 'Conta reversão agregada',
                'account_type' => 'BANK',
                'status' => 'ACTIVE',
            ]);

            $purchaseA = $this->purchase($user, $card, '10.00', 1);
            $purchaseB = $this->purchase($user, $card, '20.00', 1);
            $purchaseC = $this->purchase($user, $card, '30.00', 1);
            $invoiceId = (int) PurchaseAllocation::query()
                ->where('purchase_operation_id', $purchaseA->id)
                ->value('invoice_id');

            $payment = $this->postJson('/api/invoices/'.$invoiceId.'/payments', [
                'account_id' => $account->id,
                'amount' => '60.00',
                'paid_at' => '2026-11-18',
                'idempotency_key' => 'invoice-payment-aggregate-test',
            ])->assertCreated();
            $paymentId = (int) $payment->json('data.id');

            $this->postJson('/api/invoices/'.$invoiceId.'/payments/'.$paymentId.'/reversal', [
                'idempotency_key' => 'invoice-payment-aggregate-reversal',
            ])->assertOk()
                ->assertJsonPath('data.reversed_allocations', 3)
                ->assertJsonPath('data.already_reversed', false);

            $reversal = Operation::query()
                ->where('operation_type', 'PAYMENT_REVERSAL')
                ->where('source_operation_id', $paymentId)
                ->firstOrFail();

            self::assertSame('60.0000', $reversal->amount);
            $this->getJson('/api/operations/page?month=2026-11&type=PAYMENT_REVERSAL&per_page=100&page=1')
                ->assertOk()
                ->assertJsonCount(1, 'data.items')
                ->assertJsonPath('data.items.0.amount', '60.0000');
            $this->assertDatabaseCount('payment_reversal_allocations', 3);
            $this->assertDatabaseCount('financial_entries', 10);

            $this->postJson('/api/invoices/'.$invoiceId.'/payments/'.$paymentId.'/reversal', [
                'idempotency_key' => 'invoice-payment-aggregate-reversal',
            ])->assertOk()->assertJsonPath('data.already_reversed', true);

            self::assertSame(1, Operation::query()
                ->where('operation_type', 'PAYMENT_REVERSAL')
                ->where('source_operation_id', $paymentId)
                ->count());
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    private function purchase(User $user, Card $card, string $amount, int $installments): Operation
    {
        $category = Category::query()->create([
            'user_id' => $user->id,
            'name' => 'Categoria devolução '.$user->id.'-'.Operation::query()->where('user_id', $user->id)->count(),
            'nature' => 'EXPENSE',
            'status' => 'ACTIVE',
        ]);
        $response = $this->postJson('/api/purchases', [
            'card_id' => $card->id,
            'amount' => $amount,
            'purchased_at' => '2026-11-18',
            'installments_count' => $installments,
            'category_id' => $category->id,
            'description' => 'Compra para devolver',
        ])->assertCreated();

        return Operation::query()->findOrFail((int) $response->json('data.id'));
    }

    private function card(int $userId, string $name = 'Cartão devolução'): Card
    {
        return Card::query()->create([
            'user_id' => $userId,
            'name' => $name,
            'credit_limit' => '5000.0000',
            'closing_day' => 20,
            'due_day' => 5,
            'status' => 'ACTIVE',
        ]);
    }
}
