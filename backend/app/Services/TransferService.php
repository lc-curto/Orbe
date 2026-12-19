<?php

declare(strict_types=1);

namespace App\Services;

use App\Exceptions\FinancialInvariantViolation;
use App\Models\FinancialAccount;
use App\Models\FinancialEntry;
use App\Models\Operation;
use App\Models\TransferLeg;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

final class TransferService
{
    public function create(int $userId, string $amount, array $legs, ?string $description, ?string $idempotencyKey): Operation
    {
        if (bccomp($amount, '0', 4) <= 0 || ! isset($legs['out'], $legs['in'])) {
            throw new InvalidArgumentException('A transferência exige valor positivo e duas pernas.');
        }
        if ((int) $legs['out']['account_id'] === (int) $legs['in']['account_id']) {
            throw new FinancialInvariantViolation('A origem e o destino devem ser contas diferentes.');
        }

        return DB::transaction(function () use ($userId, $amount, $legs, $description, $idempotencyKey): Operation {
            if ($idempotencyKey !== null) {
                $existing = Operation::query()->where('user_id', $userId)->where('idempotency_key', $idempotencyKey)->first();
                if ($existing !== null) {
                    if ($existing->operation_type !== 'TRANSFER') {
                        throw new FinancialInvariantViolation('A chave de idempotência já foi usada por outra natureza de operação.');
                    }

                    return $existing->load('transferLegs', 'entries');
                }
            }

            $accountIds = [(int) $legs['out']['account_id'], (int) $legs['in']['account_id']];
            sort($accountIds);
            $accounts = FinancialAccount::query()->whereIn('id', $accountIds)->lockForUpdate()->get()->keyBy('id');
            foreach ($accountIds as $accountId) {
                $account = $accounts->get($accountId);
                if ($account === null || $account->user_id !== $userId) {
                    throw new FinancialInvariantViolation('As contas da transferência devem pertencer ao utilizador.');
                }
            }

            $this->validateLeg($legs['out']);
            $this->validateLeg($legs['in']);
            $operationState = $this->operationState($legs['out']['state'], $legs['in']['state']);
            $operation = Operation::query()->create([
                'user_id' => $userId,
                'operation_type' => 'TRANSFER',
                'description' => $description,
                'state' => $operationState,
                'amount' => $amount,
                'idempotency_key' => $idempotencyKey,
            ]);

            foreach (['out' => 'OUT', 'in' => 'IN'] as $key => $direction) {
                $leg = $legs[$key];
                $transferLeg = TransferLeg::query()->create([
                    'user_id' => $userId, 'operation_id' => $operation->id, 'account_id' => $leg['account_id'],
                    'direction' => $direction, 'state' => $leg['state'], 'amount' => $amount,
                    'effective_at' => $leg['effective_at'] ?? null, 'planned_at' => $leg['planned_at'] ?? null,
                ]);
                if ($leg['state'] === 'REALIZED') {
                    $this->postLeg($userId, $operation, $transferLeg);
                }
            }

            return $operation->fresh()->load('transferLegs', 'entries');
        });
    }

