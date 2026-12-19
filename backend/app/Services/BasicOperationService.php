<?php

declare(strict_types=1);

namespace App\Services;

use App\Exceptions\FinancialInvariantViolation;
use App\Models\Category;
use App\Models\FinancialAccount;
use App\Models\FinancialEntry;
use App\Models\Operation;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

final class BasicOperationService
{
    public function create(
        int $userId,
        string $nature,
        string $amount,
        ?int $accountId,
        int $categoryId,
        ?string $description,
        string $state,
        ?string $effectiveAt,
        ?string $plannedAt,
        ?string $idempotencyKey,
        ?int $plannedAccountId = null,
        ?string $transactionAt = null,
    ): Operation {
        if (bccomp($amount, '0', 4) <= 0) {
            throw new InvalidArgumentException('O valor deve ser positivo.');
        }

        return DB::transaction(function () use ($userId, $nature, $amount, $accountId, $categoryId, $description, $state, $effectiveAt, $plannedAt, $idempotencyKey, $plannedAccountId, $transactionAt): Operation {
            if ($idempotencyKey !== null) {
                $existing = Operation::query()
                    ->where('user_id', $userId)
                    ->where('idempotency_key', $idempotencyKey)
                    ->first();
                if ($existing !== null) {
                    return $existing->load(['entries', 'plannedAccount']);
                }
            }

            if (! in_array($state, ['REALIZED', 'PENDING'], true)) {
                throw new FinancialInvariantViolation('Estado de operação inválido.');
            }
            if ($state === 'REALIZED' && $accountId === null) {
                throw new FinancialInvariantViolation('Uma operação realizada exige uma conta ativa.');
            }
            if ($state === 'PENDING' && $accountId !== null) {
                throw new FinancialInvariantViolation('Uma operação pendente não pode ter destino financeiro associado.');
            }

            $account = $accountId !== null
                ? FinancialAccount::query()->lockForUpdate()->find($accountId)
                : null;
            $category = Category::query()->find($categoryId);
            $plannedAccount = $plannedAccountId !== null
                ? FinancialAccount::query()->lockForUpdate()->find($plannedAccountId)
                : null;
            if ($plannedAccountId !== null && ($state !== 'PENDING' || $nature !== 'EXPENSE')) {
                throw new FinancialInvariantViolation('A conta prevista só pode ser usada num gasto pendente.');
            }
            if ($plannedAccountId !== null && ($plannedAccount === null || $plannedAccount->user_id !== $userId || $plannedAccount->status !== 'ACTIVE')) {
                throw new FinancialInvariantViolation('A conta prevista não pertence ao utilizador ou não está ativa.');
            }
            if ($state === 'REALIZED' && ($account === null || $account->user_id !== $userId || $account->status !== 'ACTIVE')) {
                throw new FinancialInvariantViolation('A conta não pertence ao utilizador ou não está ativa.');
            }
            if ($category === null || $category->user_id !== $userId || $category->status !== 'ACTIVE' || $category->nature !== $nature) {
                throw new FinancialInvariantViolation('A categoria não pertence ao utilizador, não está ativa ou tem natureza incompatível.');
            }
            if ($state === 'REALIZED' && $effectiveAt === null) {
                throw new FinancialInvariantViolation('Uma operação realizada exige data efetiva.');
            }
            if ($state === 'REALIZED' && $effectiveAt !== null) {
                $this->assertEffectiveDateIsNotFuture($effectiveAt);
            }
            if ($state === 'PENDING' && $plannedAt === null) {
                throw new FinancialInvariantViolation('Uma operação pendente exige data prevista.');
            }

            $operation = Operation::query()->create([
                'user_id' => $userId,
                'category_id' => $categoryId,
                'account_id' => $accountId,
                'planned_account_id' => $plannedAccountId,
                'operation_type' => $nature,
                'description' => $description,
                'state' => $state,
                'amount' => $amount,
                'effective_at' => $effectiveAt,
                'planned_at' => $plannedAt,
                'transaction_at' => $transactionAt,
                'idempotency_key' => $idempotencyKey,
            ]);

            if ($state === 'REALIZED') {
                FinancialEntry::query()->create([
                    'user_id' => $userId,
                    'operation_id' => $operation->id,
                    'account_id' => $accountId,
                    'amount' => $amount,
                    'effect' => $nature === 'INCOME' ? 'INCREASE' : 'DECREASE',
                    'state' => 'REALIZED',
                    'effective_at' => $effectiveAt,
                ]);
            }

            return $operation->fresh()->load(['entries', 'plannedAccount']);
        });
    }

