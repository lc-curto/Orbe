<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Category;
use App\Models\FinancialAccount;
use App\Models\FinancialEntry;
use App\Models\Operation;
use App\Models\TransferLeg;
use App\Models\User;
use Database\Seeders\QaFinancialDataSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

final class BasicOperationsApiTest extends TestCase
{
    use RefreshDatabase;

    #[Test]
    public function unused_categories_can_be_edited_and_deleted(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $this->postJson('/api/categories', ['name' => 'Casa', 'nature' => 'EXPENSE'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['classification']);

        $category = $this->postJson('/api/categories', [
            'name' => 'Casa',
            'nature' => 'EXPENSE',
            'classification' => 'FIXED',
        ])->assertCreated()
            ->assertJsonPath('data.classification', 'FIXED')
            ->assertJsonPath('data.is_system', false)
            ->json('data');

        $this->patchJson('/api/categories/'.$category['id'], [
            'name' => 'Habitação',
            'classification' => 'VARIABLE',
        ])->assertOk()
            ->assertJsonPath('data.name', 'Habitação')
            ->assertJsonPath('data.classification', 'VARIABLE');

        $this->deleteJson('/api/categories/'.$category['id'])
            ->assertOk()
            ->assertJsonPath('data.status', 'DELETED')
            ->assertJsonPath('data.action', 'DELETED');

        $this->assertDatabaseMissing('categories', ['id' => $category['id']]);
    }

    #[Test]
    public function used_categories_cannot_be_edited_or_deleted_and_are_archived(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);
        $account = FinancialAccount::query()->create([
            'user_id' => $user->id, 'name' => 'Conta principal', 'account_type' => 'BANK', 'status' => 'ACTIVE',
        ]);
        $category = Category::query()->create([
            'user_id' => $user->id, 'name' => 'Habitação', 'nature' => 'EXPENSE',
            'classification' => 'FIXED', 'is_system' => true, 'status' => 'ACTIVE',
        ]);
        $this->postJson('/api/expenses', [
            'amount' => '100.0000', 'account_id' => $account->id, 'category_id' => $category->id,
            'state' => 'REALIZED', 'effective_at' => now()->toDateString(),
        ])->assertCreated();

        $this->getJson('/api/categories')->assertOk()
            ->assertJsonPath('data.0.operations_count', 1)
            ->assertJsonPath('data.0.recurrence_schedules_count', 0);

        $this->patchJson('/api/categories/'.$category->id, ['name' => 'Nova habitação'])->assertStatus(409);
        $this->deleteJson('/api/categories/'.$category->id)
            ->assertOk()
            ->assertJsonPath('data.status', 'ARCHIVED')
            ->assertJsonPath('data.action', 'ARCHIVED');

        $this->assertDatabaseHas('categories', ['id' => $category->id, 'name' => 'Habitação', 'status' => 'ARCHIVED']);
        $this->getJson('/api/categories')->assertOk()->assertJsonMissing(['id' => $category->id]);
        $this->getJson('/api/categories?include_archived=true')->assertOk()
            ->assertJsonFragment(['id' => $category->id, 'status' => 'ARCHIVED']);
    }

    #[Test]
    public function unused_default_categories_can_be_deleted_without_being_recreated_on_login(): void
    {
        $user = User::factory()->create();
        $category = Category::query()->create([
            'user_id' => $user->id, 'name' => 'Salário', 'nature' => 'INCOME',
            'classification' => 'FIXED', 'is_system' => true, 'system_key' => 'income_salary', 'status' => 'ACTIVE',
        ]);
        Sanctum::actingAs($user);

        $this->deleteJson('/api/categories/'.$category->id)
            ->assertOk()
            ->assertJsonPath('data.status', 'DELETED');

        $this->getJson('/api/auth/me')->assertOk();
        $this->assertDatabaseHas('categories', ['id' => $category->id, 'status' => 'DELETED']);
        self::assertSame(1, Category::query()->where('user_id', $user->id)->where('system_key', 'income_salary')->count());
    }