    public function cancel(int $userId, Operation $operation): Operation
    {
        return DB::transaction(function () use ($userId, $operation): Operation {
            $original = Operation::query()->lockForUpdate()->with(['transferLegs', 'entries'])->findOrFail($operation->id);
            if ($original->user_id !== $userId || $original->operation_type !== 'TRANSFER') {
                throw new FinancialInvariantViolation('Esta transferência não pertence ao utilizador.');
            }
            if ($original->state === 'CANCELLED') {
                return $original->fresh()->load('transferLegs.account', 'entries.account');
            }
            if (! in_array($original->state, ['PENDING', 'PARTIAL', 'REALIZED'], true)
                || $original->transferLegs->count() !== 2) {
                throw new FinancialInvariantViolation('Esta transferência já não pode ser cancelada.');
            }

            $incoming = $original->transferLegs->firstWhere('direction', 'IN');
            $outgoing = $original->transferLegs->firstWhere('direction', 'OUT');
            if ($incoming === null || $outgoing === null) {
                throw new FinancialInvariantViolation('As duas contas da transferência não foram identificadas.');
            }

            $expectedState = $this->operationState($outgoing->state, $incoming->state);
            if ($original->state !== $expectedState) {
                throw new FinancialInvariantViolation('O estado da transferência não corresponde às suas pernas.');
            }

            $realizedLegs = collect([$outgoing, $incoming])
                ->filter(fn (TransferLeg $leg): bool => $leg->state === 'REALIZED')
                ->values();
            $realizedEntries = $original->entries->where('state', 'REALIZED')->values();
            if ($realizedEntries->count() !== $realizedLegs->count()) {
                throw new FinancialInvariantViolation('Os lançamentos financeiros não correspondem às pernas realizadas da transferência.');
            }

            if ($realizedLegs->isNotEmpty()) {
                $accountIds = $realizedLegs->pluck('account_id')->map(fn ($id): int => (int) $id)->unique()->sort()->values();
                $accounts = FinancialAccount::query()->whereIn('id', $accountIds)->lockForUpdate()->get()->keyBy('id');
                foreach ($accountIds as $accountId) {
                    $account = $accounts->get($accountId);
                    if ($account === null || $account->user_id !== $userId || $account->status !== 'ACTIVE') {
                        throw new FinancialInvariantViolation('As contas com efeitos realizados devem pertencer ao utilizador e estar ativas.');
                    }
                }

                foreach ($realizedLegs as $leg) {
                    $expectedEffect = $leg->direction === 'IN' ? 'INCREASE' : 'DECREASE';
                    $matchingEntry = $realizedEntries->first(fn (FinancialEntry $entry): bool => (int) $entry->account_id === (int) $leg->account_id
                        && $entry->effect === $expectedEffect
                        && bccomp((string) $entry->amount, (string) $leg->amount, 4) === 0
                    );
                    if ($matchingEntry === null) {
                        throw new FinancialInvariantViolation('Os lançamentos financeiros não correspondem às pernas da transferência.');
                    }
                }
            }

            // Only a realized incoming leg removes money from an account during cancellation.
            // Check that the credited amount is still available before invalidating it.
            if ($incoming->state === 'REALIZED') {
                $destinationBalance = (string) FinancialEntry::query()
                    ->where('user_id', $userId)
                    ->where('account_id', $incoming->account_id)
                    ->where('state', 'REALIZED')
                    ->selectRaw("COALESCE(SUM(CASE WHEN effect = 'INCREASE' THEN amount ELSE -amount END), 0) as balance")
                    ->value('balance');
                if (bccomp($destinationBalance, (string) $incoming->amount, 4) < 0) {
                    throw new FinancialInvariantViolation('Não é possível cancelar: a conta de destino já não tem saldo suficiente para reverter esta transferência.');
                }
            }

            // Cancel both legs, but retain the operation and all entries for the audit history.
            $original->transferLegs()->whereIn('state', ['PENDING', 'REALIZED'])->update(['state' => 'CANCELLED']);
            $original->entries()->where('state', 'REALIZED')->update(['state' => 'CANCELLED']);
            $original->update(['state' => 'CANCELLED']);

            return $original->fresh()->load('transferLegs.account', 'entries.account');
        });
    }

    public function update(int $userId, Operation $operation, string $amount, array $legs, ?string $description): Operation
    {
        return DB::transaction(function () use ($userId, $operation, $amount, $legs, $description): Operation {
            $original = Operation::query()->lockForUpdate()->with('transferLegs', 'entries')->findOrFail($operation->id);
            if ($original->user_id !== $userId || $original->operation_type !== 'TRANSFER' || ! in_array($original->state, ['PENDING', 'PARTIAL', 'REALIZED'], true)) {
                throw new FinancialInvariantViolation('Esta transferência não pode ser editada.');
            }
            $realizedLegs = $original->transferLegs->where('state', 'REALIZED')->values();
            $remainingEntries = $original->entries->where('state', 'REALIZED')->values();
            foreach ($realizedLegs as $realizedLeg) {
                $expectedEffect = $realizedLeg->direction === 'IN' ? 'INCREASE' : 'DECREASE';
                $entryIndex = $remainingEntries->search(fn (FinancialEntry $entry): bool => (int) $entry->account_id === (int) $realizedLeg->account_id
                    && $entry->effect === $expectedEffect
                    && bccomp((string) $entry->amount, (string) $realizedLeg->amount, 4) === 0
                );
                if ($entryIndex === false) {
                    throw new FinancialInvariantViolation('As pernas realizadas não correspondem aos lançamentos financeiros da transferência.');
                }
                $remainingEntries->forget($entryIndex);
            }
            if ($remainingEntries->isNotEmpty()) {
                throw new FinancialInvariantViolation('A transferência possui lançamentos realizados sem perna correspondente.');
            }
            $original->update(['state' => 'SUPERSEDED']);
            $original->transferLegs()->update(['state' => 'CANCELLED']);
            $original->entries()->where('state', 'REALIZED')->update(['state' => 'CANCELLED']);

            $replacement = $this->create($userId, $amount, $legs, $description, null);
            $replacement->update(['source_operation_id' => $original->id]);

            return $replacement->fresh()->load('transferLegs.account', 'entries.account');
        });
    }