    public function update(int $userId, Operation $operation, array $data): Operation
    {
        return DB::transaction(function () use ($userId, $operation, $data): Operation {
            $operation = Operation::query()->lockForUpdate()->with('entries')->findOrFail($operation->id);
            if ($operation->user_id !== $userId || ! in_array($operation->operation_type, ['INCOME', 'EXPENSE'], true)) {
                throw new FinancialInvariantViolation('Este movimento não pode ser editado.');
            }
            if ($operation->installment()->exists() || $operation->recurrenceOccurrence()->exists()) {
                throw new FinancialInvariantViolation('Prestações e ocorrências recorrentes devem ser alteradas no respetivo fluxo.');
            }
            if (! in_array($operation->state, ['PENDING', 'REALIZED'], true)) {
                throw new FinancialInvariantViolation('Só movimentos pendentes ou realizados podem ser editados.');
            }

            // Backward compatibility: older clients may still send the current financial
            // values in PATCH. Accept them only as read-only snapshots, never as mutations.
            $readOnlyFields = [
                'state' => $operation->state,
                'account_id' => $operation->account_id !== null ? (int) $operation->account_id : null,
                'effective_at' => $operation->effective_at?->toDateString(),
            ];
            foreach ($readOnlyFields as $field => $persistedValue) {
                if (! array_key_exists($field, $data)) {
                    continue;
                }

                $providedValue = $data[$field];
                if ($field === 'account_id') {
                    $providedValue = $providedValue !== null ? (int) $providedValue : null;
                } elseif ($field === 'effective_at') {
                    $providedValue = $providedValue !== null && $providedValue !== ''
                        ? Carbon::parse($providedValue)->toDateString()
                        : null;
                }

                if ($providedValue !== $persistedValue) {
                    throw new FinancialInvariantViolation('O estado, a conta efetiva e a data efetiva são campos de leitura e não podem ser alterados pela edição.');
                }
                unset($data[$field]);
            }

            // Realized movements also accept unchanged legacy snapshots for their planned fields.
            if ($operation->state === 'REALIZED') {
                $readOnlyPlannedFields = [
                    'planned_at' => $operation->planned_at?->toDateString(),
                    'planned_account_id' => $operation->planned_account_id !== null ? (int) $operation->planned_account_id : null,
                ];
                foreach ($readOnlyPlannedFields as $field => $persistedValue) {
                    if (! array_key_exists($field, $data)) {
                        continue;
                    }

                    $providedValue = $data[$field];
                    if ($field === 'planned_at') {
                        $providedValue = $providedValue !== null && $providedValue !== ''
                            ? Carbon::parse($providedValue)->toDateString()
                            : null;
                    } elseif ($providedValue !== null) {
                        $providedValue = (int) $providedValue;
                    }

                    // Null from legacy forms means "no planned value"; preserve the
                    // persisted value rather than treating it as a request to clear it.
                    if ($providedValue !== null && $providedValue !== $persistedValue) {
                        throw new FinancialInvariantViolation('Um movimento realizado não pode alterar dados de previsão.');
                    }
                    unset($data[$field]);
                }
            }

            $nature = $operation->operation_type;
            $amount = (string) $data['amount'];
            if (bccomp($amount, '0', 4) <= 0) {
                throw new FinancialInvariantViolation('O valor deve ser positivo.');
            }

            $category = Category::query()->find($data['category_id']);
            if ($category === null || $category->user_id !== $userId || $category->status !== 'ACTIVE' || $category->nature !== $nature) {
                throw new FinancialInvariantViolation('A categoria não pertence ao utilizador, não está ativa ou tem natureza incompatível.');
            }

            if ($operation->state === 'PENDING') {
                if ($operation->entries->isNotEmpty()) {
                    throw new FinancialInvariantViolation('O movimento pendente já possui efeitos financeiros e não pode ser editado.');
                }
                $plannedAt = array_key_exists('planned_at', $data)
                    ? $data['planned_at']
                    : $operation->planned_at?->toDateTimeString();
                if (empty($plannedAt)) {
                    throw new FinancialInvariantViolation('Um movimento pendente exige data prevista.');
                }

                $plannedAccountId = array_key_exists('planned_account_id', $data)
                    ? ($data['planned_account_id'] !== null ? (int) $data['planned_account_id'] : null)
                    : ($operation->planned_account_id !== null ? (int) $operation->planned_account_id : null);
                if ($plannedAccountId !== null) {
                    $planned = FinancialAccount::query()->lockForUpdate()->find($plannedAccountId);
                    if ($nature !== 'EXPENSE' || $planned === null || $planned->user_id !== $userId || $planned->status !== 'ACTIVE') {
                        throw new FinancialInvariantViolation('A conta prevista não é válida para este gasto pendente.');
                    }
                }

                $operation->update([
                    'category_id' => (int) $category->id,
                    'description' => array_key_exists('description', $data) ? $data['description'] : $operation->description,
                    'amount' => $amount,
                    'planned_at' => $plannedAt,
                    'planned_account_id' => $plannedAccountId,
                    'transaction_at' => array_key_exists('transaction_at', $data)
                        ? $data['transaction_at']
                        : $operation->transaction_at,
                ]);

                return $operation->fresh()->load(['entries', 'plannedAccount', 'category', 'account']);
            }

            // A realized operation may receive informational corrections only.
            // Its amount, account, effective date and state are immutable here.
            if ($operation->entries->count() !== 1 || $operation->entries->first()->state !== 'REALIZED') {
                throw new FinancialInvariantViolation('O movimento realizado não tem exatamente um lançamento válido para correção.');
            }
            if (bccomp($amount, (string) $operation->amount, 4) !== 0) {
                throw new FinancialInvariantViolation('O valor de um movimento realizado não pode ser alterado na edição. Reverte o pagamento/recebimento para corrigir o efeito financeiro.');
            }
            // Read-only snapshots were validated and removed above; persisted financial
            // values are reused unchanged when creating the informational replacement.

            // Keep the original operation and entry as immutable financial history.
            // A replacement revision carries the same cash effect and may change only
            // description, category and the informational transaction date.
            $values = [
                'category_id' => (int) $category->id,
                'account_id' => (int) $operation->account_id,
                'planned_account_id' => $operation->planned_account_id,
                'description' => array_key_exists('description', $data) ? $data['description'] : $operation->description,
                'state' => 'REALIZED',
                'amount' => (string) $operation->amount,
                'effective_at' => $operation->effective_at,
                'planned_at' => $operation->planned_at,
                'transaction_at' => array_key_exists('transaction_at', $data)
                    ? $data['transaction_at']
                    : $operation->transaction_at,
            ];

            $operation->update(['state' => 'SUPERSEDED']);
            $operation->entries()->where('state', 'REALIZED')->update(['state' => 'CANCELLED']);
            $replacement = Operation::query()->create(array_merge($values, [
                'user_id' => $userId,
                'operation_type' => $nature,
                'source_operation_id' => $operation->id,
                'idempotency_key' => null,
            ]));

            FinancialEntry::query()->create([
                'user_id' => $userId,
                'operation_id' => $replacement->id,
                'account_id' => (int) $operation->account_id,
                'amount' => (string) $operation->amount,
                'effect' => $nature === 'INCOME' ? 'INCREASE' : 'DECREASE',
                'state' => 'REALIZED',
                'effective_at' => $operation->effective_at,
            ]);

            return $replacement->fresh()->load(['entries', 'plannedAccount', 'category', 'account', 'source']);
        });
    }

