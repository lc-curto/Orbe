<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\FinancialAccount;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

final class TransferApiTest extends TestCase
{
    use RefreshDatabase;

    #[Test]
    public function realized_transfer_creates_one_operation_two_legs_and_two_entries(): void
    {
        $user = User::factory()->create();
        $out = $this->account($user, 'Banco');
        $in = $this->account($user, 'Carteira');
        Sanctum::actingAs($user);
        $response = $this->postJson('/api/transfers', ['amount' => '100.0000', 'idempotency_key' => 'transfer-001', 'legs' => [
            'out' => ['account_id' => $out->id, 'state' => 'REALIZED', 'effective_at' => '2026-11-24 10:00:00'],
            'in' => ['account_id' => $in->id, 'state' => 'REALIZED', 'effective_at' => '2026-11-24 10:00:00'],
        ]]);
        $response->assertCreated()->assertJsonPath('data.operation_type', 'TRANSFER')->assertJsonCount(2, 'data.transfer_legs')->assertJsonCount(2, 'data.entries');
        $this->assertDatabaseCount('operations', 1);
        $this->assertDatabaseHas('financial_entries', ['account_id' => $out->id, 'effect' => 'DECREASE']);
        $this->assertDatabaseHas('financial_entries', ['account_id' => $in->id, 'effect' => 'INCREASE']);
    }

    #[Test]
    public function pending_leg_can_be_confirmed_without_creating_a_duplicate_entry(): void
    {
        $user = User::factory()->create();
        $out = $this->account($user, 'Banco');
        $in = $this->account($user, 'Carteira');
        Sanctum::actingAs($user);
        $response = $this->postJson('/api/transfers', ['amount' => '50.0000', 'legs' => [
            'out' => ['account_id' => $out->id, 'state' => 'REALIZED', 'effective_at' => '2026-11-24 10:00:00'],
            'in' => ['account_id' => $in->id, 'state' => 'PENDING', 'planned_at' => '2026-11-25 10:00:00'],
        ]])->assertCreated();
        $pendingLeg = collect($response->json('data.transfer_legs'))->firstWhere('state', 'PENDING');
        self::assertNotNull($pendingLeg);
        $legId = $pendingLeg['id'];
        $this->assertDatabaseCount('financial_entries', 1);
        $this->postJson('/api/operations/'.$response->json('data.id').'/transfer-legs/'.$legId.'/confirm', ['effective_at' => '2026-11-25 10:00:00'])->assertOk();
        $this->assertDatabaseCount('financial_entries', 2);
    }

    #[Test]
    public function transfer_cannot_use_another_users_account_or_same_account_twice(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $out = $this->account($user, 'Banco');
        $otherAccount = $this->account($other, 'Privada');
        Sanctum::actingAs($user);
        $this->postJson('/api/transfers', ['amount' => '10.0000', 'legs' => [
            'out' => ['account_id' => $out->id, 'state' => 'REALIZED', 'effective_at' => '2026-11-24 10:00:00'],
            'in' => ['account_id' => $otherAccount->id, 'state' => 'REALIZED', 'effective_at' => '2026-11-24 10:00:00'],
        ]])->assertStatus(422)->assertJsonValidationErrors('financial');
        $this->assertDatabaseCount('operations', 0);
    }

