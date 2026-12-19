<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Exceptions\FinancialInvariantViolation;
use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Models\FinancialAccount;
use App\Models\Operation;
use App\Services\AccountBalanceService;
use App\Services\BasicOperationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class BasicOperationsController extends Controller
{
    public function accounts(Request $request, AccountBalanceService $balances): JsonResponse
    {
        $accounts = FinancialAccount::query()
            ->where('user_id', $request->user()->id)
            ->orderBy('name')
            ->get();

        $snapshot = $balances->snapshot((int) $request->user()->id);

        return response()->json([
            'data' => $accounts->map(function (FinancialAccount $account) use ($snapshot): array {
                $payload = $account->toArray();
                $payload['current_balance'] = array_key_exists($account->id, $snapshot['accounts'])
                    ? $snapshot['accounts'][$account->id]
                    : '0.0000';

                return $payload;
            })->values()->all(),
            'meta' => [
                'total_current_balance' => $snapshot['total'],
                'balance_available' => $snapshot['valid'],
            ],
        ]);
    }

    public function storeAccount(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'account_type' => ['required', 'in:BANK,CASH,WALLET'],
        ]);

        $account = FinancialAccount::query()->create([
            'user_id' => $request->user()->id,
            'name' => $data['name'],
            'account_type' => $data['account_type'],
            'status' => 'ACTIVE',
        ]);

        return response()->json(['data' => $account], 201);
    }

    public function categories(Request $request): JsonResponse
    {
        $query = Category::query()
            ->where('user_id', $request->user()->id)
            ->where('status', '!=', 'DELETED')
            ->withCount(['operations', 'recurrenceSchedules', 'recurrenceOccurrences', 'installmentPlans'])
            ->when(! $request->boolean('include_archived'), fn ($builder) => $builder->where('status', 'ACTIVE'))
            ->orderBy('nature')
            ->orderBy('name');

        if ($request->filled('nature')) {
            $query->where('nature', $request->string('nature')->toString());
        }

        return response()->json(['data' => $query->get()]);
    }

    public function storeCategory(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'nature' => ['required', 'in:INCOME,EXPENSE'],
            'classification' => ['required', 'in:FIXED,VARIABLE'],
        ]);

        $category = Category::query()->create([
            'user_id' => $request->user()->id,
            'name' => $data['name'],
            'nature' => $data['nature'],
            'status' => 'ACTIVE',
            'classification' => $data['classification'],
            'is_system' => false,
        ]);

        return response()->json(['data' => $category], 201);
    }

    public function updateCategory(Request $request, Category $category): JsonResponse
    {
        abort_unless($category->user_id === $request->user()->id, 404);
        abort_if($category->status !== 'ACTIVE', 409, 'Categorias arquivadas não podem ser editadas.');

        $usageCount = $category->operations()->count()
            + $category->recurrenceSchedules()->count()
            + $category->recurrenceOccurrences()->count()
            + $category->installmentPlans()->count();
        abort_if($usageCount > 0, 409, 'Esta categoria já foi utilizada e não pode ser editada. Podes arquivá-la.');

        $data = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:120'],
            'classification' => ['sometimes', 'required', 'in:FIXED,VARIABLE'],
        ]);

        if ($data === []) {
            return response()->json(['data' => $category]);
        }

        $category->update($data);

        return response()->json(['data' => $category->fresh()]);
    }

    public function archiveCategory(Request $request, Category $category): JsonResponse
    {
        abort_unless($category->user_id === $request->user()->id, 404);
        abort_if($category->status !== 'ACTIVE', 409, 'Esta categoria já não está ativa.');

        return DB::transaction(function () use ($category): JsonResponse {
            $lockedCategory = Category::query()->whereKey($category->id)->lockForUpdate()->firstOrFail();
            $usageCount = $lockedCategory->operations()->count()
                + $lockedCategory->recurrenceSchedules()->count()
                + $lockedCategory->recurrenceOccurrences()->count()
                + $lockedCategory->installmentPlans()->count();

            if ($usageCount > 0) {
                $lockedCategory->update(['status' => 'ARCHIVED']);

                return response()->json(['data' => [
                    'id' => $lockedCategory->id,
                    'status' => 'ARCHIVED',
                    'action' => 'ARCHIVED',
                ]]);
            }

            // Keep a tombstone for default categories so login provisioning does not recreate
            // a category the user intentionally deleted. Custom unused categories are removed.
            if ($lockedCategory->system_key !== null) {
                $lockedCategory->update(['status' => 'DELETED']);
            } else {
                $lockedCategory->delete();
            }

            return response()->json(['data' => [
                'id' => $lockedCategory->id,
                'status' => 'DELETED',
                'action' => 'DELETED',
            ]]);
        });
    }

    public function store(Request $request, BasicOperationService $service, string $nature): JsonResponse
    {
        abort_unless(in_array($nature, ['INCOME', 'EXPENSE'], true), 404);

        $data = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0'],
            'account_id' => ['nullable', 'integer', 'required_if:state,REALIZED', 'prohibited_if:state,PENDING'],
            'category_id' => ['required', 'integer'],
            'description' => ['nullable', 'string', 'max:500'],
            'state' => ['required', 'in:REALIZED,PENDING'],
            'effective_at' => ['nullable', 'date', 'before_or_equal:today'],
            'planned_at' => ['nullable', 'date'],
            'planned_account_id' => ['nullable', 'integer', 'prohibited_if:state,REALIZED'],
            'transaction_at' => ['nullable', 'date'],
            'idempotency_key' => ['nullable', 'string', 'max:191'],
        ]);

        try {
            $operation = $service->create(
                (int) $request->user()->id,
                $nature,
                (string) $data['amount'],
                isset($data['account_id']) ? (int) $data['account_id'] : null,
                (int) $data['category_id'],
                $data['description'] ?? null,
                $data['state'],
                $data['effective_at'] ?? null,
                $data['planned_at'] ?? null,
                $data['idempotency_key'] ?? null,
                isset($data['planned_account_id']) ? (int) $data['planned_account_id'] : null,
                $data['transaction_at'] ?? null,
            );

            return response()->json(['data' => $operation], 201);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }

    public function update(Request $request, Operation $operation, BasicOperationService $service): JsonResponse
    {
        abort_unless($operation->user_id === $request->user()->id, 404);
        $data = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0'],
            'category_id' => ['required', 'integer'],
            'description' => ['sometimes', 'nullable', 'string', 'max:500'],
            // Legacy callers may send these as snapshots. The domain service accepts
            // them only when their values match the persisted operation exactly.
            'state' => ['sometimes', 'in:PENDING,REALIZED'],
            'account_id' => ['sometimes', 'nullable', 'integer'],
            'effective_at' => ['sometimes', 'nullable', 'date', 'before_or_equal:today'],
            'planned_at' => ['sometimes', 'nullable', 'date'],
            'planned_account_id' => ['sometimes', 'nullable', 'integer'],
            'transaction_at' => ['sometimes', 'nullable', 'date'],
        ]);
        try {
            return response()->json(['data' => $service->update((int) $request->user()->id, $operation, $data)]);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }

    public function cancel(Request $request, Operation $operation, BasicOperationService $service): JsonResponse
    {
        abort_unless($operation->user_id === $request->user()->id, 404);

        try {
            return response()->json([
                'data' => $service->cancelPending((int) $request->user()->id, $operation),
            ]);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }

    public function reversePayment(Request $request, Operation $operation, BasicOperationService $service): JsonResponse
    {
        abort_unless($operation->user_id === $request->user()->id, 404);

        $data = $request->validate([
            'idempotency_key' => ['required', 'string', 'max:191'],
        ]);

        try {
            $replacement = $service->reversePayment(
                (int) $request->user()->id,
                $operation,
                $data['idempotency_key'],
            );

            return response()->json(['data' => $replacement]);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }

    public function confirm(Request $request, Operation $operation, BasicOperationService $service): JsonResponse
    {
        abort_unless($operation->user_id === $request->user()->id, 404);

        $data = $request->validate([
            'account_id' => ['required', 'integer'],
            'effective_at' => ['required', 'date', 'before_or_equal:today'],
        ]);

        try {
            $operation = $service->confirm(
                (int) $request->user()->id,
                $operation,
                (int) $data['account_id'],
                $data['effective_at'],
            );

            return response()->json(['data' => $operation]);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }
}
