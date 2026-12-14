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
        $this->travelTo(now()->setDate(2026, 11, 30)->setTime(12, 0));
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
    public function first_occurrence_date_is_preserved_exactly_as_selected(): void
    {
        [$user, $account, $category] = $this->context('EXPENSE');
        Sanctum::actingAs($user);

        $schedule = $this->postJson('/api/recurrences', [
            'nature' => 'EXPENSE',
            'amount' => '30.0000',
            'category_id' => $category->id,
            'frequency' => 'MONTHLY',
            'first_occurrence_at' => '2026-12-20',
        ])->assertCreated()->json('data');

        $occurrence = RecurrenceOccurrence::query()
            ->where('recurrence_schedule_id', $schedule['id'])
            ->firstOrFail();

        $this->assertSame('2026-12-20', $occurrence->scheduled_at->toDateString());
        $this->assertSame('2026-12-20', $schedule['first_occurrence_at'] ? substr($schedule['first_occurrence_at'], 0, 10) : null);
    }

    #[Test]
    public function creating_a_recurrence_with_a_first_occurrence_in_the_past_is_rejected(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 14)->setTime(12, 0));
        [$user, $account, $category] = $this->context('EXPENSE');
        Sanctum::actingAs($user);

        $this->postJson('/api/recurrences', [
            'nature' => 'EXPENSE',
            'amount' => '25.0000',
            'category_id' => $category->id,
            'frequency' => 'MONTHLY',
            'first_occurrence_at' => '2026-08-31 09:00:00',
        ])->assertUnprocessable()->assertJsonValidationErrors('financial');

        $this->assertDatabaseCount('recurrence_schedules', 0);
        $this->assertDatabaseCount('recurrence_occurrences', 0);
    }

    #[Test]
    public function generation_does_not_backfill_missed_past_occurrences_for_an_existing_schedule(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 14)->setTime(12, 0));
        [$user, $account, $category] = $this->context('EXPENSE');
        Sanctum::actingAs($user);

        $schedule = $this->postJson('/api/recurrences', [
            'nature' => 'EXPENSE',
            'amount' => '25.0000',
            'category_id' => $category->id,
            'frequency' => 'MONTHLY',
            'first_occurrence_at' => '2026-12-14 09:00:00',
        ])->assertCreated()->json('data');

        $occurrence = RecurrenceOccurrence::query()
            ->where('recurrence_schedule_id', $schedule['id'])
            ->firstOrFail();

        // Simulate a legacy schedule whose original date predates the new validation.
        $occurrence->update(['scheduled_at' => '2026-08-31 09:00:00']);
        \App\Models\RecurrenceSchedule::query()
            ->whereKey($schedule['id'])
            ->update(['first_occurrence_at' => '2026-08-31 09:00:00']);

        $this->postJson('/api/recurrences/'.$schedule['id'].'/generate', [
            'until' => '2026-12-31 09:00:00',
        ])->assertOk();

        $this->assertDatabaseHas('recurrence_occurrences', [
            'id' => $occurrence->id,
            'scheduled_at' => '2026-08-31 09:00:00',
            'state' => 'PENDING',
        ]);
        $this->assertDatabaseMissing('recurrence_occurrences', [
            'recurrence_schedule_id' => $schedule['id'],
            'scheduled_at' => '2026-09-30 09:00:00',
        ]);
        $this->assertDatabaseMissing('recurrence_occurrences', [
            'recurrence_schedule_id' => $schedule['id'],
            'scheduled_at' => '2026-10-31 09:00:00',
        ]);
        $this->assertDatabaseMissing('recurrence_occurrences', [
            'recurrence_schedule_id' => $schedule['id'],
            'scheduled_at' => '2026-11-30 09:00:00',
        ]);
        $this->assertDatabaseHas('recurrence_occurrences', [
            'recurrence_schedule_id' => $schedule['id'],
            'scheduled_at' => '2026-12-31 09:00:00',
            'state' => 'PENDING',
        ]);
    }

    #[Test]
    public function listing_occurrences_does_not_generate_records_even_when_until_is_supplied(): void
    {
        [$user, $account, $category] = $this->context('EXPENSE');
        Sanctum::actingAs($user);
        $schedule = $this->createSchedule($category, 'EXPENSE');

        $this->getJson('/api/recurrences/'.$schedule['id'].'/occurrences?until=2027-02-01 09:00:00')
            ->assertOk()->assertJsonCount(1, 'data');

        $this->assertDatabaseCount('recurrence_occurrences', 1);
    }

    #[Test]
    public function generation_rejects_dates_beyond_the_24_month_projection_horizon(): void
    {
        [$user, $account, $category] = $this->context('EXPENSE');
        Sanctum::actingAs($user);
        $schedule = $this->createSchedule($category, 'EXPENSE');
        $beyondHorizon = now()->startOfMonth()->addMonths(24)->toDateString();

        $this->postJson('/api/recurrences/'.$schedule['id'].'/generate', ['until' => $beyondHorizon])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('financial');

        $this->assertDatabaseCount('recurrence_occurrences', 1);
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

        $this->patchJson('/api/recurrence-occurrences/'.$occurrences[0]->id, [
            'amount' => '30.0000',
            'scheduled_at' => '2026-12-05',
        ])->assertOk();
        $this->assertDatabaseHas('recurrence_occurrences', [
            'id' => $occurrences[0]->id,
            'amount' => '30.0000',
            'scheduled_at' => '2026-12-05 09:00:00',
        ]);
        $this->assertDatabaseHas('recurrence_occurrences', ['id' => $occurrences[1]->id, 'amount' => '10.0000']);

        $this->patchJson('/api/recurrence-occurrences/'.$occurrences[1]->id.'/and-following', [
            'amount' => '40.0000', 'category_id' => $otherCategory->id,
        ])->assertOk();
        $this->assertDatabaseHas('recurrence_occurrences', ['id' => $occurrences[1]->id, 'amount' => '40.0000', 'category_id' => $otherCategory->id]);
        $this->assertDatabaseHas('recurrence_occurrences', ['id' => $occurrences[2]->id, 'amount' => '40.0000', 'category_id' => $otherCategory->id]);
    }

    #[Test]
    public function changing_this_and_following_dates_reanchors_monthly_schedule_without_changing_previous_occurrences(): void
    {
        $this->travelTo(now()->setDate(2026, 11, 30)->setTime(12, 0));
        [$user, $account, $category] = $this->context('EXPENSE');
        Sanctum::actingAs($user);
        $schedule = $this->createSchedule($category, 'EXPENSE');
        $this->postJson('/api/recurrences/'.$schedule['id'].'/generate', ['until' => '2027-02-01 09:00:00'])->assertOk();
        $occurrences = RecurrenceOccurrence::query()->orderBy('scheduled_at')->get();

        $this->patchJson('/api/recurrence-occurrences/'.$occurrences[1]->id.'/and-following', [
            'scheduled_at' => '2027-01-31',
        ])->assertOk();

        $this->assertDatabaseHas('recurrence_occurrences', ['id' => $occurrences[0]->id, 'scheduled_at' => '2026-12-01 09:00:00']);
        $this->assertDatabaseHas('recurrence_occurrences', ['id' => $occurrences[1]->id, 'scheduled_at' => '2027-01-31 09:00:00']);
        $this->assertDatabaseHas('recurrence_occurrences', ['id' => $occurrences[2]->id, 'scheduled_at' => '2027-02-28 09:00:00']);
        $this->assertDatabaseHas('recurrence_schedules', ['id' => $schedule['id'], 'first_occurrence_at' => '2027-01-31 09:00:00']);

        $this->postJson('/api/recurrences/'.$schedule['id'].'/generate', ['until' => '2027-04-30 09:00:00'])->assertOk();
        $this->assertDatabaseHas('recurrence_occurrences', ['recurrence_schedule_id' => $schedule['id'], 'scheduled_at' => '2027-03-31 09:00:00']);
        $this->assertDatabaseHas('recurrence_occurrences', ['recurrence_schedule_id' => $schedule['id'], 'scheduled_at' => '2027-04-30 09:00:00']);
        $this->assertDatabaseMissing('recurrence_occurrences', ['recurrence_schedule_id' => $schedule['id'], 'scheduled_at' => '2027-03-28 09:00:00']);
    }

    #[Test]
    public function changing_this_and_following_preserves_realized_history_and_updates_only_pending_dates(): void
    {
        $this->travelTo(now()->setDate(2026, 11, 30)->setTime(12, 0));
        [$user, $account, $category] = $this->context('EXPENSE');
        Sanctum::actingAs($user);
        $schedule = $this->createSchedule($category, 'EXPENSE');
        $this->postJson('/api/recurrences/'.$schedule['id'].'/generate', ['until' => '2027-03-01 09:00:00'])->assertOk();
        $occurrences = RecurrenceOccurrence::query()->orderBy('scheduled_at')->get();

        // The first occurrence is historical and must remain untouched.
        $occurrences[0]->update(['state' => 'REALIZED']);
        $this->patchJson('/api/recurrence-occurrences/'.$occurrences[1]->id.'/and-following', [
            'scheduled_at' => '2027-01-15',
            'amount' => '45.0000',
        ])->assertOk();

        $this->assertDatabaseHas('recurrence_occurrences', [
            'id' => $occurrences[0]->id,
            'scheduled_at' => '2026-12-01 09:00:00',
            'state' => 'REALIZED',
            'amount' => '10.0000',
        ]);
        $this->assertDatabaseHas('recurrence_occurrences', [
            'id' => $occurrences[1]->id,
            'scheduled_at' => '2027-01-15 09:00:00',
            'state' => 'PENDING',
            'amount' => '45.0000',
        ]);
        $this->assertDatabaseHas('recurrence_occurrences', [
            'id' => $occurrences[2]->id,
            'scheduled_at' => '2027-02-15 09:00:00',
            'state' => 'PENDING',
            'amount' => '45.0000',
        ]);
        $this->assertDatabaseHas('recurrence_occurrences', [
            'id' => $occurrences[3]->id,
            'scheduled_at' => '2027-03-15 09:00:00',
            'state' => 'PENDING',
            'amount' => '45.0000',
        ]);
        $this->assertDatabaseHas('recurrence_schedules', [
            'id' => $schedule['id'],
            'first_occurrence_at' => '2027-01-15 09:00:00',
            'amount' => '45.0000',
        ]);
    }

    #[Test]
    public function an_occurrence_scheduled_for_today_remains_editable_after_its_scheduled_hour(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 14)->setTime(11, 44));
        [$user, $account, $category] = $this->context('EXPENSE');
        Sanctum::actingAs($user);

        $schedule = $this->postJson('/api/recurrences', [
            'nature' => 'EXPENSE',
            'amount' => '30.0000',
            'category_id' => $category->id,
            'frequency' => 'MONTHLY',
            'first_occurrence_at' => '2026-12-14 09:00:00',
        ])->assertCreated()->json('data');

        $this->postJson('/api/recurrences/'.$schedule['id'].'/generate', [
            'until' => '2027-02-14 09:00:00',
        ])->assertOk();

        $occurrence = RecurrenceOccurrence::query()
            ->where('recurrence_schedule_id', $schedule['id'])
            ->whereDate('scheduled_at', '2026-12-14')
            ->firstOrFail();

        $this->patchJson('/api/recurrence-occurrences/'.$occurrence->id.'/and-following', [
            'scheduled_at' => '2026-12-20',
        ])->assertOk();

        $this->assertDatabaseHas('recurrence_occurrences', [
            'id' => $occurrence->id,
            'scheduled_at' => '2026-12-20 09:00:00',
        ]);
    }

    #[Test]
    public function cancellation_is_individual_and_data_isolated_by_user(): void
    {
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
    public function it_can_reschedule_only_one_pending_occurrence(): void
    {
        $this->travelTo(now()->setDate(2026, 11, 30)->setTime(12, 0));
        [$user, $account, $category] = $this->context('EXPENSE');
        Sanctum::actingAs($user);
        $schedule = $this->createSchedule($category, 'EXPENSE');
        $this->postJson('/api/recurrences/'.$schedule['id'].'/generate', ['until' => '2027-02-01 09:00:00'])->assertOk();
        $occurrences = RecurrenceOccurrence::query()->orderBy('scheduled_at')->get();

        $this->patchJson('/api/recurrence-occurrences/'.$occurrences[0]->id, [
            'scheduled_at' => '2026-12-05',
            'amount' => '15.0000',
        ])->assertOk();

        $this->assertDatabaseHas('recurrence_occurrences', ['id' => $occurrences[0]->id, 'scheduled_at' => '2026-12-05 09:00:00', 'amount' => '15.0000']);
        $this->assertDatabaseHas('recurrence_occurrences', ['id' => $occurrences[1]->id, 'scheduled_at' => '2027-01-01 09:00:00', 'amount' => '10.0000']);
    }

    #[Test]
    public function cancelling_this_and_following_ends_schedule_and_preserves_previous_and_realized_occurrences(): void
    {
        $this->travelTo(now()->setDate(2026, 11, 30)->setTime(12, 0));
        [$user, $account, $category] = $this->context('EXPENSE');
        Sanctum::actingAs($user);
        $schedule = $this->createSchedule($category, 'EXPENSE');
        $this->postJson('/api/recurrences/'.$schedule['id'].'/generate', ['until' => '2027-03-01 09:00:00'])->assertOk();
        $occurrences = RecurrenceOccurrence::query()->orderBy('scheduled_at')->get();
        $occurrences[0]->update(['state' => 'REALIZED']);
        $this->postJson('/api/recurrence-occurrences/'.$occurrences[2]->id.'/cancel-and-following')->assertOk();

        $this->assertDatabaseHas('recurrence_occurrences', ['id' => $occurrences[0]->id, 'state' => 'REALIZED']);
        $this->assertDatabaseHas('recurrence_occurrences', ['id' => $occurrences[1]->id, 'state' => 'PENDING']);
        $this->assertDatabaseHas('recurrence_occurrences', ['id' => $occurrences[2]->id, 'state' => 'CANCELLED']);
        $this->assertDatabaseHas('recurrence_occurrences', ['id' => $occurrences[3]->id, 'state' => 'CANCELLED']);
        $this->assertDatabaseHas('recurrence_schedules', ['id' => $schedule['id'], 'status' => 'ENDED', 'end_at' => '2027-02-01 08:59:59']);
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
        // Keep the shared fixture date in the future relative to the test clock.
        $this->travelTo(now()->setDate(2026, 11, 30)->setTime(12, 0));

        return $this->postJson('/api/recurrences', [
            'nature' => $nature, 'amount' => '10.0000',
            'category_id' => $category->id, 'frequency' => 'MONTHLY',
            'first_occurrence_at' => '2026-12-01 09:00:00',
        ])->assertCreated()->json('data');
    }
}