    public function cancelPending(int $userId, Operation $operation): Operation
    {
        return DB::transaction(function () use ($userId, $operation): Operation {
            $original = Operation::query()
                ->whereKey($operation->id)
                ->lockForUpdate()
                ->with('entries')
                ->firstOrFail();

            if ($original->user_id !== $userId || ! in_array($original->operation_type, ['INCOME', 'EXPENSE'], true)) {
                throw new FinancialInvariantViolation('Este movimento não pode ser excluído.');
            }
            if ($original->installment()->exists() || $original->recurrenceOccurrence()->exists()) {
                throw new FinancialInvariantViolation('Prestações e ocorrências recorrentes devem ser canceladas no respetivo fluxo.');
            }
            if ($original->state === 'CANCELLED') {
                return $original->fresh()->load(['entries', 'plannedAccount', 'category', 'account']);
            }
            if ($original->state !== 'PENDING' || $original->entries->isNotEmpty()) {
                throw new FinancialInvariantViolation('Só movimentos pendentes sem efeitos financeiros podem ser excluídos.');
            }

            // Keep the operation as a cancellation record; do not hard-delete financial history.
            $original->update(['state' => 'CANCELLED']);

            return $original->fresh()->load(['entries', 'plannedAccount', 'category', 'account']);
        });
    }

