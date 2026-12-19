<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Exceptions\FinancialInvariantViolation;
use App\Http\Controllers\Controller;
use App\Models\Installment;
use App\Models\InstallmentPlan;
use App\Services\InstallmentPlanService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

final class InstallmentPlanController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $data = $request->validate([
            'state' => ['sometimes', 'required', 'in:ACTIVE,COMPLETED,CANCELLED'],
            'page' => ['sometimes', 'required', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'required', 'integer', 'min:1', 'max:100'],
        ]);

        $plans = InstallmentPlan::query()
            ->where('user_id', $request->user()->id)
            ->when(isset($data['state']), fn ($query) => $query->where('state', $data['state']))
            ->with('category')
            ->withCount(['installments as paid_installments_count' => fn ($query) => $query->where('state', 'PAID')])
            ->withCount('installments as generated_installments_count')
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate((int) ($data['per_page'] ?? 25));

        return response()->json(['data' => [
            'items' => $plans->items(),
            'meta' => [
                'current_page' => $plans->currentPage(),
                'last_page' => $plans->lastPage(),
                'per_page' => $plans->perPage(),
                'total' => $plans->total(),
            ],
        ]]);
    }

    public function show(Request $request, int $plan): JsonResponse
    {
        $plan = InstallmentPlan::query()
            ->where('user_id', $request->user()->id)
            ->with(['category'])
            ->withCount([
                'installments as paid_installments_count' => fn ($query) => $query->where('state', 'PAID'),
                'installments as pending_installments_count' => fn ($query) => $query->where('state', 'PENDING'),
                'installments as cancelled_installments_count' => fn ($query) => $query->where('state', 'CANCELLED'),
            ])
            ->withSum([
                'installments as paid_installments_amount' => fn ($query) => $query->where('state', 'PAID'),
                'installments as pending_installments_amount' => fn ($query) => $query->where('state', 'PENDING'),
            ], 'amount')
            ->withCount('installments as generated_installments_count')
            ->findOrFail($plan);

        return response()->json(['data' => $plan]);
    }

    public function update(Request $request, int $plan, InstallmentPlanService $service): JsonResponse
    {
        $data = $request->validate([
            'remaining_amount' => ['required', 'numeric', 'gt:0', 'regex:/^\\d{1,15}(?:\\.\\d{1,2})?$/'],
            'next_due_at' => ['required', 'date_format:Y-m-d'],
            'idempotency_key' => ['required', 'string', 'max:191'],
        ]);

        try {
            $result = $service->updatePending(
                (int) $request->user()->id,
                $plan,
                $data['remaining_amount'],
                $data['next_due_at'],
                $data['idempotency_key'],
            );

            return response()->json(['data' => $result]);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }

    public function installments(Request $request, int $plan): JsonResponse
    {
        $planModel = InstallmentPlan::query()->where('user_id', $request->user()->id)->findOrFail($plan);
        $data = $request->validate([
            'state' => ['sometimes', 'required', 'in:PENDING,PAID,CANCELLED'],
            'page' => ['sometimes', 'required', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'required', 'integer', 'min:1', 'max:120'],
        ]);

        $installments = Installment::query()
            ->where('installment_plan_id', $planModel->id)
            ->when(isset($data['state']), fn ($query) => $query->where('state', $data['state']))
            ->with(['operation.account', 'operation.entries'])
            ->orderBy('sequence')
            ->paginate((int) ($data['per_page'] ?? 25));

        return response()->json(['data' => [
            'items' => $installments->items(),
            'meta' => [
                'current_page' => $installments->currentPage(),
                'last_page' => $installments->lastPage(),
                'per_page' => $installments->perPage(),
                'total' => $installments->total(),
            ],
        ]]);
    }

    public function store(Request $request, InstallmentPlanService $service): JsonResponse
    {
        $data = $request->validate([
            'total_amount' => ['required', 'numeric', 'gt:0', 'regex:/^\d{1,15}(?:\.\d{1,2})?$/'],
            'installments_count' => ['required', 'integer', 'min:2', 'max:120'],
            'first_due_at' => ['required', 'date_format:Y-m-d', 'after_or_equal:incurred_at'],
            'incurred_at' => ['required', 'date_format:Y-m-d', 'before_or_equal:today'],
            'category_id' => ['required', 'integer', 'min:1'],
            'description' => ['nullable', 'string', 'max:500'],
            'first_installment_paid' => ['required', 'boolean'],
            'account_id' => ['nullable', 'integer', 'required_if:first_installment_paid,true', 'prohibited_if:first_installment_paid,false'],
            'paid_at' => ['nullable', 'date_format:Y-m-d', 'required_if:first_installment_paid,true', 'prohibited_if:first_installment_paid,false', 'after_or_equal:incurred_at'],
            'idempotency_key' => ['required', 'string', 'max:191'],
        ]);

        try {
            $plan = $service->create((int) $request->user()->id, $data);

            return response()->json(['data' => $plan], 201);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }

    public function cancel(Request $request, int $installment, InstallmentPlanService $service): JsonResponse
    {
        try {
            $result = $service->cancelPending((int) $request->user()->id, $installment);

            return response()->json(['data' => $result]);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }

    public function pay(Request $request, int $installment, InstallmentPlanService $service): JsonResponse
    {
        $data = $request->validate([
            'account_id' => ['required', 'integer', 'min:1'],
            'paid_at' => ['required', 'date_format:Y-m-d'],
            'idempotency_key' => ['required', 'string', 'max:191'],
        ]);

        try {
            $result = $service->pay(
                (int) $request->user()->id,
                $installment,
                (int) $data['account_id'],
                $data['paid_at'],
                $data['idempotency_key'],
            );

            return response()->json(['data' => $result]);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }

    public function reverse(Request $request, int $installment, InstallmentPlanService $service): JsonResponse
    {
        $data = $request->validate([
            'idempotency_key' => ['required', 'string', 'max:191'],
        ]);

        try {
            $result = $service->reversePayment(
                (int) $request->user()->id,
                $installment,
                $data['idempotency_key'],
            );

            return response()->json(['data' => $result]);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }
}
