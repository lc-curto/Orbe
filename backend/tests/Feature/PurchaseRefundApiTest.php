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
            $card = $this->card($user->id);
            $otherCard = $this->card($user->id, 'Outro cartão');
            $purchase = $this->purchase($user, $card, '25.00', 1);
            $otherInvoice = CardInvoice::query()->create([\n                'user_id' => $user->id,\n                'card_id' => $otherCard->id,\n                'period_start' => '2026-10-21',\n                'period_end' => '2026-11-20',\n                'due_date' => '2026-12-05',\n                'cycle_state' => 'OPEN',\n            ]);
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

    private function purchase(User $user, Card $card, string $amount, int $installments): Operation
    {
        $category = Category::query()->create([
            'user_id' => $user->id,
            'name' => 'Categoria devolução',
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