    public function reversePayment(int $userId, Operation $operation, string $idempotencyKey): Operation
    {
        return DB::transaction(function () use ($userId, $operation, $idempotencyKey): Operation {
            $payloadHash = hash('sha256', json_encode([
                'operation_id' => (int) $operation->id,
                'action' => 'REVERSE_PAYMENT',
            ], JSON_THROW_ON_ERROR));

            $existing = Operation::query()
                ->where('user_id', $userId)
                ->where('idempotency_key', $idempotencyKey)
                ->lockForUpdate()
                ->first();

            if ($existing !== null) {
                if (! in_array($existing->operation_type, ['INCOME', 'EXPENSE'], true)
                    || $existing->state !== 'PENDING'
                    || ! hash_equals((string) $existing->idempotency_payload_hash, $payloadHash)) {
                    throw new FinancialInvariantViolation('A chave de idempotência já foi utilizada com dados diferentes.');
                }

                return $existing->fresh()->load(['entries', 'plannedAccount', 'category', 'source']);
            }

            $original = Operation::query()
                ->whereKey($operation->id)
                ->lockForUpdate()
                ->with('entries')
                ->firstOrFail();

            if ($original->user_id !== $userId || ! in_array($original->operation_type, ['INCOME', 'EXPENSE'], true)) {
                throw new FinancialInvariantViolation('Este movimento não pode ter o pagamento revertido.');
            }
            if ($original->installment()->exists() || $original->recurrenceOccurrence()->exists()) {
                throw new FinancialInvariantViolation('Prestações e ocorrências recorrentes devem ser revertidas no respetivo fluxo.');
            }
            if ($original->state !== 'REALIZED') {
                throw new FinancialInvariantViolation('Só é possível reverter um movimento realizado.');
            }

            $realizedEntries = $original->entries()
                ->where('state', 'REALIZED')
                ->lockForUpdate()
                ->get();

            if ($realizedEntries->count() !== 1 || $original->entries->count() !== 1) {
                throw new FinancialInvariantViolation('O movimento não possui exatamente um lançamento efetivo reversível.');
            }

            $entry = $realizedEntries->first();

            $plannedAt = $original->planned_at?->toDateString()
                ?? $original->effective_at?->toDateString()
                ?? $original->transaction_at?->toDateString()
                ?? now()->toDateString();

            // Invalidate only the cash effect. Keep the original operation as an audit record.
            $original->update(['state' => 'SUPERSEDED']);
            $entry->update(['state' => 'CANCELLED']);

            $replacement = Operation::query()->create([
                'user_id' => $userId,
                'category_id' => $original->category_id,
                'account_id' => null,
                'planned_account_id' => $original->operation_type === 'EXPENSE' ? $original->planned_account_id : null,
                'operation_type' => $original->operation_type,
                'description' => $original->description,
                'notes' => $original->notes,
                'state' => 'PENDING',
                'amount' => $original->amount,
                'effective_at' => null,
                'planned_at' => $plannedAt,
                'transaction_at' => $original->transaction_at,
                'source_operation_id' => $original->id,
                'idempotency_key' => $idempotencyKey,
                'idempotency_payload_hash' => $payloadHash,
            ]);

            return $replacement->fresh()->load(['entries', 'plannedAccount', 'category', 'source']);
        });
    }

    public function confirm(int $userId, Operation $operation, int $accountId, string $effectiveAt): Operation
    {
        return DB::transaction(function () use ($userId, $operation, $accountId, $effectiveAt): Operation {
            $operation = Operation::query()->lockForUpdate()->with('entries')->findOrFail($operation->id);
            if ($operation->user_id !== $userId) {
                throw new FinancialInvariantViolation('A operação não pertence ao utilizador.');
            }
            if ($operation->installment()->exists()) {
                throw new FinancialInvariantViolation('Uma prestação deve ser paga através do endpoint próprio.');
            }
            if ($operation->state !== 'PENDING' || ! in_array($operation->operation_type, ['INCOME', 'EXPENSE'], true)) {
                throw new FinancialInvariantViolation('Apenas despesas e receitas pendentes podem ser confirmadas.');
            }
            $this->assertEffectiveDateIsNotFuture($effectiveAt);
            if ($operation->entries->isNotEmpty()) {
                throw new FinancialInvariantViolation('A operação já possui efeitos financeiros.');
            }

            $account = FinancialAccount::query()->lockForUpdate()->find($accountId);
            if ($account === null || $account->user_id !== $userId || $account->status !== 'ACTIVE') {
                throw new FinancialInvariantViolation('A conta de confirmação não pertence ao utilizador ou não está ativa.');
            }

            $operation->update(['account_id' => $accountId, 'state' => 'REALIZED', 'effective_at' => $effectiveAt]);
            FinancialEntry::query()->create([
                'user_id' => $userId,
                'operation_id' => $operation->id,
                'account_id' => $accountId,
                'amount' => $operation->amount,
                'effect' => $operation->operation_type === 'INCOME' ? 'INCREASE' : 'DECREASE',
                'state' => 'REALIZED',
                'effective_at' => $effectiveAt,
            ]);

            return $operation->fresh()->load(['entries', 'plannedAccount']);
        });
    }

    private function assertEffectiveDateIsNotFuture(string $effectiveAt): void
    {
        if (Carbon::parse($effectiveAt)->toDateString() > now()->toDateString()) {
            throw new FinancialInvariantViolation('A data efetiva não pode ser posterior a hoje.');
        }
    }
}
