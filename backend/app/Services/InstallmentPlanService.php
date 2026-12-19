<?php

declare(strict_types=1);

namespace App\Services;

use App\Exceptions\FinancialInvariantViolation;
use App\Models\Category;
use App\Models\FinancialAccount;
use App\Models\FinancialEntry;
use App\Models\Installment;
use App\Models\InstallmentPlan;
use App\Models\InstallmentPlanChange;
use App\Models\InstallmentPlanChangeItem;
use App\Models\Operation;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

final class InstallmentPlanService
{
    public function create(int $userId, array $data): InstallmentPlan
    {
        return DB::transaction(function () use ($userId, $data): InstallmentPlan {
            User::query()->lockForUpdate()->findOrFail($userId);

            $amount = bcadd((string) $data['total_amount'], '0', 2);
            $count = (int) $data['installments_count'];
            $firstDueAt = Carbon::parse($data['first_due_at'])->toDateString();
            $incurredAt = Carbon::parse($data['incurred_at'])->toDateString();
            if ($firstDueAt < $incurredAt) {
                throw new FinancialInvariantViolation('O primeiro vencimento não pode ser anterior à data da despesa.');
            }
            $firstPaid = (bool) ($data['first_installment_paid'] ?? false);
            $accountId = $firstPaid ? (int) $data['account_id'] : null;
            $paidAt = $firstPaid ? Carbon::parse($data['paid_at'])->toDateString() : null;
            if ($firstPaid && $paidAt < $incurredAt) {
                throw new FinancialInvariantViolation('A data do pagamento inicial não pode ser anterior à data da despesa.');
            }
            $payloadHash = $this->payloadHash([
                'category_id' => (int) $data['category_id'],
                'description' => $data['description'] ?? null,
                'total_amount' => $amount,
                'installments_count' => $count,
                'first_due_at' => $firstDueAt,
                'incurred_at' => $incurredAt,
                'first_installment_paid' => $firstPaid,
                'account_id' => $accountId,
                'paid_at' => $paidAt,
            ]);

            $existing = InstallmentPlan::query()
                ->where('user_id', $userId)
                ->where('idempotency_key', $data['idempotency_key'])
                ->lockForUpdate()
                ->first();

            if ($existing !== null) {
                if (! hash_equals($existing->idempotency_payload_hash, $payloadHash)) {
                    throw new FinancialInvariantViolation('A chave de idempotência já foi utilizada com dados diferentes.');
                }

                return $existing->load(['category', 'installments.operation.entries']);
            }

            $minimumAmount = bcmul('0.01', (string) $count, 2);
            if (bccomp($amount, $minimumAmount, 2) < 0 || $count < 2 || $count > 120) {
                throw new FinancialInvariantViolation('O valor ou a quantidade de prestações é inválido.');
            }

            $category = Category::query()->where('user_id', $userId)->where('status', 'ACTIVE')->find($data['category_id']);
            if ($category === null || $category->nature !== 'EXPENSE') {
                throw new FinancialInvariantViolation('A categoria selecionada não é uma categoria de despesa ativa do utilizador.');
            }

            if ($firstPaid) {
                $this->assertEffectiveDate($paidAt);
                $account = FinancialAccount::query()->where('user_id', $userId)->lockForUpdate()->find($accountId);
                if ($account === null || $account->status !== 'ACTIVE') {
                    throw new FinancialInvariantViolation('A conta da primeira prestação não pertence ao utilizador ou não está ativa.');
                }
            }

            $plan = InstallmentPlan::query()->create([
                'user_id' => $userId,
                'category_id' => $category->id,
                'description' => $data['description'] ?? null,
                'incurred_at' => $incurredAt,
                'total_amount' => $amount,
                'installments_count' => $count,
                'first_due_at' => $firstDueAt,
                'due_day' => Carbon::parse($firstDueAt)->day,
                'frequency' => 'MONTHLY',
                'state' => 'ACTIVE',
                'idempotency_key' => $data['idempotency_key'],
                'idempotency_payload_hash' => $payloadHash,
            ]);

            $amounts = $this->splitAmount($amount, $count);
            $dueDates = $this->monthlyDueDates($firstDueAt, $count);

            foreach ($amounts as $index => $installmentAmount) {
                $sequence = $index + 1;
                $isFirstPaid = $sequence === 1 && $firstPaid;
                $operation = Operation::query()->create([
                    'user_id' => $userId,
                    'category_id' => $category->id,
                    'account_id' => $isFirstPaid ? $accountId : null,
                    'operation_type' => 'EXPENSE',
                    'description' => $data['description'] ?? 'Despesa parcelada',
                    'state' => $isFirstPaid ? 'REALIZED' : 'PENDING',
                    'amount' => $installmentAmount,
                    'effective_at' => $isFirstPaid ? $paidAt : null,
                    'planned_at' => $isFirstPaid ? null : $dueDates[$index],
                    'transaction_at' => $isFirstPaid ? $paidAt : $dueDates[$index],
                ]);

                if ($isFirstPaid) {
                    FinancialEntry::query()->create([
                        'user_id' => $userId,
                        'operation_id' => $operation->id,
                        'account_id' => $accountId,
                        'amount' => $installmentAmount,
                        'effect' => 'DECREASE',
                        'state' => 'REALIZED',
                        'effective_at' => $paidAt,
                    ]);
                }

                $plan->installments()->create([
                    'operation_id' => $operation->id,
                    'sequence' => $sequence,
                    'amount' => $installmentAmount,
                    'due_at' => $dueDates[$index],
                    'state' => $isFirstPaid ? 'PAID' : 'PENDING',
                ]);
            }

            if ($firstPaid && $count === 1) {
                $plan->update(['state' => 'COMPLETED']);
            }

            return $plan->fresh()->load(['category', 'installments.operation.entries']);
        });
    }

