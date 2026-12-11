<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Category;
use App\Models\FinancialAccount;
use App\Models\RecurrenceOccurrence;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

final class RecurrenceApiTest extends TestCase
{
    use RefreshDatabase;

    #[Test]
    public function it_creates_and_generates_occurrences_without_financial_entries(): void
    {
        [$user, $account, $category] = $this->context('EXPENSE');
        Sanctum::actingAs($user);

        $schedule = $this->postJson('/api/recurrences', [
            'nature' => 'EXPENSE', 'amount' => '25.0000',
            'category_id' => $category->id, 'frequency' => 'MONTHLY',
            'first_occurrence_at' => '2026-12-01 09:00:00', 'idempotency_key' => 'rent-001',
        ])->assertCreated()->json('data');

        $this->assertDatabaseCount('recurrence_occurrences', 1);
        $this->assertDatabaseHas('recurrence_schedules', ['id' => $schedule['id'], 'account_id' => null]);
        $this->assertDatabaseHas('recurrence_occurrences', ['recurrence_schedule_id' => $schedule['id'], 'account_id' => null, 'state' => 'PENDING']);
        $this->postJson('/api/recurrences/'.$schedule['id'].'/generate', ['until' => '2027-02-01 09:00:00'])
            ->assertOk()->assertJsonCount(3, 'data.occurrences');
        $this->assertDatabaseCount('financial_entries', 0);
    }

    #[Test]
    public function materialization_is_idempotent_and_creates_one_realized_entry(): void
    {
        [$user, $account, $category] = $this->context('INCOME');
        Sanctum::actingAs($user);
        $schedule = $this->createSchedule($category, 'INCOME');
        $occurrence = RecurrenceOccurrence::query()->firstOrFail();

        $this->postJson('/api/recurrence-occurrences/'.$occurrence->id.'/materialize', ['effective_at' => now()->toDateString()])
            ->assertUnprocessable()->assertJsonValidationErrors('account_id');
        $this->assertDatabaseHas('recurrence_occurrences', ['id' => $occurrence->id, 'state' => 'PENDING', 'account_id' => null]);

        $payload = ['account_id' => $account->id, 'effective_at' => now()->toDateString()];
        $this->postJson('/api/recurrence-occurrences/'.$occurrence->id.'/materialize', $payload)->assertOk();
        $this->postJson('/api/recurrence-occurrences/'.$occurrence->id.'/materialize', $payload)->assertOk();

        $this->assertDatabaseCount('operations', 1);
        $this->assertDatabaseCount('financial_entries', 1);
        $this->assertDatabaseHas('recurrence_occurrences', ['id' => $occurrence->id, 'state' => 'REALIZED']);
        $this->assertNotNull($schedule['id']);
    }

    #[Test]
    public function occurrence_changes_can_be_limited_to_one_or_applied_to_future_pending_occurrences(): void
    {
        $this->travelTo(now()->setDate(2026, 11, 30)->setTime(12, 0));

        [$user, $account, $category] = $this->context('EXPENSE');
        $otherCategory = Category::query()->create(['user_id' => $user->id, 'name' => 'Outra', 'nature' => 'EXPENSE', 'status' => 'ACTIVE']);
        Sanctum::actingAs($user);
        $schedule = $this->createSchedule($category, 'EXPENSE');
        $this->postJson('/api/recurrences/'.$schedule['id'].'/generate', ['until' => '2027-02-01 09:00:00'])->assertOk();
        $occurrences = RecurrenceOccurrence::query()->orderBy('scheduled_at')->get();

        $this->patchJson('/api/recurrence-occurrences/'.$occurrences[0]->id, ['amount' => '30.0000'])
            ->assertOk();
        $this->assertDatabaseHas('recurrence_occurrences', ['id' => $occurrences[0]->id, 'amount' => '30.0000']);
        $this->assertDatabaseHas('recurrence_occurrences', ['id' => $occurrences[1]->id, 'amount' => '10.0000']);

        $this->patchJson('/api/recurrence-occurrences/'.$occurrences[1]->id.'/and-following', [
            'amount' => '40.0000', 'category_id' => $otherCategory->id,
        ])->assertOk();
        $this->assertDatabaseHas('recurrence_occurrences', ['id' => $occurrences[1]->id, 'amount' => '40.0000', 'category_id' => $otherCategory->id]);
        $this->assertDatabaseHas('recurrence_occurrences', ['id' => $occurrences[2]->id, 'amount' => '40.0000', 'category_id' => $otherCategory->id]);
    }

