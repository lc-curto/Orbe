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
            if ($operation->installment()->exists()) {
                throw new FinancialInvariantViolation('Uma prestação deve ser alterada através do plano associado.');
            }
            if (! in_array($operation->state, ['PENDING', 'REALIZED'], true)) {
                throw new FinancialInvariantViolation('Só movimentos pendentes ou realizados podem ser editados.');
            }

            if ($operation->state === 'REALIZED' && ($operation->entries->count() !== 1 || $operation->entries->first()->state !== 'REALIZED')) {
                throw new FinancialInvariantViolation('O movimento realizado não tem exatamente um lançamento válido para correção.');
            }
            if ($operation->state === 'PENDING' && $operation->entries->isNotEmpty()) {
                throw new FinancialInvariantViolation('O movimento pendente já possui efeitos financeiros e não pode ser editado.');
            }

            $requestedState = $data['state'] ?? null;
            if ($requestedState !== $operation->state) {
                $nextAction = $operation->state === 'REALIZED'
                    ? ($operation->operation_type === 'INCOME' ? 'Anular recebimento' : 'Anular pagamento')
                    : ($operation->operation_type === 'INCOME' ? 'Confirmar recebimento' : 'Confirmar pagamento');

                throw new FinancialInvariantViolation('O estado não pode ser alterado pela edição. Utiliza a ação «'.$nextAction.'» no detalhe do movimento.');
            }

            if ($operation->state === 'REALIZED') {
                $originalAccountId = (int) $operation->entries->first()->account_id;
                if ((int) ($data['account_id'] ?? 0) !== $originalAccountId) {
                    throw new FinancialInvariantViolation('A conta efetiva de um movimento realizado não pode ser alterada. Para corrigir o efeito financeiro, utiliza a ação de anulação própria.');
                }
            }

            $nature = $operation->operation_type;
            $state = $requestedState;
            $amount = (string) $data['amount'];
            if (bccomp($amount, '0', 4) <= 0) {
                throw new FinancialInvariantViolation('O valor deve ser positivo.');
            }
            if (($state === 'REALIZED' && empty($data['account_id'])) || ($state === 'PENDING' && ! empty($data['account_id']))) {
                throw new FinancialInvariantViolation('A conta efetiva é obrigatória apenas para movimentos realizados.');
            }
            $category = Category::query()->find($data['category_id']);
            if ($category === null || $category->user_id !== $userId || $category->status !== 'ACTIVE' || $category->nature !== $nature) {
                throw new FinancialInvariantViolation('A categoria não pertence ao utilizador, não está ativa ou tem natureza incompatível.');
            }
            $accountId = isset($data['account_id']) ? (int) $data['account_id'] : null;
            $account = $accountId !== null ? FinancialAccount::query()->lockForUpdate()->find($accountId) : null;
            if ($state === 'REALIZED' && ($account === null || $account->user_id !== $userId || $account->status !== 'ACTIVE')) {
                throw new FinancialInvariantViolation('A conta não pertence ao utilizador ou não está ativa.');
            }
            if ($state === 'REALIZED') {
                if (empty($data['effective_at'])) {
                    throw new FinancialInvariantViolation('Um movimento realizado exige data efetiva.');
                }
                $this->assertEffectiveDateIsNotFuture($data['effective_at']);
            } elseif (empty($data['planned_at'])) {
                throw new FinancialInvariantViolation('Um movimento pendente exige data prevista.');
            }

            $values = [
                'category_id' => (int) $category->id,
                'account_id' => $accountId,
                'planned_account_id' => isset($data['planned_account_id']) ? (int) $data['planned_account_id'] : null,
                'description' => $data['description'] ?? null,
                'state' => $state,
                'amount' => $amount,
                'effective_at' => $state === 'REALIZED' ? $data['effective_at'] : null,
                'planned_at' => $state === 'PENDING' ? $data['planned_at'] : null,
                'transaction_at' => $data['transaction_at'] ?? null,
            ];
            if ($values['planned_account_id'] !== null) {
                $planned = FinancialAccount::query()->lockForUpdate()->find($values['planned_account_id']);
                if ($state !== 'PENDING' || $nature !== 'EXPENSE' || $planned === null || $planned->user_id !== $userId || $planned->status !== 'ACTIVE') {
                    throw new FinancialInvariantViolation('A conta prevista não é válida para este gasto pendente.');
                }
            }

            if ($operation->state === 'REALIZED') {
                // Keep the original operation and entries as an internal audit record.
                $operation->update(['state' => 'SUPERSEDED']);
                $operation->entries()->where('state', 'REALIZED')->update(['state' => 'CANCELLED']);
                $operation = Operation::query()->create(array_merge($values, [
                    'user_id' => $userId,
                    'operation_type' => $nature,
                    'source_operation_id' => $operation->id,
                    'idempotency_key' => null,
                ]));
            } else {
                $operation->update($values);
            }

            if ($state === 'REALIZED') {
                FinancialEntry::query()->create([
                    'user_id' => $userId,
                    'operation_id' => $operation->id,
                    'account_id' => $accountId,
                    'amount' => $amount,
                    'effect' => $nature === 'INCOME' ? 'INCREASE' : 'DECREASE',
                    'state' => 'REALIZED',
                    'effective_at' => $data['effective_at'],
                ]);
            }

            return $operation->fresh()->load(['entries', 'plannedAccount', 'category', 'account']);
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

    public function deletePending(int $userId, Operation $operation): void
    {
        DB::transaction(function () use ($userId, $operation): void {
            $locked = Operation::query()
                ->whereKey($operation->id)
                ->lockForUpdate()
                ->with('entries')
                ->firstOrFail();

            if ($locked->user_id !== $userId || ! in_array($locked->operation_type, ['INCOME', 'EXPENSE'], true)) {
                throw new FinancialInvariantViolation('Este movimento não pode ser excluído.');
            }
            if ($locked->state !== 'PENDING') {
                throw new FinancialInvariantViolation('Só movimentos pendentes podem ser excluídos.');
            }
            if ($locked->installment()->exists() || $locked->recurrenceOccurrence()->exists()) {
                throw new FinancialInvariantViolation('Prestações e ocorrências recorrentes devem ser geridas pelo respetivo fluxo.');
            }
            if ($locked->entries->isNotEmpty()) {
                throw new FinancialInvariantViolation('Um movimento com efeitos financeiros não pode ser excluído.');
            }

            $locked->delete();
        });
    }

    public function reverseRealized(int $userId, Operation $operation, string $idempotencyKey): Operation
    {
        return DB::transaction(function () use ($userId, $operation, $idempotencyKey): Operation {
            $locked = Operation::query()
                ->whereKey($operation->id)
                ->lockForUpdate()
                ->with('entries')
                ->firstOrFail();

            if ($locked->user_id !== $userId || ! in_array($locked->operation_type, ['INCOME', 'EXPENSE'], true)) {
                throw new FinancialInvariantViolation('Este movimento não pode ser anulado.');
            }
            if ($locked->state !== 'REALIZED') {
                throw new FinancialInvariantViolation('Só movimentos realizados podem ser anulados.');
            }
            if ($locked->installment()->exists() || $locked->recurrenceOccurrence()->exists()) {
                throw new FinancialInvariantViolation('Prestações e ocorrências recorrentes devem ser geridas pelo respetivo fluxo.');
            }

            $oppositeNature = $locked->operation_type === 'EXPENSE' ? 'INCOME' : 'EXPENSE';
            $payloadHash = hash('sha256', json_encode([
                'source_operation_id' => $locked->id,
                'operation_type' => $oppositeNature,
                'amount' => (string) $locked->amount,
            ], JSON_THROW_ON_ERROR));

            $existing = Operation::query()
                ->where('user_id', $userId)
                ->where('idempotency_key', $idempotencyKey)
                ->lockForUpdate()
                ->first();

            if ($existing !== null) {
                if ((int) $existing->source_operation_id !== (int) $locked->id
                    || $existing->operation_type !== $oppositeNature
                    || ! hash_equals((string) $existing->idempotency_payload_hash, $payloadHash)) {
                    throw new FinancialInvariantViolation('A chave de idempotência já foi utilizada com dados diferentes.');
                }

                return $existing->fresh()->load(['entries', 'category', 'account']);
            }

            $alreadyAnnulled = Operation::query()
                ->where('user_id', $userId)
                ->where('source_operation_id', $locked->id)
                ->where('operation_type', $oppositeNature)
                ->where('state', 'REALIZED')
                ->exists();

            if ($alreadyAnnulled) {
                throw new FinancialInvariantViolation('Este movimento já possui uma anulação.');
            }

            if ($locked->entries->count() !== 1 || $locked->entries->first()->state !== 'REALIZED') {
                throw new FinancialInvariantViolation('O movimento não possui exatamente um lançamento financeiro válido para anulação.');
            }

            $originalEntry = $locked->entries->first();
            $expectedEffect = $locked->operation_type === 'EXPENSE' ? 'DECREASE' : 'INCREASE';
            if ($originalEntry->effect !== $expectedEffect
                || bccomp((string) $originalEntry->amount, (string) $locked->amount, 4) !== 0
                || $originalEntry->account_id === null) {
                throw new FinancialInvariantViolation('O lançamento financeiro original não pode ser anulado.');
            }

            $account = FinancialAccount::query()
                ->where('user_id', $userId)
                ->lockForUpdate()
                ->find($originalEntry->account_id);
            if ($account === null || $account->status !== 'ACTIVE') {
                throw new FinancialInvariantViolation('A conta original não pertence ao utilizador ou não está ativa.');
            }

            $categoryKey = $locked->operation_type === 'EXPENSE'
                ? 'income_expense_annulment'
                : 'expense_income_annulment';
            $categoryName = $locked->operation_type === 'EXPENSE'
                ? 'Anulação de despesas'
                : 'Anulação de rendimentos';

            $category = Category::query()
                ->where('user_id', $userId)
                ->where('system_key', $categoryKey)
                ->lockForUpdate()
                ->first();

            if ($category === null) {
                $category = Category::query()->create([
                    'user_id' => $userId,
                    'name' => $categoryName,
                    'nature' => $oppositeNature,
                    'status' => 'ACTIVE',
                    'classification' => 'VARIABLE',
                    'is_system' => true,
                    'system_key' => $categoryKey,
                ]);
            } elseif ($category->status !== 'ACTIVE' || $category->nature !== $oppositeNature) {
                throw new FinancialInvariantViolation('A categoria interna de anulação não está disponível.');
            }

            $effectiveAt = now()->toDateString();
            $compensation = Operation::query()->create([
                'user_id' => $userId,
                'category_id' => $category->id,
                'account_id' => $account->id,
                'operation_type' => $oppositeNature,
                'description' => ($locked->operation_type === 'EXPENSE' ? 'Anulação de despesa — ' : 'Anulação de rendimento — ').($locked->description ?: ($locked->operation_type === 'EXPENSE' ? 'despesa' : 'rendimento')),
                'state' => 'REALIZED',
                'amount' => $locked->amount,
                'effective_at' => $effectiveAt,
                'transaction_at' => $effectiveAt,
                'source_operation_id' => $locked->id,
                'idempotency_key' => $idempotencyKey,
                'idempotency_payload_hash' => $payloadHash,
            ]);

            FinancialEntry::query()->create([
                'user_id' => $userId,
                'operation_id' => $compensation->id,
                'account_id' => $account->id,
                'amount' => $locked->amount,
                'effect' => $oppositeNature === 'INCOME' ? 'INCREASE' : 'DECREASE',
                'state' => 'REALIZED',
                'effective_at' => $effectiveAt,
            ]);

            return $compensation->fresh()->load(['entries', 'category', 'account', 'source']);
        });
    }

    private function assertEffectiveDateIsNotFuture(string $effectiveAt): void
    {
        if (Carbon::parse($effectiveAt)->toDateString() > now()->toDateString()) {
            throw new FinancialInvariantViolation('A data efetiva não pode ser posterior a hoje.');
        }
    }
}