    public function updatePending(int $userId, int $planId, string $remainingAmount, string $nextDueAt, string $idempotencyKey): InstallmentPlan
    {
        return DB::transaction(function () use ($userId, $planId, $remainingAmount, $nextDueAt, $idempotencyKey): InstallmentPlan {
            User::query()->lockForUpdate()->findOrFail($userId);

            $amount = bcadd($remainingAmount, '0', 2);
            $dueAt = Carbon::parse($nextDueAt)->toDateString();
            $payloadHash = $this->payloadHash([
                'plan_id' => $planId,
                'remaining_amount' => $amount,
                'next_due_at' => $dueAt,
            ]);

            $existing = InstallmentPlanChange::query()
                ->where('user_id', $userId)
                ->where('idempotency_key', $idempotencyKey)
                ->lockForUpdate()
                ->first();

            if ($existing !== null) {
                if (! hash_equals($existing->idempotency_payload_hash, $payloadHash)) {
                    throw new FinancialInvariantViolation('A chave de idempotência já foi utilizada com dados diferentes.');
                }

                return InstallmentPlan::query()->where('user_id', $userId)->with(['category', 'installments.operation.entries', 'changes.items'])->findOrFail($planId);
            }

            if ($dueAt < now()->toDateString()) {
                throw new FinancialInvariantViolation('A próxima prestação tem de ter uma data igual ou posterior a hoje.');
            }

            $plan = InstallmentPlan::query()
                ->where('user_id', $userId)
                ->lockForUpdate()
                ->findOrFail($planId);

            $allInstallments = $plan->installments()->orderBy('sequence')->lockForUpdate()->get();
            // The editable set is defined by financial state, not by due date.
            // Overdue-but-unpaid installments are still pending obligations and
            // must be included. Paid and cancelled installments are immutable history.
            $pendingInstallments = $allInstallments
                ->filter(fn (Installment $item): bool => $item->state === 'PENDING')
                ->values();

            if ($pendingInstallments->isEmpty()) {
                throw new FinancialInvariantViolation('O plano não tem prestações pendentes para alterar.');
            }

            $minimumAmount = bcmul('0.01', (string) $pendingInstallments->count(), 2);
            if (bccomp($amount, $minimumAmount, 2) < 0) {
                throw new FinancialInvariantViolation('O valor restante tem de permitir pelo menos 0,01 por prestação pendente.');
            }

            $currentPendingAmount = '0.00';
            $fixedAmount = '0.00';
            foreach ($allInstallments as $item) {
                // Cancelled installments stay in the audit history but no longer contribute to the plan total.
                if ($item->state === 'CANCELLED') {
                    continue;
                }
                if ($pendingInstallments->contains('id', $item->id)) {
                    $currentPendingAmount = bcadd($currentPendingAmount, (string) $item->amount, 2);
                } else {
                    // Only PAID installments contribute to the fixed, already-realized amount.
                    $fixedAmount = bcadd($fixedAmount, (string) $item->amount, 2);
                }
            }

            $newPlanTotal = bcadd($fixedAmount, $amount, 2);
            if (bccomp($newPlanTotal, '999999999999999.99', 2) > 0) {
                throw new FinancialInvariantViolation('O novo total do plano excede o limite monetário suportado.');
            }
            $firstCurrentPendingDue = $pendingInstallments->first()->due_at->toDateString();
            if (bccomp($currentPendingAmount, $amount, 2) === 0 && $firstCurrentPendingDue === $dueAt) {
                throw new FinancialInvariantViolation('Não existem alterações a aplicar ao plano.');
            }

            $anchorDay = $dueAt === $firstCurrentPendingDue
                ? (int) ($plan->due_day ?? Carbon::parse($plan->first_due_at)->day)
                : Carbon::parse($dueAt)->day;
            $newAmounts = $this->splitAmount($amount, $pendingInstallments->count());
            $newDates = $this->monthlyDueDates($dueAt, $pendingInstallments->count(), $anchorDay);

            $change = InstallmentPlanChange::query()->create([
                'user_id' => $userId,
                'installment_plan_id' => $plan->id,
                'old_total_amount' => $plan->total_amount,
                'new_total_amount' => $newPlanTotal,
                'remaining_amount' => $amount,
                'next_due_at' => $dueAt,
                'idempotency_key' => $idempotencyKey,
                'idempotency_payload_hash' => $payloadHash,
            ]);

            foreach ($pendingInstallments as $index => $installment) {
                $operation = Operation::query()
                    ->where('user_id', $userId)
                    ->lockForUpdate()
                    ->findOrFail($installment->operation_id);

                if ($operation->state !== 'PENDING' || $operation->entries()->exists()) {
                    throw new FinancialInvariantViolation('Uma prestação selecionada deixou de estar pendente e não pode ser alterada.');
                }

                $newAmount = $newAmounts[$index];
                $newDate = $newDates[$index];

                InstallmentPlanChangeItem::query()->create([
                    'installment_plan_change_id' => $change->id,
                    'installment_id' => $installment->id,
                    'old_amount' => $installment->amount,
                    'new_amount' => $newAmount,
                    'old_due_at' => $installment->due_at->toDateString(),
                    'new_due_at' => $newDate,
                ]);

                $installment->update(['amount' => $newAmount, 'due_at' => $newDate]);
                $operation->update([
                    'amount' => $newAmount,
                    'planned_at' => $newDate,
                    'transaction_at' => $newDate,
                ]);
            }

            $plan->update(['total_amount' => $newPlanTotal, 'due_day' => $anchorDay]);

            return $plan->fresh()->load(['category', 'installments.operation.entries', 'changes.items']);
        });
    }

