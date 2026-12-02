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
use App\Services\CardInvoiceSummaryService;
use App\Services\DashboardReadService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

final class PurchaseCancellationApiTest extends TestCase
{
    use RefreshDatabase;

    #[Test]
    public function user_can_cancel_an_unsettled_purchase_and_credit_each_invoice_without_cash_effect(): void
    {
        CarbonImmutable::setTestNow('2026-11-18 12:00:00');

        try {
            $user = User::factory()->create();
            $card = $this->card($user->id);
            $category = $this->category($user->id);
            Sanctum::actingAs($user);

            $purchase = $this->postJson('/api/purchases', [
                'card_id' => $card->id,
                'amount' => '120.00',
                'purchased_at' => '2026-11-18',
                'installments_count' => 3,
                'category_id' => $category->id,
                'description' => 'Compra para cancelar',
            ])->assertCreated();

            $purchaseId = (int) $purchase->json('data.id');
            $allocations = PurchaseAllocation::query()
                ->where('purchase_operation_id', $purchaseId)
                ->with('invoice')
                ->orderBy('id')
                ->get();
            self::assertCount(3, $allocations);
            self::assertSame(['OPEN', 'PLANNED', 'PLANNED'], $allocations->pluck('invoice.cycle_state')->all());

            $cancelPayload = ['idempotency_key' => 'purchase-cancel-api-001'];
            $response = $this->postJson('/api/purchases/'.$purchaseId.'/cancel', $cancelPayload)
                ->assertCreated()
                ->assertJsonPath('data.operation_type', 'PURCHASE_REVERSAL')
                ->assertJsonPath('data.source_operation_id', $purchaseId)
                ->assertJsonPath('data.amount', '120.0000')
                ->assertJsonCount(3, 'data.entries');

            $reversalId = (int) $response->json('data.id');
            // The cancellation is retained in backend history but hidden from
            // customer-facing active movements and invoice installment lists.
            $this->getJson('/api/operations/page?type=PURCHASE')
                ->assertOk()
                ->assertJsonCount(0, 'data.items');
            $this->getJson('/api/operations/page?type=PURCHASE_REVERSAL')
                ->assertOk()
                ->assertJsonCount(0, 'data.items');
            $this->getJson('/api/installments?invoice_id='.$allocations->first()->invoice_id)
                ->assertOk()
                ->assertJsonCount(0, 'data.items')
                ->assertJsonPath('data.meta.total_items', 0);

            $this->assertDatabaseHas('operations', [
                'id' => $purchaseId,
                'operation_type' => 'PURCHASE',
                'state' => 'REALIZED',
            ]);
            $this->assertDatabaseHas('operations', [
                'id' => $reversalId,
                'operation_type' => 'PURCHASE_REVERSAL',
                'source_operation_id' => $purchaseId,
                'state' => 'REALIZED',
            ]);
            $this->assertDatabaseCount('financial_entries', 6);
            $this->assertDatabaseHas('financial_entries', [
                'operation_id' => $reversalId,
                'effect' => 'INCREASE',
                'state' => 'REALIZED',
                'account_id' => null,
            ]);

            foreach ($allocations as $allocation) {
                $summary = app(CardInvoiceSummaryService::class)->forInvoice((int) $allocation->invoice_id);
                self::assertSame('0.0000', $summary['open_amount']);
            }

            $dashboard = app(DashboardReadService::class);
            self::assertSame('0.0000', $dashboard->operationsSummary((int) $user->id, '2026-11')['expenses']);
            self::assertSame('0.0000', $dashboard->operationsSummary((int) $user->id, '2026-12')['expenses']);
            self::assertSame('0.0000', $dashboard->operationsSummary((int) $user->id, '2027-01')['expenses']);
            self::assertCount(0, $dashboard->dashboard((int) $user->id, '2026-11')['recent_operations']);

            $repeat = $this->postJson('/api/purchases/'.$purchaseId.'/cancel', $cancelPayload)
                ->assertCreated()
                ->assertJsonPath('data.id', $reversalId);
            self::assertSame($reversalId, (int) $repeat->json('data.id'));
            $this->assertDatabaseCount('operations', 2);
            $this->assertDatabaseCount('financial_entries', 6);
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function cancellation_rejects_a_closed_invoice_without_writing_compensating_effects(): void
    {
        CarbonImmutable::setTestNow('2026-11-18 12:00:00');

        try {
            $user = User::factory()->create();
            $card = $this->card($user->id);
            Sanctum::actingAs($user);
            $purchase = $this->createPurchase($user->id, $card->id, '30.00', 1);
            $invoiceId = PurchaseAllocation::query()->where('purchase_operation_id', $purchase->id)->value('invoice_id');
            CardInvoice::query()->whereKey($invoiceId)->update(['cycle_state' => 'CLOSED']);

            $this->postJson('/api/purchases/'.$purchase->id.'/cancel', [
                'idempotency_key' => 'purchase-cancel-closed',
            ])->assertUnprocessable()->assertJsonValidationErrors('financial');

            $this->assertDatabaseCount('operations', 1);
            $this->assertDatabaseCount('financial_entries', 1);
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function cancellation_is_blocked_by_active_payment_but_allowed_after_full_payment_reversal(): void
    {
        CarbonImmutable::setTestNow('2026-11-18 12:00:00');

        try {
            $user = User::factory()->create();
            $card = $this->card($user->id);
            $account = FinancialAccount::query()->create([
                'user_id' => $user->id, 'name' => 'Conta pagamento', 'account_type' => 'BANK', 'status' => 'ACTIVE',
            ]);
            Sanctum::actingAs($user);

            $purchase = $this->createPurchase($user->id, $card->id, '100.00', 1);
            $invoiceId = (int) PurchaseAllocation::query()->where('purchase_operation_id', $purchase->id)->value('invoice_id');
            $payment = $this->postJson('/api/invoices/'.$invoiceId.'/payments', [
                'account_id' => $account->id,
                'amount' => '100.00',
                'paid_at' => '2026-11-18',
                'idempotency_key' => 'purchase-cancel-paid-invoice-payment',
            ])->assertCreated();
            $paymentId = (int) $payment->json('data.id');

            $this->postJson('/api/purchases/'.$purchase->id.'/cancel', [
                'idempotency_key' => 'purchase-cancel-paid-purchase',
            ])->assertUnprocessable()->assertJsonValidationErrors('financial');

            $this->postJson('/api/invoices/'.$invoiceId.'/payments/'.$paymentId.'/reversal', [
                'idempotency_key' => 'purchase-cancel-reverse-payment',
            ])->assertOk()->assertJsonPath('data.reversed_allocations', 1);

            $this->postJson('/api/purchases/'.$purchase->id.'/cancel', [
                'idempotency_key' => 'purchase-cancel-after-payment-reversal',
            ])->assertCreated()->assertJsonPath('data.operation_type', 'PURCHASE_REVERSAL');

            $this->assertDatabaseCount('operations', 4);
            $this->assertDatabaseCount('financial_entries', 5);
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function user_cannot_cancel_another_users_purchase(): void
    {
        CarbonImmutable::setTestNow('2026-11-18 12:00:00');

        try {
            $owner = User::factory()->create();
            $card = $this->card($owner->id);
            Sanctum::actingAs($owner);
            $purchase = $this->createPurchase($owner->id, $card->id, '25.00', 1);

            $other = User::factory()->create();
            Sanctum::actingAs($other);

            $this->postJson('/api/purchases/'.$purchase->id.'/cancel', [
                'idempotency_key' => 'purchase-cancel-foreign',
            ])->assertForbidden();

            $this->assertDatabaseCount('operations', 1);
            $this->assertDatabaseCount('financial_entries', 1);
        } finally {
            CarbonImmutable::setTestNow();
        }
    }

    private function createPurchase(int $userId, int $cardId, string $amount, int $installments): Operation
    {
        $response = $this->postJson('/api/purchases', [
            'card_id' => $cardId,
            'amount' => $amount,
            'purchased_at' => '2026-11-18',
            'installments_count' => $installments,
            'category_id' => $this->category($userId)->id,
        ])->assertCreated();

        return Operation::query()->findOrFail((int) $response->json('data.id'));
    }

    private function card(int $userId): Card
    {
        return Card::query()->create([
            'user_id' => $userId,
            'name' => 'Cartão cancelamento',
            'credit_limit' => '5000.0000',
            'closing_day' => 20,
            'due_day' => 5,
            'status' => 'ACTIVE',
        ]);
    }

    private function category(int $userId): Category
    {
        return Category::query()->create([
            'user_id' => $userId,
            'name' => 'Categoria cancelamento',
            'nature' => 'EXPENSE',
            'status' => 'ACTIVE',
        ]);
    }
}
