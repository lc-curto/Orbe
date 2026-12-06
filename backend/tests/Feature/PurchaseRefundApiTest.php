<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Card;
use App\Models\CardInvoice;
use App\Models\Category;
use App\Models\FinancialAccount;
use App\Models\Operation;
use App\Models\PurchaseAllocation;
use App\Models\PurchasePlanAdjustmentItem;
use App\Models\User;
use App\Services\AccountBalanceService;
use App\Services\CardInvoiceSummaryService;
use App\Services\DashboardReadService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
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
    public function refunds_are_recorded_only_after_effective_receipt(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);
        $card = $this->card($user->id);
        $purchase = $this->purchase($user, $card, '50.00', 1);

        $this->postJson('/api/purchases/'.$purchase->id.'/refunds/pending', [
            'amount' => '20.00',
            'idempotency_key' => 'effective-refund-only',
        ])->assertNotFound();
    }


    #[Test]
    public function reduced_installment_plan_replaces_the_invoice_credit_without_double_counting(): void
    {
        CarbonImmutable::setTestNow('2026-11-18 12:00:00');

        try {
            $user = User::factory()->create();
            Sanctum::actingAs($user);
            $card = $this->card($user->id);
            $purchase = $this->purchase($user, $card, '90.00', 3);
            $invoiceId = (int) PurchaseAllocation::query()
                ->where('purchase_operation_id', $purchase->id)
                ->orderBy('id')
                ->value('invoice_id');

            $response = $this->postJson('/api/purchases/'.$purchase->id.'/refunds', [
                'amount' => '15.00',
                'destination_type' => 'INVOICE',
                'destination_id' => $invoiceId,
                'refunded_at' => '2026-11-18',
                'idempotency_key' => 'refund-reduced-plan-001',
                'installment_plan_action' => 'REDUCED',
                'new_installment_amount' => '25.00',
            ])->assertCreated();

            self::assertSame('PURCHASE_REFUND', $response->json('data.operation_type'));
            $this->assertDatabaseHas('purchase_plan_adjustments', [
                'purchase_operation_id' => $purchase->id,
                'refund_operation_id' => $response->json('data.id'),
                'action' => 'REDUCED',
                'refund_amount' => '15.0000',
            ]);
            $this->assertDatabaseCount('purchase_plan_adjustment_items', 3);
            self::assertSame(3, PurchaseAllocation::query()
                ->where('purchase_operation_id', $purchase->id)
                ->where('amount', '30.0000')
                ->count());
            self::assertSame(3, PurchasePlanAdjustmentItem::query()
                ->where('adjusted_amount', '25.0000')
                ->count());
            self::assertSame('25.0000', app(CardInvoiceSummaryService::class)->forInvoice($invoiceId)['open_amount']);
            self::assertSame(1, $response->json('data.entries.0.purchase_plan_adjustment_item_id') !== null ? 1 : 0);

            $installments = $this->getJson('/api/installments?purchase_operation_id='.$purchase->id)
                ->assertOk()
                ->json('data.items');
            self::assertCount(3, $installments);
            foreach ($installments as $installment) {
                self::assertSame('25.0000', $installment['adjusted_amount']);
                self::assertSame('5.0000', $installment['plan_adjustment_discount']);
                self::assertSame('REDUCED', $installment['plan_adjustment_action']);
            }

            $invoiceRefunds = $this->getJson('/api/operations/page?type=PURCHASE_REFUND&invoice_id='.$invoiceId)
                ->assertOk()
                ->json('data.items');
            self::assertCount(1, $invoiceRefunds);
            self::assertSame($response->json('data.id'), $invoiceRefunds[0]['id']);
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function cancelled_installments_are_removed_from_the_active_plan_and_credit_once(): void
    {
        CarbonImmutable::setTestNow('2026-11-18 12:00:00');

        try {
            $user = User::factory()->create();
            Sanctum::actingAs($user);
            $card = $this->card($user->id);
            $purchase = $this->purchase($user, $card, '90.00', 3);
            $allocations = PurchaseAllocation::query()
                ->where('purchase_operation_id', $purchase->id)
                ->orderBy('id')
                ->get();
            $invoiceId = (int) $allocations->first()->invoice_id;

            $response = $this->postJson('/api/purchases/'.$purchase->id.'/refunds', [
                'amount' => '30.00',
                'destination_type' => 'INVOICE',
                'destination_id' => $invoiceId,
                'refunded_at' => '2026-11-18',
                'idempotency_key' => 'refund-cancel-plan-001',
                'installment_plan_action' => 'CANCELLED',
            ])->assertCreated();

            $this->assertDatabaseHas('purchase_plan_adjustments', [
                'purchase_operation_id' => $purchase->id,
                'refund_operation_id' => $response->json('data.id'),
                'action' => 'CANCELLED',
                'refund_amount' => '30.0000',
            ]);
            $this->assertDatabaseHas('purchase_plan_adjustment_items', [
                'purchase_allocation_id' => $allocations->first()->id,
                'adjusted_amount' => '0.0000',
                'difference_amount' => '30.0000',
                'cancelled' => true,
            ]);
            self::assertSame('30.0000', PurchaseAllocation::query()->findOrFail($allocations->first()->id)->amount);
            self::assertSame('0.0000', app(CardInvoiceSummaryService::class)->forInvoice($invoiceId)['open_amount']);
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function refund_can_be_cancelled_and_disappears_from_financial_views(): void
    {
        CarbonImmutable::setTestNow('2026-11-18 12:00:00');

        try {
            $user = User::factory()->create();
            Sanctum::actingAs($user);
            $card = $this->card($user->id);
            $purchase = $this->purchase($user, $card, '100.00', 1);
            $invoiceId = (int) PurchaseAllocation::query()->where('purchase_operation_id', $purchase->id)->value('invoice_id');

            $refund = $this->postJson('/api/purchases/'.$purchase->id.'/refunds', [
                'amount' => '20.00',
                'destination_type' => 'INVOICE',
                'destination_id' => $invoiceId,
                'refunded_at' => '2026-11-18',
                'idempotency_key' => 'refund-cancel-view-001',
            ])->assertCreated();
            $refundId = (int) $refund->json('data.id');

            self::assertSame('80.0000', app(CardInvoiceSummaryService::class)->forInvoice($invoiceId)['open_amount']);

            $this->postJson('/api/purchase-refunds/'.$refundId.'/cancel')
                ->assertOk()
                ->assertJsonPath('data.state', 'CANCELLED');

            self::assertSame('100.0000', app(CardInvoiceSummaryService::class)->forInvoice($invoiceId)['open_amount']);
            $this->assertDatabaseHas('operations', ['id' => $refundId, 'state' => 'CANCELLED']);
            $this->assertDatabaseHas('financial_entries', ['operation_id' => $refundId, 'state' => 'CANCELLED']);
            $this->getJson('/api/operations/page?type=PURCHASE_REFUND')->assertOk()->assertJsonCount(0, 'data.items');
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function cancelling_one_of_multiple_refunds_restores_only_that_amount_in_purchase_refundable_total(): void
    {
        CarbonImmutable::setTestNow('2026-11-18 12:00:00');

        try {
            $user = User::factory()->create();
            Sanctum::actingAs($user);
            $card = $this->card($user->id);
            $purchase = $this->purchase($user, $card, '240.00', 3);
            $invoiceId = (int) PurchaseAllocation::query()
                ->where('purchase_operation_id', $purchase->id)
                ->orderBy('id')
                ->value('invoice_id');

            $firstRefund = $this->postJson('/api/purchases/'.$purchase->id.'/refunds', [
                'amount' => '40.00',
                'destination_type' => 'INVOICE',
                'destination_id' => $invoiceId,
                'refunded_at' => '2026-11-18',
                'idempotency_key' => 'refund-total-first-40',
            ])->assertCreated();

            $secondRefund = $this->postJson('/api/purchases/'.$purchase->id.'/refunds', [
                'amount' => '50.00',
                'destination_type' => 'INVOICE',
                'destination_id' => $invoiceId,
                'refunded_at' => '2026-11-18',
                'idempotency_key' => 'refund-total-second-50',
            ])->assertCreated();

            $this->getJson('/api/installments?invoice_id='.$invoiceId)
                ->assertOk()
                ->assertJsonPath('data.items.0.operation.refunded_amount', '90.0000');

            $this->postJson('/api/purchase-refunds/'.$secondRefund->json('data.id').'/cancel')
                ->assertOk()
                ->assertJsonPath('data.state', 'CANCELLED');

            $this->getJson('/api/installments?invoice_id='.$invoiceId)
                ->assertOk()
                ->assertJsonPath('data.items.0.operation.refunded_amount', '40.0000');

            self::assertSame('200.0000', bcsub((string) $purchase->amount, '40.0000', 4));
            $this->assertDatabaseHas('operations', ['id' => $firstRefund->json('data.id'), 'state' => 'REALIZED']);
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function refund_cannot_be_cancelled_after_its_invoice_credit_has_been_used(): void
    {
        CarbonImmutable::setTestNow('2026-11-18 12:00:00');

        try {
            $user = User::factory()->create();
            Sanctum::actingAs($user);
            $card = $this->card($user->id);
            $account = FinancialAccount::query()->create([
                'user_id' => $user->id, 'name' => 'Conta pagamento crédito', 'account_type' => 'BANK', 'status' => 'ACTIVE',
            ]);
            $purchase = $this->purchase($user, $card, '100.00', 1);
            $invoiceId = (int) PurchaseAllocation::query()->where('purchase_operation_id', $purchase->id)->value('invoice_id');

            $refund = $this->postJson('/api/purchases/'.$purchase->id.'/refunds', [
                'amount' => '20.00',
                'destination_type' => 'INVOICE',
                'destination_id' => $invoiceId,
                'refunded_at' => '2026-11-18',
                'idempotency_key' => 'refund-cancel-used-001',
            ])->assertCreated();
            $refundId = (int) $refund->json('data.id');

            $this->postJson('/api/invoices/'.$invoiceId.'/payments', [
                'account_id' => $account->id,
                'amount' => '80.00',
                'paid_at' => '2026-11-18',
                'idempotency_key' => 'refund-cancel-used-payment',
            ])->assertCreated();

            $this->postJson('/api/purchase-refunds/'.$refundId.'/cancel')
                ->assertUnprocessable()
                ->assertJsonValidationErrors('financial');

            $this->assertDatabaseHas('operations', ['id' => $refundId, 'state' => 'REALIZED']);
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function distributed_reduction_accepts_cent_remainders_and_matches_the_refund_exactly(): void
    {
        CarbonImmutable::setTestNow('2026-11-18 12:00:00');

        try {
            $user = User::factory()->create();
            Sanctum::actingAs($user);
            $card = $this->card($user->id);
            $purchase = $this->purchase($user, $card, '90.00', 3);
            $allocations = PurchaseAllocation::query()
                ->where('purchase_operation_id', $purchase->id)
                ->orderBy('id')
                ->get();

            $response = $this->postJson('/api/purchases/'.$purchase->id.'/refunds', [
                'amount' => '10.01',
                'destination_type' => 'INVOICE',
                'destination_id' => $allocations->first()->invoice_id,
                'refunded_at' => '2026-11-18',
                'idempotency_key' => 'refund-distributed-reduction-001',
                'installment_plan_action' => 'REDUCED',
                'installment_adjustments' => [
                    ['allocation_id' => $allocations[0]->id, 'new_amount' => '26.66'],
                    ['allocation_id' => $allocations[1]->id, 'new_amount' => '26.66'],
                    ['allocation_id' => $allocations[2]->id, 'new_amount' => '26.67'],
                ],
            ])->assertCreated();

            $refundId = (int) $response->json('data.id');
            $this->assertDatabaseHas('purchase_plan_adjustments', [
                'purchase_operation_id' => $purchase->id,
                'refund_operation_id' => $refundId,
                'action' => 'REDUCED',
                'refund_amount' => '10.0100',
            ]);
            $items = DB::table('purchase_plan_adjustment_items')
                ->where('adjustment_id', DB::table('purchase_plan_adjustments')->where('refund_operation_id', $refundId)->value('id'))
                ->orderBy('purchase_allocation_id')
                ->get();
            self::assertSame(['3.3400', '3.3400', '3.3300'], $items->pluck('difference_amount')->all());
            $differenceTotal = $items->reduce(fn (string $total, object $item): string => bcadd($total, (string) $item->difference_amount, 4), '0.0000');
            self::assertSame('10.0100', $differenceTotal);
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function subsequent_refunds_reduce_only_the_remaining_balance_after_previous_discounts(): void
    {
        CarbonImmutable::setTestNow('2026-11-18 12:00:00');

        try {
            $user = User::factory()->create();
            Sanctum::actingAs($user);
            $card = $this->card($user->id);
            $purchase = $this->purchase($user, $card, '90.00', 3);
            $allocations = PurchaseAllocation::query()
                ->where('purchase_operation_id', $purchase->id)
                ->orderBy('id')
                ->get();
            $destinationId = (int) $allocations->first()->invoice_id;

            $this->postJson('/api/purchases/'.$purchase->id.'/refunds', [
                'amount' => '10.01',
                'destination_type' => 'INVOICE',
                'destination_id' => $destinationId,
                'refunded_at' => '2026-11-18',
                'idempotency_key' => 'refund-cumulative-first',
                'installment_plan_action' => 'REDUCED',
                'installment_adjustments' => [
                    ['allocation_id' => $allocations[0]->id, 'new_amount' => '26.66'],
                    ['allocation_id' => $allocations[1]->id, 'new_amount' => '26.66'],
                    ['allocation_id' => $allocations[2]->id, 'new_amount' => '26.67'],
                ],
            ])->assertCreated();

            $second = $this->postJson('/api/purchases/'.$purchase->id.'/refunds', [
                'amount' => '5.00',
                'destination_type' => 'INVOICE',
                'destination_id' => $destinationId,
                'refunded_at' => '2026-11-18',
                'idempotency_key' => 'refund-cumulative-second',
                'installment_plan_action' => 'REDUCED',
                'installment_adjustments' => [
                    ['allocation_id' => $allocations[0]->id, 'new_amount' => '24.99'],
                    ['allocation_id' => $allocations[1]->id, 'new_amount' => '24.99'],
                    ['allocation_id' => $allocations[2]->id, 'new_amount' => '25.01'],
                ],
            ])->assertCreated();

            $secondRefundId = (int) $second->json('data.id');
            $secondAdjustmentId = (int) DB::table('purchase_plan_adjustments')
                ->where('refund_operation_id', $secondRefundId)
                ->value('id');
            $items = DB::table('purchase_plan_adjustment_items')
                ->where('adjustment_id', $secondAdjustmentId)
                ->orderBy('purchase_allocation_id')
                ->get();

            self::assertSame(['26.6600', '26.6600', '26.6700'], $items->pluck('original_amount')->all());
            self::assertSame(['1.6700', '1.6700', '1.6600'], $items->pluck('difference_amount')->all());
            self::assertSame(['24.9900', '24.9900', '25.0100'], $items->pluck('adjusted_amount')->all());

            $differenceTotal = $items->reduce(fn (string $total, object $item): string => bcadd($total, (string) $item->difference_amount, 4), '0.0000');
            self::assertSame('5.0000', $differenceTotal);
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function movements_read_model_exposes_realized_adjusted_installment_amounts(): void
    {
        CarbonImmutable::setTestNow('2026-11-18 12:00:00');

        try {
            $user = User::factory()->create();
            Sanctum::actingAs($user);
            $card = $this->card($user->id);
            $purchase = $this->purchase($user, $card, '100.00', 3);
            $allocations = PurchaseAllocation::query()
                ->where('purchase_operation_id', $purchase->id)
                ->orderBy('id')
                ->get();
            $invoiceId = (int) $allocations[0]->invoice_id;

            $this->postJson('/api/purchases/'.$purchase->id.'/refunds', [
                'amount' => '30.00',
                'destination_type' => 'INVOICE',
                'destination_id' => $invoiceId,
                'refunded_at' => '2026-11-18',
                'idempotency_key' => 'refund-movements-read-model',
                'installment_plan_action' => 'REDUCED',
                'installment_adjustments' => [
                    ['allocation_id' => $allocations[0]->id, 'new_amount' => '23.33'],
                    ['allocation_id' => $allocations[1]->id, 'new_amount' => '23.33'],
                    ['allocation_id' => $allocations[2]->id, 'new_amount' => '23.34'],
                ],
            ])->assertCreated();

            $response = $this->getJson('/api/operations/page?month=2026-11')->assertOk();
            $purchasePayload = collect($response->json('data.items'))->firstWhere('id', $purchase->id);
            self::assertNotNull($purchasePayload);
            $allocationPayload = collect($purchasePayload['purchase_allocations'])->keyBy('id');

            self::assertSame('23.3300', $allocationPayload[$allocations[0]->id]['adjusted_amount']);
            self::assertSame('23.3300', $allocationPayload[$allocations[1]->id]['adjusted_amount']);
            self::assertSame('23.3400', $allocationPayload[$allocations[2]->id]['adjusted_amount']);
            self::assertSame('REDUCED', $allocationPayload[$allocations[0]->id]['plan_adjustment_action']);
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function cancelled_plan_matches_refund_automatically_and_partially_reduces_the_last_installment(): void
    {
        CarbonImmutable::setTestNow('2026-11-18 12:00:00');

        try {
            $user = User::factory()->create();
            Sanctum::actingAs($user);
            $card = $this->card($user->id);
            $purchase = $this->purchase($user, $card, '300.00', 3);
            $allocations = PurchaseAllocation::query()
                ->where('purchase_operation_id', $purchase->id)
                ->orderBy('id')
                ->get();
            $invoiceId = (int) $allocations->first()->invoice_id;

            $response = $this->postJson('/api/purchases/'.$purchase->id.'/refunds', [
                'amount' => '250.00',
                'destination_type' => 'INVOICE',
                'destination_id' => $invoiceId,
                'refunded_at' => '2026-11-18',
                'idempotency_key' => 'refund-auto-cancel-partial-250',
                'installment_plan_action' => 'CANCELLED',
            ])->assertCreated();

            $adjustmentId = (int) DB::table('purchase_plan_adjustments')
                ->where('refund_operation_id', $response->json('data.id'))
                ->value('id');
            $items = DB::table('purchase_plan_adjustment_items')
                ->where('adjustment_id', $adjustmentId)
                ->orderBy('purchase_allocation_id')
                ->get();

            self::assertCount(3, $items);
            self::assertSame(['0.0000', '0.0000', '50.0000'], $items->pluck('adjusted_amount')->all());
            self::assertSame([true, true, false], $items->pluck('cancelled')->map(fn ($value): bool => (bool) $value)->all());
            self::assertSame('250.0000', $items->pluck('difference_amount')->reduce(
                fn (string $total, string $amount): string => bcadd($total, $amount, 4),
                '0.0000',
            ));
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function read_model_marks_partially_paid_installments_as_not_refund_adjustable(): void
    {
        CarbonImmutable::setTestNow('2026-11-18 12:00:00');

        try {
            $user = User::factory()->create();
            Sanctum::actingAs($user);
            $card = $this->card($user->id);
            $account = FinancialAccount::query()->create([
                'user_id' => $user->id,
                'name' => 'Conta pagamento prestação',
                'account_type' => 'BANK',
                'status' => 'ACTIVE',
            ]);
            $purchase = $this->purchase($user, $card, '90.00', 3);
            $allocations = PurchaseAllocation::query()
                ->where('purchase_operation_id', $purchase->id)
                ->orderBy('id')
                ->get();

            $this->postJson('/api/invoices/'.$allocations->first()->invoice_id.'/payments', [
                'account_id' => $account->id,
                'amount' => '10.00',
                'paid_at' => '2026-11-18',
                'idempotency_key' => 'refund-eligibility-partial-payment',
            ])->assertCreated();

            $response = $this->getJson('/api/operations/page?per_page=100')->assertOk();
            $purchasePayload = collect($response->json('data.items'))->firstWhere('id', $purchase->id);
            $allocationPayload = collect($purchasePayload['purchase_allocations'])->keyBy('id');

            self::assertFalse($allocationPayload[$allocations->first()->id]['refund_adjustable']);
            self::assertTrue($allocationPayload[$allocations[1]->id]['refund_adjustable']);
            self::assertTrue($allocationPayload[$allocations[2]->id]['refund_adjustable']);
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