    /**
     * @deprecated Kept as a compatibility alias for integrations using the previous method name.
     */
    public function updateFuture(int $userId, int $planId, string $remainingAmount, string $nextDueAt, string $idempotencyKey): InstallmentPlan
    {
        return $this->updatePending($userId, $planId, $remainingAmount, $nextDueAt, $idempotencyKey);
    }

    public function cancelPending(int $userId, int $installmentId): Installment
    {
        return DB::transaction(function () use ($userId, $installmentId): Installment {
            User::query()->lockForUpdate()->findOrFail($userId);

            $installment = Installment::query()
                ->whereHas('plan', fn ($query) => $query->where('user_id', $userId))
                ->lockForUpdate()
                ->findOrFail($installmentId);

            if ($installment->state === 'CANCELLED') {
                return $installment->fresh()->load(['plan', 'operation.entries']);
            }
            if ($installment->state !== 'PENDING') {
                throw new FinancialInvariantViolation('Só é possível cancelar uma prestação pendente.');
            }

            $plan = $installment->plan()->lockForUpdate()->firstOrFail();
            $operation = Operation::query()
                ->where('user_id', $userId)
                ->lockForUpdate()
                ->findOrFail($installment->operation_id);

            if ($operation->operation_type !== 'EXPENSE' || $operation->state !== 'PENDING' || $operation->entries()->exists()) {
                throw new FinancialInvariantViolation('A prestação possui efeitos financeiros ou não está pendente para cancelamento.');
            }

            $newPlanTotal = bcsub((string) $plan->total_amount, (string) $installment->amount, 4);
            if (bccomp($newPlanTotal, '0.0000', 4) < 0) {
                throw new FinancialInvariantViolation('O cancelamento excede o total atual do plano.');
            }

            // Preserve both records as cancelled history and remove the obligation from the plan total.
            $operation->update(['state' => 'CANCELLED']);
            $installment->update(['state' => 'CANCELLED']);

            $hasPendingInstallments = $plan->installments()->where('state', 'PENDING')->exists();
            $plan->update([
                'total_amount' => $newPlanTotal,
                'state' => $hasPendingInstallments ? 'ACTIVE' : 'CANCELLED',
            ]);

            return $installment->fresh()->load(['plan', 'operation.entries']);
        });
    }