    #[Test]
    public function cancellation_is_individual_and_data_isolated_by_user(): void
    {
        $this->travelTo(now()->setDate(2026, 11, 30)->setTime(12, 0));

        [$user, $account, $category] = $this->context('EXPENSE');
        $other = User::factory()->create();
        Sanctum::actingAs($user);
        $schedule = $this->createSchedule($category, 'EXPENSE');
        $occurrence = RecurrenceOccurrence::query()->firstOrFail();

        Sanctum::actingAs($other);
        $this->postJson('/api/recurrence-occurrences/'.$occurrence->id.'/cancel')->assertNotFound();
        $this->assertDatabaseHas('recurrence_occurrences', ['id' => $occurrence->id, 'state' => 'PENDING']);

        Sanctum::actingAs($user);
        $this->postJson('/api/recurrence-occurrences/'.$occurrence->id.'/cancel')->assertOk();
        $this->assertDatabaseHas('recurrence_schedules', ['id' => $schedule['id'], 'status' => 'ACTIVE']);
        $this->assertDatabaseHas('recurrence_occurrences', ['id' => $occurrence->id, 'state' => 'CANCELLED']);
    }

    #[Test]
    public function recurring_pending_items_are_projected_without_creating_operations_or_entries(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 1)->setTime(8, 0));

        [$user, $account, $category] = $this->context('EXPENSE');
        Sanctum::actingAs($user);
        $schedule = $this->postJson('/api/recurrences', [
            'nature' => 'EXPENSE',
            'amount' => '25.0000',
            'category_id' => $category->id,
            'frequency' => 'MONTHLY',
            'first_occurrence_at' => '2026-12-15 09:00:00',
        ])->assertCreated()->json('data');

        $response = $this->getJson('/api/financial-route?month=2026-12&months=2')->assertOk();

        $response->assertJsonPath('data.months.0.days.14.expenses', '25.0000');
        $response->assertJsonPath('data.months.1.days.14.expenses', '25.0000');
        $response->assertJsonPath('data.months.0.days.14.recurrence_ids.0', 'recurrence-'.$schedule['id'].'-2026-12-15');
        $response->assertJsonPath('data.recurrence_items.0.amount', '25.0000');
        $this->assertDatabaseCount('recurrence_occurrences', 1);
        $this->assertDatabaseCount('operations', 0);
        $this->assertDatabaseCount('financial_entries', 0);
    }

    #[Test]
    public function route_projection_ignores_occurrences_owned_by_another_user(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 1)->setTime(8, 0));

        [$user, $account, $category] = $this->context('EXPENSE');
        [$otherUser, $otherAccount, $otherCategory] = $this->context('EXPENSE');
        Sanctum::actingAs($user);

        $schedule = $this->postJson('/api/recurrences', [
            'nature' => 'EXPENSE',
            'amount' => '25.0000',
            'category_id' => $category->id,
            'frequency' => 'MONTHLY',
            'first_occurrence_at' => '2026-12-15 09:00:00',
        ])->assertCreated()->json('data');

        RecurrenceOccurrence::query()->forceCreate([
            'user_id' => $otherUser->id,
            'recurrence_schedule_id' => $schedule['id'],
            'scheduled_at' => '2027-01-15 09:00:00',
            'amount' => '999.0000',
            'state' => 'PENDING',
            'account_id' => null,
            'category_id' => $category->id,
            'description' => 'Registo de outro utilizador',
        ]);

        $response = $this->getJson('/api/financial-route?month=2026-12&months=2')->assertOk();
        $response->assertJsonPath('data.recurrence_items.1.amount', '25.0000');
        $this->assertDatabaseCount('operations', 0);
        $this->assertDatabaseCount('financial_entries', 0);
    }

    #[Test]
    public function clearing_an_occurrence_description_uses_the_generic_projection_label(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 1)->setTime(8, 0));

        [$user, $account, $category] = $this->context('EXPENSE');
        Sanctum::actingAs($user);
        $schedule = $this->postJson('/api/recurrences', [
            'nature' => 'EXPENSE',
            'amount' => '25.0000',
            'category_id' => $category->id,
            'description' => 'Descrição original',
            'frequency' => 'MONTHLY',
            'first_occurrence_at' => '2026-12-15 09:00:00',
        ])->assertCreated()->json('data');
        $occurrence = RecurrenceOccurrence::query()
            ->where('recurrence_schedule_id', $schedule['id'])
            ->firstOrFail();

        $this->patchJson('/api/recurrence-occurrences/'.$occurrence->id, ['description' => null])->assertOk();

        $this->getJson('/api/financial-route?month=2026-12&months=1')
            ->assertOk()
            ->assertJsonPath('data.recurrence_items.0.label', 'Gasto recorrente');
    }

    #[Test]
    public function cancelled_and_realized_occurrences_are_not_projected_again(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 1)->setTime(8, 0));

        [$user, $account, $category] = $this->context('EXPENSE');
        Sanctum::actingAs($user);
        $schedule = $this->createSchedule($category, 'EXPENSE');
        $this->postJson('/api/recurrences/'.$schedule['id'].'/generate', ['until' => '2027-01-01 09:00:00'])->assertOk();

        $occurrences = RecurrenceOccurrence::query()->orderBy('scheduled_at')->get();
        $this->postJson('/api/recurrence-occurrences/'.$occurrences[0]->id.'/cancel')->assertOk();
        $this->postJson('/api/recurrence-occurrences/'.$occurrences[1]->id.'/materialize', [
            'account_id' => $account->id,
            'effective_at' => '2026-12-01',
        ])->assertOk();

        $response = $this->getJson('/api/financial-route?month=2026-12&months=2')->assertOk();
        $response->assertJsonPath('data.recurrence_items.0.state', 'REALIZED');
        $response->assertJsonPath('data.recurrence_items.0.date', '2027-01-01');
        $response->assertJsonPath('data.months.0.days.0.expenses', '10.0000');
        $response->assertJsonPath('data.months.1.days.0.expenses', '0.0000');
        $response->assertJsonPath('data.months.1.days.0.recurrence_ids.0', 'recurrence-'.$schedule['id'].'-2027-01-01');
        $this->assertDatabaseCount('operations', 1);
        $this->assertDatabaseCount('financial_entries', 1);
    }

    #[Test]
    public function occurrence_listing_is_read_only_and_generation_uses_post(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 1)->setTime(8, 0));

        [$user, $account, $category] = $this->context('EXPENSE');
        Sanctum::actingAs($user);
        $schedule = $this->createSchedule($category, 'EXPENSE');

        $this->getJson('/api/recurrences/'.$schedule['id'].'/occurrences?until=2027-01-01')
            ->assertUnprocessable()
            ->assertJsonValidationErrors('until');
        $this->assertDatabaseCount('recurrence_occurrences', 1);

        $this->getJson('/api/recurrences/'.$schedule['id'].'/occurrences')
            ->assertOk()
            ->assertJsonCount(1, 'data');
        $this->assertDatabaseCount('recurrence_occurrences', 1);

        $this->postJson('/api/recurrences/'.$schedule['id'].'/generate', ['until' => '2027-01-01'])
            ->assertOk()
            ->assertJsonCount(2, 'data.occurrences');
        $this->assertDatabaseCount('recurrence_occurrences', 2);
    }

    #[Test]
    public function end_date_and_generation_limit_are_inclusive_by_calendar_day(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 1)->setTime(8, 0));

        [$user, $account, $category] = $this->context('EXPENSE');
        Sanctum::actingAs($user);

        $schedule = $this->postJson('/api/recurrences', [
            'nature' => 'EXPENSE',
            'amount' => '10.0000',
            'category_id' => $category->id,
            'frequency' => 'MONTHLY',
            'first_occurrence_at' => '2026-12-01 09:00:00',
            'end_at' => '2026-12-01',
        ])->assertCreated()->json('data');

        $this->assertDatabaseCount('recurrence_occurrences', 1);
        $this->postJson('/api/recurrences/'.$schedule['id'].'/generate', ['until' => '2026-12-01'])
            ->assertOk()
            ->assertJsonCount(1, 'data.occurrences');
    }

    #[Test]
    public function generation_until_a_date_includes_occurrences_on_that_date(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 1)->setTime(8, 0));

        [$user, $account, $category] = $this->context('EXPENSE');
        Sanctum::actingAs($user);
        $schedule = $this->createSchedule($category, 'EXPENSE');

        $this->postJson('/api/recurrences/'.$schedule['id'].'/generate', ['until' => '2027-01-01'])
            ->assertOk()
            ->assertJsonCount(2, 'data.occurrences');

        $this->assertDatabaseHas('recurrence_occurrences', [
            'recurrence_schedule_id' => $schedule['id'],
            'scheduled_at' => '2027-01-01 09:00:00',
            'state' => 'PENDING',
        ]);
    }

    #[Test]
    public function an_idempotency_key_cannot_be_reused_with_a_different_schedule_payload(): void
    {
        [$user, $account, $category] = $this->context('EXPENSE');
        Sanctum::actingAs($user);

        $payload = [
            'nature' => 'EXPENSE',
            'amount' => '10.0000',
            'category_id' => $category->id,
            'frequency' => 'MONTHLY',
            'first_occurrence_at' => '2026-12-01 09:00:00',
            'end_at' => '2027-03-01',
            'idempotency_key' => 'recurrence-idempotency-001',
        ];
        $this->postJson('/api/recurrences', $payload)->assertCreated();
        $this->postJson('/api/recurrences', $payload)->assertCreated();
        $this->postJson('/api/recurrences', array_merge($payload, ['amount' => '11.0000']))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('financial');

        $this->assertDatabaseCount('recurrence_schedules', 1);
        $this->assertDatabaseCount('recurrence_occurrences', 1);
    }

    #[Test]
    public function past_pending_occurrences_cannot_be_cancelled_or_rewritten(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 1)->setTime(12, 0));

        [$user, $account, $category] = $this->context('EXPENSE');
        Sanctum::actingAs($user);
        $schedule = $this->postJson('/api/recurrences', [
            'nature' => 'EXPENSE',
            'amount' => '10.0000',
            'category_id' => $category->id,
            'frequency' => 'MONTHLY',
            'first_occurrence_at' => '2026-11-30 09:00:00',
        ])->assertCreated()->json('data');
        $occurrence = RecurrenceOccurrence::query()->firstOrFail();

        $this->postJson('/api/recurrence-occurrences/'.$occurrence->id.'/cancel')
            ->assertUnprocessable()
            ->assertJsonValidationErrors('financial');
        $this->assertDatabaseHas('recurrence_occurrences', [
            'id' => $occurrence->id,
            'recurrence_schedule_id' => $schedule['id'],
            'state' => 'PENDING',
        ]);
    }

    private function context(string $nature): array
    {
        $user = User::factory()->create();
        $account = FinancialAccount::query()->create(['user_id' => $user->id, 'name' => 'Conta', 'account_type' => 'BANK', 'status' => 'ACTIVE']);
        $category = Category::query()->create(['user_id' => $user->id, 'name' => 'Categoria', 'nature' => $nature, 'status' => 'ACTIVE']);

        return [$user, $account, $category];
    }

    private function createSchedule(Category $category, string $nature): array
    {
        return $this->postJson('/api/recurrences', [
            'nature' => $nature, 'amount' => '10.0000',
            'category_id' => $category->id, 'frequency' => 'MONTHLY',
            'first_occurrence_at' => '2026-12-01 09:00:00',
        ])->assertCreated()->json('data');
    }
}
