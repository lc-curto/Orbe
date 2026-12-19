<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Category;
use App\Models\FinancialAccount;
use App\Models\Installment;
use App\Models\Operation;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

final class InstallmentPlanApiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-07 12:00:00');
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    #[Test]
    public function creating_a_plan_generates_exact_individual_pending_expenses(): void
    {
        $user = User::factory()->create();
        $category = $this->expenseCategory($user);
        $account = $this->account($user);
        Sanctum::actingAs($user);

        $response = $this->postJson('/api/installment-plans', [
            'total_amount' => '100.00',
            'installments_count' => 3,
            'first_due_at' => '2026-12-15',
            'incurred_at' => '2026-12-07',
            'category_id' => $category->id,
            'description' => 'Computador',
            'first_installment_paid' => false,
            'idempotency_key' => 'plan-create-001',
        ])->assertCreated();

        $planId = $response->json('data.id');
        // Keep the existing write-response contract for pages that consume the plan API.
        $response->assertJsonCount(3, 'data.installments');
        $this->assertDatabaseHas('installment_plans', [
            'id' => $planId,
            'total_amount' => '100.00',
            'installments_count' => 3,
            'incurred_at' => '2026-12-07',
            'due_day' => 15,
            'state' => 'ACTIVE',
        ]);
        $this->assertDatabaseCount('installments', 3);
        $this->assertDatabaseCount('operations', 3);
        $this->assertDatabaseCount('financial_entries', 0);

        $installments = Installment::query()->where('installment_plan_id', $planId)->orderBy('sequence')->get();
        $this->assertSame(['33.3400', '33.3300', '33.3300'], $installments->pluck('amount')->all());
        $this->assertSame(['2026-12-15', '2027-01-15', '2027-02-15'], $installments->map(fn (Installment $item) => $item->due_at->toDateString())->all());
        $this->postJson('/api/operations/'.$installments[0]->operation_id.'/confirm', [
            'account_id' => $account->id,
            'effective_at' => '2026-12-07',
        ])->assertUnprocessable();
        $this->assertDatabaseHas('operations', ['id' => $installments[0]->operation_id, 'state' => 'PENDING']);

        $this->getJson('/api/operations/page?month=2026-12&page=1&per_page=25')
            ->assertOk()
            ->assertJsonCount(1, 'data.items')
            ->assertJsonPath('data.items.0.operation_type', 'EXPENSE')
            ->assertJsonPath('data.items.0.state', 'PENDING')
            ->assertJsonPath('data.items.0.installment.sequence', 1)
            ->assertJsonPath('data.items.0.installment.plan.installments_count', 3)
            ->assertJsonPath('data.items.0.installment.plan.incurred_at', '2026-12-07');

        $this->getJson('/api/operations')
            ->assertOk()
            ->assertJsonPath('data.0.installment.sequence', 1)
            ->assertJsonPath('data.0.installment.plan.installments_count', 3)
            ->assertJsonPath('data.0.installment.plan.incurred_at', '2026-12-07');

        $this->getJson('/api/operations/page?month=2026-12&type=INSTALLMENT&page=1&per_page=25')
            ->assertOk()
            ->assertJsonCount(1, 'data.items');

        $this->getJson('/api/operations/page?month=2026-12&type=EXPENSE&page=1&per_page=25')
            ->assertOk()
            ->assertJsonCount(0, 'data.items');

        $this->getJson('/api/financial-route?month=2026-12&months=3')
            ->assertOk()
            ->assertJsonPath('data.months.0.days.14.expenses', '33.3400')
            ->assertJsonPath('data.operations.0.installment.sequence', 1)
            ->assertJsonPath('data.operations.0.installment.plan.installments_count', 3)
            ->assertJsonPath('data.operations.0.installment.plan.incurred_at', '2026-12-07');
    }

    #[Test]
    public function creation_rejects_totals_that_cannot_provide_one_cent_per_installment(): void
    {
        $user = User::factory()->create();
        $category = $this->expenseCategory($user);
        Sanctum::actingAs($user);

        $this->postJson('/api/installment-plans', [
            'total_amount' => '0.01',
            'installments_count' => 2,
            'first_due_at' => '2026-12-15',
            'incurred_at' => '2026-12-07',
            'category_id' => $category->id,
            'first_installment_paid' => false,
            'idempotency_key' => 'plan-minimum-amount-001',
        ])->assertUnprocessable();

        $this->assertDatabaseCount('installment_plans', 0);
        $this->assertDatabaseCount('installments', 0);
    }

    #[Test]
    public function creation_can_register_the_first_installment_as_already_paid(): void
    {
        $user = User::factory()->create();
        $category = $this->expenseCategory($user);
        $account = $this->account($user);
        Sanctum::actingAs($user);

        $this->postJson('/api/installment-plans', [
            'total_amount' => '90.00',
            'installments_count' => 3,
            'first_due_at' => '2026-12-01',
            'incurred_at' => '2026-11-25',
            'category_id' => $category->id,
            'description' => 'Mobiliário',
            'first_installment_paid' => true,
            'account_id' => $account->id,
            'paid_at' => '2026-12-05',
            'idempotency_key' => 'plan-create-paid-001',
        ])->assertCreated();

        $this->assertDatabaseCount('installments', 3);
        $this->assertDatabaseHas('installments', ['sequence' => 1, 'state' => 'PAID']);
        $this->assertDatabaseHas('installments', ['sequence' => 2, 'state' => 'PENDING']);
        $this->assertDatabaseCount('financial_entries', 1);
        $this->assertDatabaseHas('financial_entries', [
            'account_id' => $account->id,
            'effect' => 'DECREASE',
            'amount' => '30.0000',
            'state' => 'REALIZED',
        ]);
        $firstInstallment = Installment::query()->where('sequence', 1)->firstOrFail();
        $firstOperation = Operation::query()->findOrFail($firstInstallment->operation_id);
        $this->assertSame('2026-12-05', $firstOperation->transaction_at?->toDateString());
        $this->assertNull($firstOperation->planned_at);
    }

    #[Test]
    public function paying_an_installment_updates_its_existing_operation_and_account_entry(): void
    {
        $user = User::factory()->create();
        $category = $this->expenseCategory($user);
        $account = $this->account($user);
        Sanctum::actingAs($user);

        $created = $this->createPlan($category, '120.00', 3, 'pay-plan-001');
        $installmentId = Installment::query()->where('installment_plan_id', $created->json('data.id'))->where('sequence', 1)->value('id');
        $operationId = Installment::query()->findOrFail($installmentId)->operation_id;

        $this->postJson('/api/installments/'.$installmentId.'/pay', [
            'account_id' => $account->id,
            'paid_at' => '2026-12-06',
            'idempotency_key' => 'installment-pay-before-expense',
        ])->assertUnprocessable();
        $this->assertDatabaseHas('operations', ['id' => $operationId, 'state' => 'PENDING']);

        $this->postJson('/api/installments/'.$installmentId.'/pay', [
            'account_id' => $account->id,
            'paid_at' => '2026-12-07',
            'idempotency_key' => 'installment-pay-001',
        ])->assertOk()->assertJsonPath('data.state', 'PAID');

        $this->assertDatabaseHas('operations', ['id' => $operationId, 'state' => 'REALIZED', 'account_id' => $account->id]);
        $this->assertDatabaseCount('financial_entries', 1);
        $this->assertDatabaseHas('financial_entries', ['operation_id' => $operationId, 'account_id' => $account->id, 'effect' => 'DECREASE']);
        $paidOperation = Operation::query()->findOrFail($operationId);
        $this->assertSame('2026-12-07', $paidOperation->transaction_at?->toDateString());
        $this->assertNull($paidOperation->planned_at);
    }

    #[Test]
    public function reversing_the_final_installment_payment_restores_one_pending_movement_and_keeps_the_original_auditable(): void
    {
        $user = User::factory()->create();
        $category = $this->expenseCategory($user);
        $account = $this->account($user);
        Sanctum::actingAs($user);

        $created = $this->createPlan($category, '120.00', 3, 'reverse-plan-001');
        $installments = Installment::query()->where('installment_plan_id', $created->json('data.id'))->orderBy('sequence')->get();

        foreach ($installments as $index => $item) {
            $this->postJson('/api/installments/'.$item->id.'/pay', [
                'account_id' => $account->id,
                'paid_at' => '2026-12-07',
                'idempotency_key' => 'installment-pay-reverse-final-'.($index + 1),
            ])->assertOk();
        }

        $installment = $installments->last()->fresh();
        $originalOperationId = $installment->operation_id;

        $this->postJson('/api/installments/'.$installment->id.'/reverse-payment', [
            'idempotency_key' => 'installment-reverse-001',
        ])->assertOk()->assertJsonPath('data.state', 'PENDING');

        $installment->refresh();
        $this->assertNotSame($originalOperationId, $installment->operation_id);
        $this->assertDatabaseHas('operations', ['id' => $originalOperationId, 'state' => 'SUPERSEDED']);
        $this->assertDatabaseHas('financial_entries', ['operation_id' => $originalOperationId, 'state' => 'CANCELLED']);
        $this->assertDatabaseHas('operations', ['id' => $installment->operation_id, 'state' => 'PENDING']);
        $this->assertDatabaseCount('financial_entries', 3);
        $this->assertDatabaseHas('installment_plans', ['id' => $installment->installment_plan_id, 'state' => 'ACTIVE']);

        $page = $this->getJson('/api/operations/page?page=1&per_page=25')
            ->assertOk()
            ->assertJsonCount(3, 'data.items')
            ->json('data.items');
        $reopened = collect($page)->firstWhere('id', $installment->operation_id);
        $this->assertNotNull($reopened);
        $this->assertSame('PENDING', $reopened['state']);
        $this->assertSame(3, $reopened['installment']['sequence']);
    }

    #[Test]
    public function reversing_a_non_final_or_not_completed_installment_is_rejected(): void
    {
        $user = User::factory()->create();
        $category = $this->expenseCategory($user);
        $account = $this->account($user);
        Sanctum::actingAs($user);

        $created = $this->createPlan($category, '120.00', 3, 'reverse-non-final-plan-001');
        $installment = Installment::query()
            ->where('installment_plan_id', $created->json('data.id'))
            ->where('sequence', 1)
            ->firstOrFail();

        $this->postJson('/api/installments/'.$installment->id.'/pay', [
            'account_id' => $account->id,
            'paid_at' => '2026-12-07',
            'idempotency_key' => 'reverse-non-final-pay-001',
        ])->assertOk();

        $this->postJson('/api/installments/'.$installment->id.'/reverse-payment', [
            'idempotency_key' => 'reverse-non-final-action-001',
        ])->assertUnprocessable()->assertJsonValidationErrors('financial');

        $this->assertDatabaseHas('installments', ['id' => $installment->id, 'state' => 'PAID']);
        $this->assertDatabaseHas('operations', ['id' => $installment->operation_id, 'state' => 'REALIZED']);
        $this->assertDatabaseHas('financial_entries', ['operation_id' => $installment->operation_id, 'state' => 'REALIZED']);
        $this->assertDatabaseMissing('operations', ['source_operation_id' => $installment->operation_id]);
    }

    #[Test]
    public function plan_detail_returns_state_aggregates_without_loading_every_installment(): void
    {
        $user = User::factory()->create();
        $category = $this->expenseCategory($user);
        $account = $this->account($user);
        Sanctum::actingAs($user);

        $created = $this->postJson('/api/installment-plans', [
            'total_amount' => '120.00',
            'installments_count' => 3,
            'first_due_at' => '2026-12-15',
            'incurred_at' => '2026-12-07',
            'category_id' => $category->id,
            'first_installment_paid' => true,
            'account_id' => $account->id,
            'paid_at' => '2026-12-07',
            'idempotency_key' => 'plan-summary-001',
        ])->assertCreated();

        $planId = (int) $created->json('data.id');

        $this->getJson('/api/installment-plans/'.$planId)
            ->assertOk()
            ->assertJsonPath('data.paid_installments_count', 1)
            ->assertJsonPath('data.pending_installments_count', 2)
            ->assertJsonPath('data.cancelled_installments_count', 0)
            ->assertJsonPath('data.paid_installments_amount', '40.0000')
            ->assertJsonPath('data.pending_installments_amount', '80.0000')
            ->assertJsonMissingPath('data.installments');

        $this->getJson('/api/installment-plans/'.$planId.'/installments?state=PENDING&page=1&per_page=1')
            ->assertOk()
            ->assertJsonCount(1, 'data.items')
            ->assertJsonPath('data.meta.total', 2)
            ->assertJsonPath('data.meta.last_page', 2);
    }

    #[Test]
    public function the_same_idempotency_key_with_a_different_payload_is_rejected(): void
    {
        $user = User::factory()->create();
        $category = $this->expenseCategory($user);
        Sanctum::actingAs($user);

        $payload = [
            'total_amount' => '100.00',
            'installments_count' => 2,
            'first_due_at' => '2026-12-15',
            'incurred_at' => '2026-12-07',
            'category_id' => $category->id,
            'first_installment_paid' => false,
            'idempotency_key' => 'plan-idempotency-001',
        ];
        $this->postJson('/api/installment-plans', $payload)->assertCreated()->assertJsonCount(2, 'data.installments');
        $retry = $this->postJson('/api/installment-plans', $payload)->assertCreated();
        $retry->assertJsonCount(2, 'data.installments');
        $payload['total_amount'] = '200.0000';
        $this->postJson('/api/installment-plans', $payload)->assertUnprocessable();

        $this->assertDatabaseCount('installment_plans', 1);
        $this->assertDatabaseCount('installments', 2);
    }

    #[Test]
    public function changing_future_amount_without_changing_next_date_preserves_original_monthly_anchor(): void
    {
        $user = User::factory()->create();
        $category = $this->expenseCategory($user);
        $account = $this->account($user);
        Sanctum::actingAs($user);

        $created = $this->postJson('/api/installment-plans', [
            'total_amount' => '90.00',
            'installments_count' => 3,
            'first_due_at' => '2027-01-31',
            'incurred_at' => '2026-12-01',
            'category_id' => $category->id,
            'description' => 'Compra com primeiro pagamento antecipado',
            'first_installment_paid' => true,
            'account_id' => $account->id,
            'paid_at' => '2026-12-07',
            'idempotency_key' => 'plan-anchor-create-001',
        ])->assertCreated();

        $planId = $created->json('data.id');
        $installments = Installment::query()->where('installment_plan_id', $planId)->orderBy('sequence')->get();
        $this->assertSame(['2027-01-31', '2027-02-28', '2027-03-31'], $installments->map(fn (Installment $item) => $item->due_at->toDateString())->all());

        $this->patchJson('/api/installment-plans/'.$planId, [
            'remaining_amount' => '80.00',
            'next_due_at' => '2027-02-28',
            'idempotency_key' => 'plan-anchor-update-001',
        ])->assertOk();

        $this->assertDatabaseHas('installments', ['id' => $installments[1]->id, 'amount' => '40.0000', 'due_at' => '2027-02-28']);
        $this->assertDatabaseHas('installments', ['id' => $installments[2]->id, 'amount' => '40.0000', 'due_at' => '2027-03-31']);
        $this->assertDatabaseHas('installment_plans', ['id' => $planId, 'due_day' => 31, 'total_amount' => '110.0000']);
    }

    #[Test]
    public function updating_a_plan_changes_all_pending_installments_and_keeps_paid_history_immutable(): void
    {
        $user = User::factory()->create();
        $category = $this->expenseCategory($user);
        $account = $this->account($user);
        Sanctum::actingAs($user);

        $created = $this->postJson('/api/installment-plans', [
            'total_amount' => '100.00',
            'installments_count' => 5,
            'first_due_at' => '2026-10-31',
            'incurred_at' => '2026-10-01',
            'category_id' => $category->id,
            'description' => 'Equipamento',
            'first_installment_paid' => true,
            'account_id' => $account->id,
            'paid_at' => '2026-10-31',
            'idempotency_key' => 'plan-update-create-001',
        ])->assertCreated();

        $planId = $created->json('data.id');
        $installments = Installment::query()->where('installment_plan_id', $planId)->orderBy('sequence')->get();
        $paidId = $installments[0]->id;
        $overdueId = $installments[1]->id;
        $futureOneId = $installments[2]->id;
        $futureTwoId = $installments[3]->id;
        $futureThreeId = $installments[4]->id;

        $payload = [
            'remaining_amount' => '90.00',
            'next_due_at' => '2027-01-31',
            'idempotency_key' => 'plan-update-001',
        ];

        $this->patchJson('/api/installment-plans/'.$planId, $payload)
            ->assertOk()
            ->assertJsonPath('data.total_amount', '110.0000')
            ->assertJsonPath('data.installments_count', 5)
            ->assertJsonCount(5, 'data.installments')
            ->assertJsonCount(4, 'data.changes.items');

        $this->assertDatabaseHas('installments', ['id' => $paidId, 'amount' => '20.0000', 'state' => 'PAID', 'due_at' => '2026-10-31']);
        $this->assertDatabaseHas('installments', ['id' => $overdueId, 'amount' => '22.5000', 'state' => 'PENDING', 'due_at' => '2027-01-31']);
        $this->assertDatabaseHas('installments', ['id' => $futureOneId, 'amount' => '22.5000', 'state' => 'PENDING', 'due_at' => '2027-02-28']);
        $this->assertDatabaseHas('installments', ['id' => $futureTwoId, 'amount' => '22.5000', 'state' => 'PENDING', 'due_at' => '2027-03-31']);
        $this->assertDatabaseHas('installments', ['id' => $futureThreeId, 'amount' => '22.5000', 'state' => 'PENDING', 'due_at' => '2027-04-30']);
        $this->assertDatabaseHas('operations', ['id' => $installments[1]->operation_id, 'amount' => '22.5000', 'planned_at' => '2027-01-31 00:00:00']);
        $this->assertDatabaseHas('operations', ['id' => $installments[2]->operation_id, 'amount' => '22.5000', 'planned_at' => '2027-02-28 00:00:00']);
        $this->assertDatabaseCount('installment_plan_changes', 1);
        $this->assertDatabaseCount('installment_plan_change_items', 4);

        // Financial Route consumes the same pending operations. Replanning must remove
        // overdue obligations from its read model and publish the new monthly projection.
        $route = $this->getJson('/api/financial-route?month=2026-12&months=5')
            ->assertOk()
            ->json('data');
        $this->assertCount(0, $route['overdue_items']);
        $january = collect($route['months'])->firstWhere('month', '2027-01');
        $this->assertNotNull($january);
        $this->assertSame('22.5000', $january['totals']['expenses']);
        $this->assertContains($installments[1]->operation_id, $january['days'][30]['operation_ids']);

        $this->patchJson('/api/installment-plans/'.$planId, $payload)->assertOk();
        $this->assertDatabaseCount('installment_plan_changes', 1);
        $payload['remaining_amount'] = '95.00';
        $this->patchJson('/api/installment-plans/'.$planId, $payload)->assertUnprocessable();
        $this->assertDatabaseCount('installment_plan_changes', 1);
    }

    #[Test]
    public function pending_installment_can_be_cancelled_and_is_removed_from_the_plan_total_without_deleting_history(): void
    {
        $user = User::factory()->create();
        $category = $this->expenseCategory($user);
        Sanctum::actingAs($user);

        $created = $this->createPlan($category, '120.00', 3, 'cancel-installment-plan-001');
        $planId = (int) $created->json('data.id');
        $installments = Installment::query()->where('installment_plan_id', $planId)->orderBy('sequence')->get();
        $cancelled = $installments[1];
        $operationId = (int) $cancelled->operation_id;

        $this->postJson('/api/installments/'.$cancelled->id.'/cancel')
            ->assertOk()
            ->assertJsonPath('data.state', 'CANCELLED')
            ->assertJsonPath('data.plan.total_amount', '80.0000');

        $this->postJson('/api/installments/'.$cancelled->id.'/cancel')
            ->assertOk()
            ->assertJsonPath('data.state', 'CANCELLED')
            ->assertJsonPath('data.plan.total_amount', '80.0000');

        $this->assertDatabaseHas('installments', ['id' => $cancelled->id, 'state' => 'CANCELLED']);
        $this->assertDatabaseHas('operations', ['id' => $operationId, 'state' => 'CANCELLED']);
        $this->assertDatabaseHas('installment_plans', ['id' => $planId, 'total_amount' => '80.0000', 'state' => 'ACTIVE']);
        $this->assertDatabaseCount('installments', 3);
        $this->assertDatabaseCount('financial_entries', 0);

        $this->patchJson('/api/installment-plans/'.$planId, [
            'remaining_amount' => '60.00',
            'next_due_at' => '2027-01-15',
            'idempotency_key' => 'cancelled-installment-plan-replan-001',
        ])->assertOk()->assertJsonPath('data.total_amount', '60.0000');

        $this->assertDatabaseHas('installment_plans', ['id' => $planId, 'total_amount' => '60.0000']);
        $this->assertDatabaseHas('installments', ['id' => $cancelled->id, 'state' => 'CANCELLED', 'amount' => '40.0000']);
    }

    private function createPlan(Category $category, string $amount, int $count, string $key)
    {
        return $this->postJson('/api/installment-plans', [
            'total_amount' => $amount,
            'installments_count' => $count,
            'first_due_at' => '2026-12-15',
            'incurred_at' => '2026-12-07',
            'category_id' => $category->id,
            'first_installment_paid' => false,
            'idempotency_key' => $key,
        ])->assertCreated();
    }

    private function expenseCategory(User $user): Category
    {
        return Category::query()->create([
            'user_id' => $user->id,
            'name' => 'Casa',
            'nature' => 'EXPENSE',
            'status' => 'ACTIVE',
        ]);
    }

    private function account(User $user): FinancialAccount
    {
        return FinancialAccount::query()->create([
            'user_id' => $user->id,
            'name' => 'Conta principal',
            'account_type' => 'BANK',
            'status' => 'ACTIVE',
        ]);
    }
}