    public function pay(int $userId, int $installmentId, int $accountId, string $paidAt, string $idempotencyKey): Installment
    {
        return DB::transaction(function () use ($userId, $installmentId, $accountId, $paidAt, $idempotencyKey): Installment {
            User::query()->lockForUpdate()->findOrFail($userId);
            $payloadHash = $this->payloadHash([
                'installment_id' => $installmentId,
                'account_id' => $accountId,
                'paid_at' => $paidAt,
            ]);

            $existingOperation = Operation::query()
                ->where('user_id', $userId)
                ->where('idempotency_key', $idempotencyKey)
                ->lockForUpdate()
                ->first();

            if ($existingOperation !== null) {
                if ($existingOperation->operation_type !== 'EXPENSE'
                    || ! hash_equals((string) $existingOperation->idempotency_payload_hash, $payloadHash)) {
                    throw new FinancialInvariantViolation('A chave de idempotência já foi utilizada com dados diferentes.');
                }

                return Installment::query()->where('operation_id', $existingOperation->id)->with(['plan', 'operation.entries'])->firstOrFail();
            }

            $installment = Installment::query()
                ->whereHas('plan', fn ($query) => $query->where('user_id', $userId))
                ->lockForUpdate()
                ->findOrFail($installmentId);
            if ($installment->state !== 'PENDING') {
                throw new FinancialInvariantViolation('A prestação já não está pendente.');
            }

            $plan = $installment->plan()->lockForUpdate()->firstOrFail();
            $this->assertEffectiveDate($paidAt);
            if ($plan->incurred_at !== null && $paidAt < $plan->incurred_at->toDateString()) {
                throw new FinancialInvariantViolation('A data do pagamento não pode ser anterior à data da despesa.');
            }
            $account = FinancialAccount::query()->where('user_id', $userId)->lockForUpdate()->find($accountId);
            if ($account === null || $account->status !== 'ACTIVE') {
                throw new FinancialInvariantViolation('A conta selecionada não pertence ao utilizador ou não está ativa.');
            }

            $operation = Operation::query()->where('user_id', $userId)->lockForUpdate()->findOrFail($installment->operation_id);
            if ($operation->state !== 'PENDING' || $operation->operation_type !== 'EXPENSE' || $operation->entries()->exists()) {
                throw new FinancialInvariantViolation('A operação da prestação não está num estado válido para pagamento.');
            }

            $operation->update([
                'account_id' => $account->id,
                'state' => 'REALIZED',
                'effective_at' => $paidAt,
                'planned_at' => null,
                'transaction_at' => $paidAt,
                'idempotency_key' => $idempotencyKey,
                'idempotency_payload_hash' => $payloadHash,
            ]);
            FinancialEntry::query()->create([
                'user_id' => $userId,
                'operation_id' => $operation->id,
                'account_id' => $account->id,
                'amount' => $installment->amount,
                'effect' => 'DECREASE',
                'state' => 'REALIZED',
                'effective_at' => $paidAt,
            ]);
            $installment->update(['state' => 'PAID']);

            if (! $plan->installments()->where('state', 'PENDING')->exists()) {
                $plan->update(['state' => 'COMPLETED']);
            }

            return $installment->fresh()->load(['plan', 'operation.entries']);
        });
    }