    public function confirm(int $userId, Operation $operation, TransferLeg $leg, string $effectiveAt): Operation
    {
        return DB::transaction(function () use ($userId, $operation, $leg, $effectiveAt): Operation {
            $operation = Operation::query()->lockForUpdate()->findOrFail($operation->id);
            $leg = TransferLeg::query()->lockForUpdate()->findOrFail($leg->id);
            $this->assertOwnership($userId, $operation, $leg);
            if ($leg->state !== 'PENDING') {
                throw new FinancialInvariantViolation('Apenas uma perna pendente pode ser confirmada.');
            }
            $account = FinancialAccount::query()->lockForUpdate()->find($leg->account_id);
            if ($account === null || $account->status !== 'ACTIVE') {
                throw new FinancialInvariantViolation('A conta da perna não está ativa.');
            }
            $leg->update(['state' => 'REALIZED', 'effective_at' => $effectiveAt]);
            $this->postLeg($userId, $operation, $leg);
            $this->refreshOperationState($operation);

            return $operation->fresh()->load('transferLegs', 'entries');
        });
    }

    private function validateLeg(array $leg): void
    {
        if (! in_array($leg['state'], ['PENDING', 'REALIZED'], true)) {
            throw new FinancialInvariantViolation('Estado de perna inválido.');
        }
        if ($leg['state'] === 'REALIZED' && empty($leg['effective_at'])) {
            throw new FinancialInvariantViolation('Perna realizada exige data efetiva.');
        }
        if ($leg['state'] === 'REALIZED' && Carbon::parse($leg['effective_at'])->toDateString() > now()->toDateString()) {
            throw new FinancialInvariantViolation('A data efetiva da transferência não pode ser posterior a hoje.');
        }
        if ($leg['state'] === 'PENDING' && empty($leg['planned_at'])) {
            throw new FinancialInvariantViolation('Perna pendente exige data prevista.');
        }
    }

    private function postLeg(int $userId, Operation $operation, TransferLeg $leg): void
    {
        if (FinancialEntry::query()->where('operation_id', $operation->id)->where('account_id', $leg->account_id)->exists()) {
            return;
        }
        FinancialEntry::query()->create([
            'user_id' => $userId, 'operation_id' => $operation->id, 'account_id' => $leg->account_id,
            'amount' => $leg->amount, 'effect' => $leg->direction === 'IN' ? 'INCREASE' : 'DECREASE',
            'state' => 'REALIZED', 'effective_at' => $leg->effective_at,
        ]);
    }

    private function assertOwnership(int $userId, Operation $operation, TransferLeg $leg): void
    {
        if ($operation->user_id !== $userId || $leg->user_id !== $userId || $leg->operation_id !== $operation->id || $operation->operation_type !== 'TRANSFER') {
            throw new FinancialInvariantViolation('A transferência não pertence ao utilizador ou a perna é inválida.');
        }
    }

    private function refreshOperationState(Operation $operation): void
    {
        $states = $operation->transferLegs()->pluck('state')->all();
        $operation->update(['state' => $this->operationState($states[0], $states[1])]);
    }

    private function operationState(string $out, string $in): string
    {
        if ($out === 'REALIZED' && $in === 'REALIZED') {
            return 'REALIZED';
        }
        if ($out === 'CANCELLED' && $in === 'CANCELLED') {
            return 'CANCELLED';
        }
        if ($out === 'PENDING' && $in === 'PENDING') {
            return 'PENDING';
        }

        return 'PARTIAL';
    }
}