    #[Test]
    public function realized_transfer_can_be_cancelled_once_and_reverses_both_account_effects(): void
    {
        $user = User::factory()->create();
        $out = $this->account($user, 'Banco');
        $in = $this->account($user, 'Carteira');
        Sanctum::actingAs($user);

        $created = $this->postJson('/api/transfers', ['amount' => '40.0000', 'legs' => [
            'out' => ['account_id' => $out->id, 'state' => 'REALIZED', 'effective_at' => now()->toDateString()],
            'in' => ['account_id' => $in->id, 'state' => 'REALIZED', 'effective_at' => now()->toDateString()],
        ]])->assertCreated();
        $transferId = (int) $created->json('data.id');

        $this->postJson('/api/transfers/'.$transferId.'/cancel')
            ->assertOk()
            ->assertJsonPath('data.state', 'CANCELLED');
        $this->postJson('/api/transfers/'.$transferId.'/cancel')
            ->assertOk()
            ->assertJsonPath('data.state', 'CANCELLED');

        $this->assertDatabaseHas('transfer_legs', ['operation_id' => $transferId, 'direction' => 'OUT', 'state' => 'CANCELLED']);
        $this->assertDatabaseHas('transfer_legs', ['operation_id' => $transferId, 'direction' => 'IN', 'state' => 'CANCELLED']);
        $this->assertDatabaseCount('financial_entries', 2);
        $this->assertDatabaseMissing('financial_entries', ['operation_id' => $transferId, 'state' => 'REALIZED']);
        $accounts = $this->getJson('/api/accounts')->assertOk()->json('data');
        $this->assertSame('0.0000', collect($accounts)->firstWhere('id', $out->id)['current_balance']);
        $this->assertSame('0.0000', collect($accounts)->firstWhere('id', $in->id)['current_balance']);
    }

    #[Test]
    public function transfer_cancellation_is_blocked_when_destination_no_longer_has_the_transferred_balance(): void
    {
        $user = User::factory()->create();
        $out = $this->account($user, 'Banco');
        $in = $this->account($user, 'Carteira');
        $other = $this->account($user, 'Outra conta');
        Sanctum::actingAs($user);

        $created = $this->postJson('/api/transfers', ['amount' => '40.0000', 'legs' => [
            'out' => ['account_id' => $out->id, 'state' => 'REALIZED', 'effective_at' => now()->toDateString()],
            'in' => ['account_id' => $in->id, 'state' => 'REALIZED', 'effective_at' => now()->toDateString()],
        ]])->assertCreated();
        $transferId = (int) $created->json('data.id');

        $this->postJson('/api/transfers', ['amount' => '40.0000', 'legs' => [
            'out' => ['account_id' => $in->id, 'state' => 'REALIZED', 'effective_at' => now()->toDateString()],
            'in' => ['account_id' => $other->id, 'state' => 'REALIZED', 'effective_at' => now()->toDateString()],
        ]])->assertCreated();

        $this->postJson('/api/transfers/'.$transferId.'/cancel')
            ->assertStatus(422)
            ->assertJsonValidationErrors('financial');
        $this->assertDatabaseHas('operations', ['id' => $transferId, 'state' => 'REALIZED']);
    }

    #[Test]
    public function pending_and_partial_transfers_can_be_cancelled_without_leaving_account_effects(): void
    {
        $user = User::factory()->create();
        $out = $this->account($user, 'Banco');
        $in = $this->account($user, 'Carteira');
        Sanctum::actingAs($user);

        $pending = $this->postJson('/api/transfers', ['amount' => '35.0000', 'legs' => [
            'out' => ['account_id' => $out->id, 'state' => 'PENDING', 'planned_at' => '2026-12-22'],
            'in' => ['account_id' => $in->id, 'state' => 'PENDING', 'planned_at' => '2026-12-22'],
        ]])->assertCreated()->assertJsonPath('data.state', 'PENDING');
        $pendingId = (int) $pending->json('data.id');

        $this->postJson('/api/transfers/'.$pendingId.'/cancel')
            ->assertOk()
            ->assertJsonPath('data.state', 'CANCELLED');
        $this->assertDatabaseHas('transfer_legs', ['operation_id' => $pendingId, 'direction' => 'OUT', 'state' => 'CANCELLED']);
        $this->assertDatabaseHas('transfer_legs', ['operation_id' => $pendingId, 'direction' => 'IN', 'state' => 'CANCELLED']);
        $this->assertDatabaseCount('financial_entries', 0);

        $partial = $this->postJson('/api/transfers', ['amount' => '20.0000', 'legs' => [
            'out' => ['account_id' => $out->id, 'state' => 'REALIZED', 'effective_at' => now()->toDateString()],
            'in' => ['account_id' => $in->id, 'state' => 'PENDING', 'planned_at' => '2026-12-23'],
        ]])->assertCreated()->assertJsonPath('data.state', 'PARTIAL');
        $partialId = (int) $partial->json('data.id');

        $this->postJson('/api/transfers/'.$partialId.'/cancel')
            ->assertOk()
            ->assertJsonPath('data.state', 'CANCELLED');
        $this->assertDatabaseHas('transfer_legs', ['operation_id' => $partialId, 'direction' => 'OUT', 'state' => 'CANCELLED']);
        $this->assertDatabaseHas('transfer_legs', ['operation_id' => $partialId, 'direction' => 'IN', 'state' => 'CANCELLED']);
        $this->assertDatabaseHas('financial_entries', ['operation_id' => $partialId, 'state' => 'CANCELLED']);

        $accounts = $this->getJson('/api/accounts')->assertOk()->json('data');
        $this->assertSame('0.0000', collect($accounts)->firstWhere('id', $out->id)['current_balance']);
        $this->assertSame('0.0000', collect($accounts)->firstWhere('id', $in->id)['current_balance']);
    }