    public function reversePayment(int $userId, int $installmentId, string $idempotencyKey): Installment
    {
        return DB::transaction(function () use ($userId, $installmentId, $idempotencyKey): Installment {
            User::query()->lockForUpdate()->findOrFail($userId);
            $payloadHash = $this->payloadHash(['installment_id' => $installmentId, 'action' => 'REVERSE_PAYMENT']);

            $existing = Operation::query()->where('user_id', $userId)->where('idempotency_key', $idempotencyKey)->lockForUpdate()->first();
            if ($existing !== null) {
                if ($existing->operation_type !== 'EXPENSE' || $existing->state !== 'PENDING'
                    || ! hash_equals((string) $existing->idempotency_payload_hash, $payloadHash)) {
                    throw new FinancialInvariantViolation('A chave de idempotência já foi utilizada com dados diferentes.');
                }

                return Installment::query()->where('operation_id', $existing->id)->with(['plan', 'operation.entries'])->firstOrFail();
            }

            $installment = Installment::query()
                ->whereHas('plan', fn ($query) => $query->where('user_id', $userId))
                ->lockForUpdate()
                ->findOrFail($installmentId);
            if ($installment->state !== 'PAID') {
                throw new FinancialInvariantViolation('Só é possível reverter uma prestação paga.');
            }

            $plan = $installment->plan()->lockForUpdate()->firstOrFail();
            if ($plan->state !== 'COMPLETED' || $installment->sequence !== $plan->installments_count) {
                throw new FinancialInvariantViolation('Só é possível reverter o pagamento da última prestação de um plano concluído.');
            }

            $original = Operation::query()->where('user_id', $userId)->lockForUpdate()->findOrFail($installment->operation_id);
            $entry = $original->entries()->where('state', 'REALIZED')->lockForUpdate()->first();
            if ($original->state !== 'REALIZED' || $entry === null || $original->entries()->where('state', 'REALIZED')->count() !== 1) {
                throw new FinancialInvariantViolation('O pagamento não possui exatamente um lançamento efetivo reversível.');
            }

            $original->update(['state' => 'SUPERSEDED']);
            $entry->update(['state' => 'CANCELLED']);

            $replacement = Operation::query()->create([
                'user_id' => $userId,
                'category_id' => $original->category_id,
                'operation_type' => 'EXPENSE',
                'description' => $original->description,
                'state' => 'PENDING',
                'amount' => $original->amount,
                'planned_at' => $installment->due_at,
                'transaction_at' => $installment->due_at,
                'source_operation_id' => $original->id,
                'idempotency_key' => $idempotencyKey,
                'idempotency_payload_hash' => $payloadHash,
            ]);

            $installment->update([
                'operation_id' => $replacement->id,
                'state' => 'PENDING',
            ]);
            $plan->update(['state' => 'ACTIVE']);

            return $installment->fresh()->load(['plan', 'operation.entries']);
        });
    }

    private function splitAmount(string $total, int $count): array
    {
        $base = bcdiv($total, (string) $count, 2);
        $remainder = bcsub($total, bcmul($base, (string) $count, 2), 2);
        $remainingCents = (int) bcmul($remainder, '100', 0);
        $amounts = [];

        for ($index = 0; $index < $count; $index++) {
            $amounts[] = $index < $remainingCents ? bcadd($base, '0.01', 2) : $base;
        }

        return $amounts;
    }

    private function monthlyDueDates(string $firstDueAt, int $count, ?int $anchorDay = null): array
    {
        $first = Carbon::parse($firstDueAt);
        $anchorDay ??= $first->day;
        $dates = [];

        for ($index = 0; $index < $count; $index++) {
            $month = $first->copy()->startOfMonth()->addMonthsNoOverflow($index);
            $dates[] = $month->day(min($anchorDay, $month->daysInMonth))->toDateString();
        }

        return $dates;
    }

    private function assertEffectiveDate(string $date): void
    {
        if ($date > now()->toDateString()) {
            throw new FinancialInvariantViolation('A data efetiva do pagamento não pode estar no futuro.');
        }
    }

    private function payloadHash(array $payload): string
    {
        return hash('sha256', json_encode($payload, JSON_THROW_ON_ERROR));
    }
}