    #[Test]
    public function user_can_create_account_category_and_realized_expense(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);
        $account = $this->postJson('/api/accounts', ['name' => 'Conta principal', 'account_type' => 'BANK'])->assertCreated()->json('data');
        $category = $this->postJson('/api/categories', ['name' => 'Casa', 'nature' => 'EXPENSE', 'classification' => 'FIXED'])->assertCreated()->json('data');
        $response = $this->postJson('/api/expenses', [
            'amount' => '12.5000', 'account_id' => $account['id'], 'category_id' => $category['id'],
            'state' => 'REALIZED', 'effective_at' => '2026-11-24 10:00:00', 'idempotency_key' => 'expense-001',
        ]);
        $response->assertCreated()->assertJsonPath('data.operation_type', 'EXPENSE')->assertJsonCount(1, 'data.entries');
        $this->assertDatabaseHas('financial_entries', ['account_id' => $account['id'], 'effect' => 'DECREASE', 'amount' => '12.5000']);
    }

    #[Test]
    public function account_read_model_calculates_current_balance_from_realized_entries_only(): void
    {
        $user = User::factory()->create();
        $account = FinancialAccount::query()->create([
            'user_id' => $user->id, 'name' => 'Conta principal', 'account_type' => 'BANK', 'status' => 'ACTIVE',
        ]);

        $today = now()->startOfDay();
        $entries = [
            ['ACCOUNT_OPENING_BALANCE', '1200.0000', 'INCREASE', $today->copy()->subDays(20)->setTime(9, 0)->toDateTimeString()],
            ['INCOME', '1800.0000', 'INCREASE', $today->copy()->subDays(10)->setTime(10, 0)->toDateTimeString()],
            ['EXPENSE', '45.0000', 'DECREASE', $today->copy()->subDays(3)->setTime(16, 0)->toDateTimeString()],
            ['INCOME', '500.0000', 'INCREASE', $today->copy()->addDays(10)->setTime(9, 0)->toDateTimeString()],
        ];

        foreach ($entries as [$type, $amount, $effect, $date]) {
            $operation = Operation::query()->create([
                'user_id' => $user->id,
                'operation_type' => $type,
                'state' => 'REALIZED',
                'amount' => $amount,
                'effective_at' => $date,
            ]);
            FinancialEntry::query()->create([
                'user_id' => $user->id,
                'operation_id' => $operation->id,
                'account_id' => $account->id,
                'amount' => $amount,
                'effect' => $effect,
                'state' => 'REALIZED',
                'effective_at' => $date,
            ]);
        }

        Operation::query()->create([
            'user_id' => $user->id,
            'operation_type' => 'EXPENSE',
            'state' => 'PENDING',
            'amount' => '300.0000',
            'planned_at' => $today->copy()->addDays(5),
        ]);

        Sanctum::actingAs($user);
        $this->getJson('/api/accounts')
            ->assertOk()
            ->assertJsonPath('data.0.current_balance', '2955.0000')
            ->assertJsonPath('meta.total_current_balance', '2955.0000')
            ->assertJsonPath('meta.balance_available', true);
    }

    #[Test]
    public function qa_seeder_creates_and_resets_pending_confirmation_fixtures_safely(): void
    {
        $this->seed(QaFinancialDataSeeder::class);
        $user = User::query()->where('email', 'test@example.com')->firstOrFail();
        $account = FinancialAccount::query()->where('user_id', $user->id)->where('name', 'QA — Conta Banco')->firstOrFail();

        foreach (['qa:pending:confirm-expense', 'qa:pending:confirm-income'] as $key) {
            $operation = Operation::query()
                ->where('user_id', $user->id)
                ->where('idempotency_key', $key)
                ->firstOrFail();

            $this->assertSame('PENDING', $operation->state);
            $this->assertNull($operation->account_id);
            $this->assertDatabaseMissing('financial_entries', ['operation_id' => $operation->id]);
        }

        $expense = Operation::query()->where('user_id', $user->id)->where('idempotency_key', 'qa:pending:confirm-expense')->firstOrFail();
        $expense->update(['state' => 'REALIZED', 'account_id' => $account->id, 'effective_at' => now()]);
        FinancialEntry::query()->create([
            'user_id' => $user->id, 'operation_id' => $expense->id, 'account_id' => $account->id,
            'amount' => $expense->amount, 'effect' => 'DECREASE', 'state' => 'REALIZED', 'effective_at' => now(),
        ]);

        $this->seed(QaFinancialDataSeeder::class);
        $expense->refresh();
        $this->assertSame('PENDING', $expense->state);
        $this->assertNull($expense->account_id);
        $this->assertDatabaseMissing('financial_entries', ['operation_id' => $expense->id]);
    }

    #[Test]
    public function pending_income_has_no_destination_or_entry_until_explicit_confirmation(): void
    {
        $user = User::factory()->create();
        $account = FinancialAccount::query()->create(['user_id' => $user->id, 'name' => 'Conta', 'account_type' => 'BANK', 'status' => 'ACTIVE']);
        $category = Category::query()->create(['user_id' => $user->id, 'name' => 'Salário', 'nature' => 'INCOME', 'status' => 'ACTIVE']);
        Sanctum::actingAs($user);
        $pending = $this->postJson('/api/incomes', ['amount' => '1000.0000', 'category_id' => $category->id, 'state' => 'PENDING', 'planned_at' => '2026-12-01 09:00:00'])
            ->assertCreated()->assertJsonPath('data.account_id', null)->assertJsonCount(0, 'data.entries');
        $this->assertDatabaseCount('financial_entries', 0);
        $this->postJson('/api/operations/'.$pending->json('data.id').'/confirm', ['account_id' => $account->id, 'effective_at' => now()->toDateString()])->assertOk();
        $this->assertDatabaseCount('financial_entries', 1);
        $this->assertDatabaseHas('financial_entries', ['account_id' => $account->id, 'effect' => 'INCREASE', 'state' => 'REALIZED']);
    }

    #[Test]
    public function pending_expense_persists_planned_account_and_transaction_date_without_realized_effect(): void
    {
        $user = User::factory()->create();
        $plannedAccount = FinancialAccount::query()->create(['user_id' => $user->id, 'name' => 'Conta prevista', 'account_type' => 'BANK', 'status' => 'ACTIVE']);
        $effectiveAccount = FinancialAccount::query()->create(['user_id' => $user->id, 'name' => 'Conta efetiva', 'account_type' => 'CASH', 'status' => 'ACTIVE']);
        $category = Category::query()->create(['user_id' => $user->id, 'name' => 'Casa', 'nature' => 'EXPENSE', 'status' => 'ACTIVE']);
        Sanctum::actingAs($user);

        $pending = $this->postJson('/api/expenses', [
            'amount' => '125.7500',
            'category_id' => $category->id,
            'state' => 'PENDING',
            'planned_at' => '2026-12-10 09:00:00',
            'planned_account_id' => $plannedAccount->id,
            'transaction_at' => '2026-12-08 12:00:00',
            'idempotency_key' => 'qa-planned-expense-001',
        ])->assertCreated()
            ->assertJsonPath('data.account_id', null)
            ->assertJsonPath('data.planned_account_id', $plannedAccount->id)
            ->assertJsonPath('data.planned_account.id', $plannedAccount->id)
            ->assertJsonPath('data.transaction_at', '2026-12-08T12:00:00.000000Z')
            ->assertJsonCount(0, 'data.entries');

        $operationId = $pending->json('data.id');
        $this->getJson('/api/operations')->assertOk()->assertJsonPath('data.0.planned_account.id', $plannedAccount->id);
        $this->assertDatabaseHas('operations', [
            'id' => $operationId,
            'account_id' => null,
            'planned_account_id' => $plannedAccount->id,
            'transaction_at' => '2026-12-08 12:00:00',
            'state' => 'PENDING',
        ]);
        $this->assertDatabaseCount('financial_entries', 0);
        foreach ($this->getJson('/api/accounts')->assertOk()->json('data') as $accountPayload) {
            $this->assertSame('0.0000', $accountPayload['current_balance']);
        }

        $this->postJson('/api/operations/'.$operationId.'/confirm', [
            'account_id' => $effectiveAccount->id,
            'effective_at' => now()->toDateString(),
        ])->assertOk()->assertJsonPath('data.account_id', $effectiveAccount->id)
            ->assertJsonPath('data.planned_account_id', $plannedAccount->id);

        $this->assertDatabaseHas('operations', [
            'id' => $operationId,
            'account_id' => $effectiveAccount->id,
            'planned_account_id' => $plannedAccount->id,
            'transaction_at' => '2026-12-08 12:00:00',
            'state' => 'REALIZED',
        ]);
        $this->assertDatabaseCount('financial_entries', 1);
    }

    #[Test]
    public function planned_account_must_be_active_and_owned_and_is_only_valid_for_pending_expense(): void
    {
        $user = User::factory()->create();
        $inactive = FinancialAccount::query()->create(['user_id' => $user->id, 'name' => 'Conta encerrada', 'account_type' => 'BANK', 'status' => 'CLOSED']);
        $other = User::factory()->create();
        $foreign = FinancialAccount::query()->create(['user_id' => $other->id, 'name' => 'Conta alheia', 'account_type' => 'BANK', 'status' => 'ACTIVE']);
        $expenseCategory = Category::query()->create(['user_id' => $user->id, 'name' => 'Casa', 'nature' => 'EXPENSE', 'status' => 'ACTIVE']);
        $incomeCategory = Category::query()->create(['user_id' => $user->id, 'name' => 'Salário', 'nature' => 'INCOME', 'status' => 'ACTIVE']);
        Sanctum::actingAs($user);

        foreach ([$inactive->id, $foreign->id] as $accountId) {
            $this->postJson('/api/expenses', [
                'amount' => '10.0000', 'category_id' => $expenseCategory->id, 'state' => 'PENDING',
                'planned_at' => '2026-12-10', 'planned_account_id' => $accountId,
            ])->assertUnprocessable()->assertJsonValidationErrors('financial');
        }

        $this->postJson('/api/incomes', [
            'amount' => '10.0000', 'category_id' => $incomeCategory->id, 'state' => 'PENDING',
            'planned_at' => '2026-12-10', 'planned_account_id' => $inactive->id,
        ])->assertUnprocessable()->assertJsonValidationErrors('financial');

        $this->assertDatabaseCount('operations', 0);
        $this->assertDatabaseCount('financial_entries', 0);
    }

    #[Test]
    public function pending_expense_can_be_created_without_account_and_requires_account_when_confirmed(): void
    {
        $user = User::factory()->create();
        $account = FinancialAccount::query()->create(['user_id' => $user->id, 'name' => 'Conta', 'account_type' => 'BANK', 'status' => 'ACTIVE']);
        $category = Category::query()->create(['user_id' => $user->id, 'name' => 'Casa', 'nature' => 'EXPENSE', 'status' => 'ACTIVE']);
        Sanctum::actingAs($user);

        $pending = $this->postJson('/api/expenses', [
            'amount' => '50.0000', 'category_id' => $category->id, 'state' => 'PENDING',
            'planned_at' => '2026-12-02 10:00:00',
        ])->assertCreated()->assertJsonPath('data.account_id', null)->assertJsonCount(0, 'data.entries');

        $this->postJson('/api/operations/'.$pending->json('data.id').'/confirm', [
            'effective_at' => now()->toDateString(),
        ])->assertUnprocessable()->assertJsonValidationErrors('account_id');

        $other = User::factory()->create();
        $otherAccount = FinancialAccount::query()->create(['user_id' => $other->id, 'name' => 'Conta alheia', 'account_type' => 'BANK', 'status' => 'ACTIVE']);
        $this->postJson('/api/operations/'.$pending->json('data.id').'/confirm', [
            'account_id' => $otherAccount->id, 'effective_at' => now()->toDateString(),
        ])->assertUnprocessable()->assertJsonValidationErrors('financial');

        $this->assertDatabaseHas('operations', ['id' => $pending->json('data.id'), 'state' => 'PENDING', 'account_id' => null]);
        $this->assertDatabaseCount('financial_entries', 0);

        $this->postJson('/api/operations/'.$pending->json('data.id').'/confirm', [
            'account_id' => $account->id, 'effective_at' => now()->toDateString(),
        ])->assertOk()->assertJsonPath('data.account_id', $account->id);
        $this->assertDatabaseHas('financial_entries', ['operation_id' => $pending->json('data.id'), 'account_id' => $account->id, 'effect' => 'DECREASE', 'state' => 'REALIZED']);
    }

    #[Test]
    public function confirming_a_pending_operation_twice_does_not_create_duplicate_entries(): void
    {
        $user = User::factory()->create();
        $account = FinancialAccount::query()->create(['user_id' => $user->id, 'name' => 'Conta', 'account_type' => 'BANK', 'status' => 'ACTIVE']);
        $category = Category::query()->create(['user_id' => $user->id, 'name' => 'Casa', 'nature' => 'EXPENSE', 'status' => 'ACTIVE']);
        Sanctum::actingAs($user);

        $pending = $this->postJson('/api/expenses', [
            'amount' => '35.0000', 'category_id' => $category->id, 'state' => 'PENDING',
            'planned_at' => '2026-12-03 10:00:00',
        ])->assertCreated();

        $payload = ['account_id' => $account->id, 'effective_at' => now()->toDateString()];
        $this->postJson('/api/operations/'.$pending->json('data.id').'/confirm', $payload)->assertOk();
        $this->postJson('/api/operations/'.$pending->json('data.id').'/confirm', $payload)->assertUnprocessable();

        $this->assertDatabaseCount('financial_entries', 1);
        $this->assertDatabaseHas('operations', ['id' => $pending->json('data.id'), 'state' => 'REALIZED']);
    }

    #[Test]
    public function realized_expense_requires_account_before_creation(): void
    {
        $user = User::factory()->create();
        $category = Category::query()->create(['user_id' => $user->id, 'name' => 'Casa', 'nature' => 'EXPENSE', 'status' => 'ACTIVE']);
        Sanctum::actingAs($user);

        $this->postJson('/api/expenses', [
            'amount' => '50.0000', 'category_id' => $category->id, 'state' => 'REALIZED',
            'effective_at' => now()->toDateString(),
        ])->assertUnprocessable()->assertJsonValidationErrors('account_id');
        $this->assertDatabaseCount('operations', 0);
        $this->assertDatabaseCount('financial_entries', 0);
    }

    #[Test]
    public function account_and_category_are_isolated_by_user(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $account = FinancialAccount::query()->create(['user_id' => $other->id, 'name' => 'Privada', 'account_type' => 'BANK', 'status' => 'ACTIVE']);
        $category = Category::query()->create(['user_id' => $other->id, 'name' => 'Privada', 'nature' => 'EXPENSE', 'status' => 'ACTIVE']);
        Sanctum::actingAs($user);
        $this->postJson('/api/expenses', ['amount' => '10.0000', 'account_id' => $account->id, 'category_id' => $category->id, 'state' => 'REALIZED', 'effective_at' => '2026-11-24 10:00:00'])->assertStatus(422)->assertJsonValidationErrors('financial');
        $this->assertDatabaseCount('operations', 0);
    }

    #[Test]
    public function operations_read_model_includes_transfer_source_and_destination_accounts(): void
    {
        $user = User::factory()->create();
        $source = FinancialAccount::query()->create([
            'user_id' => $user->id, 'name' => 'Conta origem', 'account_type' => 'BANK', 'status' => 'ACTIVE',
        ]);
        $destination = FinancialAccount::query()->create([
            'user_id' => $user->id, 'name' => 'Conta destino', 'account_type' => 'BANK', 'status' => 'ACTIVE',
        ]);
        $operation = Operation::query()->create([
            'user_id' => $user->id, 'operation_type' => 'TRANSFER', 'state' => 'REALIZED',
            'amount' => '50.0000', 'description' => 'Transferência QA',
        ]);
        foreach ([['OUT', $source], ['IN', $destination]] as [$direction, $account]) {
            TransferLeg::query()->create([
                'user_id' => $user->id, 'operation_id' => $operation->id, 'account_id' => $account->id,
                'direction' => $direction, 'state' => 'REALIZED', 'amount' => '50.0000',
                'effective_at' => now(),
            ]);
        }

        Sanctum::actingAs($user);
        $this->getJson('/api/operations')
            ->assertOk()
            ->assertJsonFragment(['name' => 'Conta origem'])
            ->assertJsonFragment(['name' => 'Conta destino']);
    }

    #[Test]
    public function confirming_pending_expense_updates_account_balance_and_financial_route_for_effective_date(): void
    {
        $user = User::factory()->create();
        $account = FinancialAccount::query()->create([
            'user_id' => $user->id, 'name' => 'Conta selecionada', 'account_type' => 'BANK', 'status' => 'ACTIVE',
        ]);
        $category = Category::query()->create([
            'user_id' => $user->id, 'name' => 'QA gasto', 'nature' => 'EXPENSE', 'status' => 'ACTIVE',
        ]);
        Sanctum::actingAs($user);

        $today = now()->toDateString();
        $pending = $this->postJson('/api/expenses', [
            'amount' => '42.0000',
            'category_id' => $category->id,
            'description' => 'QA confirmar e refletir',
            'state' => 'PENDING',
            'planned_at' => $today.' 09:00:00',
        ])->assertCreated();
        $operationId = (int) $pending->json('data.id');

        $this->postJson('/api/operations/'.$operationId.'/confirm', [
            'account_id' => $account->id,
            'effective_at' => $today,
        ])->assertOk();

        $this->getJson('/api/accounts')
            ->assertOk()
            ->assertJsonPath('data.0.current_balance', '-42.0000')
            ->assertJsonPath('meta.total_current_balance', '-42.0000');

        $route = $this->getJson('/api/financial-route?month='.now()->format('Y-m').'&months=1')->assertOk()->json('data');
        $dayIndex = (int) now()->format('j') - 1;
        $day = $route['months'][0]['days'][$dayIndex];
        $this->assertSame('42.0000', $day['expenses']);
        $this->assertContains($operationId, $day['operation_ids']);
    }

    #[Test]
    public function confirmation_rejects_future_effective_date_and_leaves_pending_operation_unchanged(): void
    {
        $user = User::factory()->create();
        $account = FinancialAccount::query()->create([
            'user_id' => $user->id, 'name' => 'Conta QA', 'account_type' => 'BANK', 'status' => 'ACTIVE',
        ]);
        $category = Category::query()->create([
            'user_id' => $user->id, 'name' => 'QA gasto futuro', 'nature' => 'EXPENSE', 'status' => 'ACTIVE',
        ]);
        Sanctum::actingAs($user);

        $today = now()->toDateString();
        $tomorrow = now()->addDay()->toDateString();
        $pending = $this->postJson('/api/expenses', [
            'amount' => '19.0000',
            'category_id' => $category->id,
            'state' => 'PENDING',
            'planned_at' => $tomorrow,
        ])->assertCreated();
        $operationId = (int) $pending->json('data.id');

        $this->postJson('/api/operations/'.$operationId.'/confirm', [
            'account_id' => $account->id,
            'effective_at' => $tomorrow,
        ])->assertUnprocessable()->assertJsonValidationErrors('effective_at');

        $this->assertDatabaseHas('operations', [
            'id' => $operationId, 'state' => 'PENDING', 'account_id' => null,
        ]);
        $this->assertDatabaseMissing('financial_entries', ['operation_id' => $operationId]);
        $this->getJson('/api/accounts')->assertOk()->assertJsonPath('data.0.current_balance', '0.0000');
    }

    #[Test]
    public function editing_realized_expense_changes_information_without_changing_its_financial_effect(): void
    {
        $user = User::factory()->create();
        $account = FinancialAccount::query()->create(['user_id' => $user->id, 'name' => 'Conta principal', 'account_type' => 'BANK', 'status' => 'ACTIVE']);
        $otherAccount = FinancialAccount::query()->create(['user_id' => $user->id, 'name' => 'Outra conta', 'account_type' => 'CASH', 'status' => 'ACTIVE']);
        $category = Category::query()->create(['user_id' => $user->id, 'name' => 'Casa', 'nature' => 'EXPENSE', 'status' => 'ACTIVE']);
        $newCategory = Category::query()->create(['user_id' => $user->id, 'name' => 'Habitação', 'nature' => 'EXPENSE', 'status' => 'ACTIVE']);
        Sanctum::actingAs($user);

        $effectiveAt = now()->toDateString();
        $created = $this->postJson('/api/expenses', [
            'amount' => '10.0000', 'account_id' => $account->id, 'category_id' => $category->id,
            'description' => 'Gasto original', 'state' => 'REALIZED', 'effective_at' => $effectiveAt,
            'transaction_at' => now()->subDay()->toDateString(),
        ])->assertCreated();
        $originalId = (int) $created->json('data.id');

        $updated = $this->patchJson('/api/operations/'.$originalId, [
            'amount' => '10.0000', 'category_id' => $newCategory->id,
            'description' => 'Gasto corrigido',
            'transaction_at' => now()->subDays(2)->toDateString(),
        ])->assertOk()
            ->assertJsonPath('data.amount', '10.0000')
            ->assertJsonPath('data.description', 'Gasto corrigido')
            ->assertJsonPath('data.category.id', $newCategory->id)
            ->assertJsonPath('data.source_operation_id', $originalId);

        $replacementId = (int) $updated->json('data.id');
        $this->assertNotSame($originalId, $replacementId);
        $this->assertDatabaseHas('operations', ['id' => $originalId, 'state' => 'SUPERSEDED']);
        $this->assertDatabaseHas('financial_entries', ['operation_id' => $originalId, 'state' => 'CANCELLED']);
        $this->assertDatabaseHas('financial_entries', [
            'operation_id' => $replacementId,
            'account_id' => $account->id,
            'amount' => '10.0000',
            'effect' => 'DECREASE',
            'state' => 'REALIZED',
            'effective_at' => $effectiveAt.' 00:00:00',
        ]);

        $operationIds = collect($this->getJson('/api/operations')->assertOk()->json('data'))->pluck('id')->all();
        $this->assertNotContains($originalId, $operationIds);
        $this->assertContains($replacementId, $operationIds);

        $accounts = $this->getJson('/api/accounts')->assertOk()->json('data');
        $this->assertSame('-10.0000', collect($accounts)->firstWhere('id', $account->id)['current_balance']);
        $this->assertSame('0.0000', collect($accounts)->firstWhere('id', $otherAccount->id)['current_balance']);

        $route = $this->getJson('/api/financial-route?month='.now()->format('Y-m').'&months=1')->assertOk()->json('data');
        $day = $route['months'][0]['days'][(int) now()->format('j') - 1];
        $this->assertSame('10.0000', $day['expenses']);
        $this->assertContains($replacementId, $day['operation_ids']);
        $this->assertNotContains($originalId, $day['operation_ids']);
    }

    #[Test]
    public function editing_realized_movement_rejects_changes_to_amount_account_effective_date_or_state(): void
    {
        $user = User::factory()->create();
        $account = FinancialAccount::query()->create(['user_id' => $user->id, 'name' => 'Conta principal', 'account_type' => 'BANK', 'status' => 'ACTIVE']);
        $otherAccount = FinancialAccount::query()->create(['user_id' => $user->id, 'name' => 'Outra conta', 'account_type' => 'CASH', 'status' => 'ACTIVE']);
        $category = Category::query()->create(['user_id' => $user->id, 'name' => 'Casa', 'nature' => 'EXPENSE', 'status' => 'ACTIVE']);
        Sanctum::actingAs($user);

        $effectiveAt = now()->subDays(2)->toDateString();
        $created = $this->postJson('/api/expenses', [
            'amount' => '10.0000', 'account_id' => $account->id, 'category_id' => $category->id,
            'description' => 'Gasto original', 'state' => 'REALIZED', 'effective_at' => $effectiveAt,
        ])->assertCreated();
        $operationId = (int) $created->json('data.id');

        $base = [
            'amount' => '10.0000',
            'category_id' => $category->id,
            'description' => 'Tentativa de alteração',
        ];

        $this->patchJson('/api/operations/'.$operationId, array_merge($base, ['amount' => '75.0000']))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('financial');
        $this->patchJson('/api/operations/'.$operationId, array_merge($base, ['state' => 'PENDING']))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('state');
        $this->patchJson('/api/operations/'.$operationId, array_merge($base, ['account_id' => $otherAccount->id]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('account_id');
        $this->patchJson('/api/operations/'.$operationId, array_merge($base, ['effective_at' => now()->subDay()->toDateString()]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('effective_at');

        $this->assertDatabaseHas('operations', ['id' => $operationId, 'state' => 'REALIZED', 'amount' => '10.0000']);

        $this->assertDatabaseCount('financial_entries', 1);
        $this->assertDatabaseMissing('operations', ['source_operation_id' => $operationId]);
    }

    #[Test]
    public function pending_movement_cannot_be_realized_through_the_edit_endpoint(): void
    {
        $user = User::factory()->create();
        $account = FinancialAccount::query()->create(['user_id' => $user->id, 'name' => 'Conta principal', 'account_type' => 'BANK', 'status' => 'ACTIVE']);
        $category = Category::query()->create(['user_id' => $user->id, 'name' => 'Casa', 'nature' => 'EXPENSE', 'status' => 'ACTIVE']);
        Sanctum::actingAs($user);

        $created = $this->postJson('/api/expenses', [
            'amount' => '10.0000',
            'category_id' => $category->id,
            'description' => 'Gasto pendente',
            'state' => 'PENDING',
            'planned_at' => now()->addDays(3)->toDateString(),
        ])->assertCreated();
        $operationId = (int) $created->json('data.id');

        $this->patchJson('/api/operations/'.$operationId, [
            'amount' => '10.0000',
            'category_id' => $category->id,
            'description' => 'Tentativa de pagamento via edição',
            'state' => 'REALIZED',
            'account_id' => $account->id,
            'effective_at' => now()->toDateString(),
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['state', 'account_id', 'effective_at']);

        $this->assertDatabaseHas('operations', ['id' => $operationId, 'state' => 'PENDING', 'account_id' => null]);
        $this->assertDatabaseMissing('financial_entries', ['operation_id' => $operationId]);
    }

    #[Test]
    public function paid_basic_expense_and_income_can_be_reversed_to_pending_idempotently(): void
    {
        $user = User::factory()->create();
        $account = FinancialAccount::query()->create([
            'user_id' => $user->id, 'name' => 'Conta principal', 'account_type' => 'BANK', 'status' => 'ACTIVE',
        ]);
        $expenseCategory = Category::query()->create([
            'user_id' => $user->id, 'name' => 'Casa', 'nature' => 'EXPENSE', 'status' => 'ACTIVE',
        ]);
        $incomeCategory = Category::query()->create([
            'user_id' => $user->id, 'name' => 'Salário', 'nature' => 'INCOME', 'status' => 'ACTIVE',
        ]);
        Sanctum::actingAs($user);

        foreach ([
            ['nature' => 'EXPENSE', 'endpoint' => '/api/expenses', 'category' => $expenseCategory->id, 'key' => 'reverse-expense-001'],
            ['nature' => 'INCOME', 'endpoint' => '/api/incomes', 'category' => $incomeCategory->id, 'key' => 'reverse-income-001'],
        ] as $case) {
            $pending = $this->postJson($case['endpoint'], [
                'amount' => '125.5000',
                'category_id' => $case['category'],
                'description' => 'Movimento para reverter',
                'state' => 'PENDING',
                'planned_at' => '2026-12-10',
                ...($case['nature'] === 'EXPENSE' ? ['transaction_at' => '2026-12-08'] : []),
            ])->assertCreated();
            $originalId = (int) $pending->json('data.id');

            $this->postJson('/api/operations/'.$originalId.'/confirm', [
                'account_id' => $account->id,
                'effective_at' => now()->toDateString(),
            ])->assertOk();

            $reversed = $this->postJson('/api/operations/'.$originalId.'/reverse-payment', [
                'idempotency_key' => $case['key'],
            ])->assertOk()
                ->assertJsonPath('data.operation_type', $case['nature'])
                ->assertJsonPath('data.state', 'PENDING')
                ->assertJsonPath('data.account_id', null)
                ->assertJsonPath('data.source_operation_id', $originalId)
                ->assertJsonPath('data.amount', '125.5000')
                ->assertJsonCount(0, 'data.entries');

            $replacementId = (int) $reversed->json('data.id');
            $this->assertNotSame($originalId, $replacementId);
            $this->assertDatabaseHas('operations', ['id' => $originalId, 'state' => 'SUPERSEDED']);
            $this->assertDatabaseHas('operations', [
                'id' => $replacementId,
                'state' => 'PENDING',
                'planned_at' => '2026-12-10 00:00:00',
                'source_operation_id' => $originalId,
                'idempotency_key' => $case['key'],
            ]);
            $this->assertDatabaseHas('financial_entries', [
                'operation_id' => $originalId, 'state' => 'CANCELLED',
            ]);

            $again = $this->postJson('/api/operations/'.$originalId.'/reverse-payment', [
                'idempotency_key' => $case['key'],
            ])->assertOk();
            $this->assertSame($replacementId, (int) $again->json('data.id'));
        }

        $this->getJson('/api/accounts')->assertOk()
            ->assertJsonPath('data.0.current_balance', '0.0000');
        $this->assertDatabaseCount('financial_entries', 2);
    }

    #[Test]
    public function income_payment_reversal_is_blocked_when_the_credited_amount_has_already_been_spent(): void
    {
        $user = User::factory()->create();
        $account = FinancialAccount::query()->create([
            'user_id' => $user->id, 'name' => 'Conta principal', 'account_type' => 'BANK', 'status' => 'ACTIVE',
        ]);
        $incomeCategory = Category::query()->create([
            'user_id' => $user->id, 'name' => 'Salário', 'nature' => 'INCOME', 'status' => 'ACTIVE',
        ]);
        $expenseCategory = Category::query()->create([
            'user_id' => $user->id, 'name' => 'Despesas', 'nature' => 'EXPENSE', 'status' => 'ACTIVE',
        ]);
        Sanctum::actingAs($user);

        $income = $this->postJson('/api/incomes', [
            'amount' => '100.0000',
            'account_id' => $account->id,
            'category_id' => $incomeCategory->id,
            'description' => 'Rendimento recebido',
            'state' => 'REALIZED',
            'effective_at' => now()->subDays(2)->toDateString(),
        ])->assertCreated();
        $incomeId = (int) $income->json('data.id');

        $this->postJson('/api/expenses', [
            'amount' => '90.0000',
            'account_id' => $account->id,
            'category_id' => $expenseCategory->id,
            'description' => 'Despesa posterior',
            'state' => 'REALIZED',
            'effective_at' => now()->subDay()->toDateString(),
        ])->assertCreated();

        $this->postJson('/api/operations/'.$incomeId.'/reverse-payment', [
            'idempotency_key' => 'reverse-income-insufficient-balance-001',
        ])->assertUnprocessable()->assertJsonValidationErrors('financial');

        $this->assertDatabaseHas('operations', ['id' => $incomeId, 'state' => 'REALIZED']);
        $this->assertDatabaseHas('financial_entries', ['operation_id' => $incomeId, 'state' => 'REALIZED']);
        $this->assertDatabaseMissing('operations', ['source_operation_id' => $incomeId]);

        $accounts = $this->getJson('/api/accounts')->assertOk()->json('data');
        $this->assertSame('10.0000', collect($accounts)->firstWhere('id', $account->id)['current_balance']);
    }

    #[Test]
    public function basic_payment_reversal_rejects_pending_and_foreign_movements(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $category = Category::query()->create([
            'user_id' => $user->id, 'name' => 'Casa', 'nature' => 'EXPENSE', 'status' => 'ACTIVE',
        ]);
        $pending = Operation::query()->create([
            'user_id' => $user->id,
            'category_id' => $category->id,
            'operation_type' => 'EXPENSE',
            'state' => 'PENDING',
            'amount' => '20.0000',
            'planned_at' => now()->toDateString(),
        ]);
        $foreign = Operation::query()->create([
            'user_id' => $other->id,
            'operation_type' => 'EXPENSE',
            'state' => 'REALIZED',
            'amount' => '20.0000',
            'effective_at' => now()->toDateString(),
        ]);
        Sanctum::actingAs($user);

        $this->postJson('/api/operations/'.$pending->id.'/reverse-payment', [
            'idempotency_key' => 'reverse-pending-001',
        ])->assertUnprocessable()->assertJsonValidationErrors('financial');
        $this->postJson('/api/operations/'.$foreign->id.'/reverse-payment', [
            'idempotency_key' => 'reverse-foreign-001',
        ])->assertNotFound();

        $this->assertDatabaseHas('operations', ['id' => $pending->id, 'state' => 'PENDING']);
        $this->assertDatabaseCount('financial_entries', 0);
    }

    #[Test]
    public function pending_standalone_expenses_and_income_can_be_cancelled_without_deleting_history(): void
    {
        $user = User::factory()->create();
        $expenseCategory = Category::query()->create([
            'user_id' => $user->id, 'name' => 'Casa', 'nature' => 'EXPENSE', 'status' => 'ACTIVE',
        ]);
        $incomeCategory = Category::query()->create([
            'user_id' => $user->id, 'name' => 'Trabalho', 'nature' => 'INCOME', 'status' => 'ACTIVE',
        ]);
        Sanctum::actingAs($user);

        foreach ([
            ['endpoint' => '/api/expenses', 'category' => $expenseCategory->id, 'description' => 'Despesa pendente'],
            ['endpoint' => '/api/incomes', 'category' => $incomeCategory->id, 'description' => 'Rendimento pendente'],
        ] as $case) {
            $created = $this->postJson($case['endpoint'], [
                'amount' => '45.0000',
                'category_id' => $case['category'],
                'description' => $case['description'],
                'state' => 'PENDING',
                'planned_at' => now()->toDateString(),
            ])->assertCreated();

            $operationId = (int) $created->json('data.id');
            $this->postJson('/api/operations/'.$operationId.'/cancel')
                ->assertOk()
                ->assertJsonPath('data.state', 'CANCELLED');

            // Repeating the request is safe and the original record remains auditable.
            $this->postJson('/api/operations/'.$operationId.'/cancel')
                ->assertOk()
                ->assertJsonPath('data.state', 'CANCELLED');
            $this->assertDatabaseHas('operations', ['id' => $operationId, 'state' => 'CANCELLED']);
        }

        $this->assertDatabaseCount('financial_entries', 0);
    }
}