    private function account(User $user, string $name): FinancialAccount
    {
        return FinancialAccount::query()->create(['user_id' => $user->id, 'name' => $name, 'account_type' => 'BANK', 'status' => 'ACTIVE']);
    }

    #[Test]
    public function editing_realized_transfer_reverses_old_effects_and_creates_replacement_atomically(): void
    {
        $user = User::factory()->create();
        $oldOut = $this->account($user, 'Banco antigo');
        $oldIn = $this->account($user, 'Carteira antiga');
        $newOut = $this->account($user, 'Banco novo');
        $newIn = $this->account($user, 'Carteira nova');
        Sanctum::actingAs($user);

        $created = $this->postJson('/api/transfers', ['amount' => '25.0000', 'description' => 'Transferência original', 'legs' => [
            'out' => ['account_id' => $oldOut->id, 'state' => 'REALIZED', 'effective_at' => now()->toDateString()],
            'in' => ['account_id' => $oldIn->id, 'state' => 'REALIZED', 'effective_at' => now()->toDateString()],
        ]])->assertCreated();
        $originalId = (int) $created->json('data.id');

        $updated = $this->patchJson('/api/transfers/'.$originalId, ['amount' => '90.0000', 'description' => 'Transferência corrigida', 'legs' => [
            'out' => ['account_id' => $newOut->id, 'state' => 'REALIZED', 'effective_at' => now()->toDateString()],
            'in' => ['account_id' => $newIn->id, 'state' => 'REALIZED', 'effective_at' => now()->toDateString()],
        ]])->assertOk()->assertJsonPath('data.amount', '90.0000')
            ->assertJsonPath('data.source_operation_id', $originalId);
        $replacementId = (int) $updated->json('data.id');

        $this->assertNotSame($originalId, $replacementId);
        $this->assertDatabaseHas('operations', ['id' => $originalId, 'state' => 'SUPERSEDED']);
        $this->assertDatabaseHas('transfer_legs', ['operation_id' => $originalId, 'state' => 'CANCELLED']);
        $this->assertDatabaseHas('financial_entries', ['operation_id' => $originalId, 'state' => 'CANCELLED']);
        $this->assertDatabaseCount('financial_entries', 4);
        $operationIds = collect($this->getJson('/api/operations')->assertOk()->json('data'))->pluck('id')->all();
        $this->assertNotContains($originalId, $operationIds);
        $this->assertContains($replacementId, $operationIds);

        $accounts = $this->getJson('/api/accounts')->assertOk()->json('data');
        $this->assertSame('0.0000', collect($accounts)->firstWhere('id', $oldOut->id)['current_balance']);
        $this->assertSame('0.0000', collect($accounts)->firstWhere('id', $oldIn->id)['current_balance']);
        $this->assertSame('-90.0000', collect($accounts)->firstWhere('id', $newOut->id)['current_balance']);
        $this->assertSame('90.0000', collect($accounts)->firstWhere('id', $newIn->id)['current_balance']);
    }
}
