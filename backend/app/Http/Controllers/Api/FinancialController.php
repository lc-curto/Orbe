<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Exceptions\FinancialInvariantViolation;
use App\Http\Controllers\Controller;
use App\Models\Card;
use App\Models\Operation;
use App\Models\PaymentAllocation;
use App\Services\CardOpeningBalanceService;
use App\Services\PaymentAllocationService;
use App\Services\PaymentReversalService;
use App\Services\PurchaseCancellationService;
use App\Services\PurchaseRefundService;
use App\Services\PurchaseService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

final class FinancialController extends Controller
{
    public function openingBalance(Request $request, Card $card, CardOpeningBalanceService $service): JsonResponse
    {
        $user = $request->user();
        Gate::authorize('update', $card);
        $data = $request->validate([
            'declared_amount' => ['required', 'numeric', 'gt:0'],
            'distributions' => ['required', 'array', 'min:1'],
            'distributions.*.invoice_id' => ['required', 'integer', 'distinct'],
            'distributions.*.amount' => ['required', 'numeric', 'gt:0'],
        ]);

        try {
            $opening = $service->create((int) $user->id, $card, (string) $data['declared_amount'], $data['distributions']);

            return response()->json(['data' => $opening->load('distributions')], 201);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }

    public function purchase(Request $request, PurchaseService $service): JsonResponse
    {
        $user = $request->user();
        abort_unless($user !== null, 401);
        $data = $request->validate([
            'card_id' => ['required', 'integer', 'min:1'],
            'amount' => ['required', 'numeric', 'gt:0', 'regex:/^\\d{1,15}(?:\\.\\d{1,2})?$/'],
            'purchased_at' => ['required', 'date_format:Y-m-d'],
            'installments_count' => ['required', 'integer', 'min:1'],
            'category_id' => ['required', 'integer', 'min:1'],
            'description' => ['nullable', 'string', 'max:500'],
            'notes' => ['nullable', 'string', 'max:5000'],
            'idempotency_key' => ['nullable', 'string', 'max:191'],
        ]);

        try {
            $operation = $service->createForCard(
                (int) $user->id,
                (int) $data['card_id'],
                (string) $data['amount'],
                $data['purchased_at'],
                (int) $data['installments_count'],
                (int) $data['category_id'],
                $data['idempotency_key'] ?? null,
                $data['description'] ?? null,
                $data['notes'] ?? null,
            );
            $operation->setAttribute('purchased_at', $operation->transaction_at?->toDateString());

            return response()->json(['data' => $operation->load(['category', 'entries.invoice'])], 201);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }

    public function cancelPurchase(Request $request, Operation $purchase, PurchaseCancellationService $service): JsonResponse
    {
        $user = $request->user();
        abort_unless($user !== null, 401);
        Gate::authorize('update', $purchase);

        $data = $request->validate([
            'idempotency_key' => ['nullable', 'string', 'max:191'],
        ]);

        try {
            $reversal = $service->cancel(
                (int) $user->id,
                $purchase,
                $data['idempotency_key'] ?? null,
            );

            return response()->json(['data' => $reversal], 201);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }

    public function createPendingPurchaseRefund(Request $request, Operation $purchase, PurchaseRefundService $service): JsonResponse
    {
        $user = $request->user();
        abort_unless($user !== null, 401);
        Gate::authorize('update', $purchase);
        $data = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0', 'regex:/^\\d{1,15}(?:\\.\\d{1,2})?$/'],
            'expected_at' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:today'],
            'idempotency_key' => ['required', 'string', 'max:191'],
        ]);

        try {
            $refund = $service->createPending(
                (int) $user->id,
                $purchase,
                (string) $data['amount'],
                $data['expected_at'] ?? null,
                $data['idempotency_key'],
            );

            return response()->json(['data' => $refund], 201);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }

    public function confirmPendingPurchaseRefund(Request $request, Operation $refund, PurchaseRefundService $service): JsonResponse
    {
        $user = $request->user();
        abort_unless($user !== null, 401);
        Gate::authorize('update', $refund);
        $data = $request->validate([
            'destination_type' => ['required', 'in:INVOICE,ACCOUNT'],
            'destination_id' => ['required', 'integer', 'min:1'],
            'refunded_at' => ['required', 'date_format:Y-m-d', 'before_or_equal:today'],
        ]);

        try {
            $confirmed = $service->confirmPending(
                (int) $user->id,
                $refund,
                $data['destination_type'],
                (int) $data['destination_id'],
                $data['refunded_at'],
            );

            return response()->json(['data' => $confirmed]);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }

    public function cancelPendingPurchaseRefund(Request $request, Operation $refund, PurchaseRefundService $service): JsonResponse
    {
        $user = $request->user();
        abort_unless($user !== null, 401);
        Gate::authorize('update', $refund);

        try {
            $cancelled = $service->cancelPending((int) $user->id, $refund);

            return response()->json(['data' => $cancelled]);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }

    public function refundPurchase(Request $request, Operation $purchase, PurchaseRefundService $service): JsonResponse
    {
        $user = $request->user();
        abort_unless($user !== null, 401);
        Gate::authorize('update', $purchase);

        $data = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0', 'regex:/^\\d{1,15}(?:\\.\\d{1,2})?$/'],
            'destination_type' => ['required', 'in:INVOICE,ACCOUNT'],
            'destination_id' => ['required', 'integer', 'min:1'],
            'refunded_at' => ['required', 'date_format:Y-m-d'],
            'idempotency_key' => ['required', 'string', 'max:191'],
        ]);

        if ($data['refunded_at'] > now()->toDateString()) {
            throw ValidationException::withMessages(['refunded_at' => 'A data do reembolso não pode estar no futuro.']);
        }

        try {
            $refund = $service->refund(
                (int) $user->id,
                $purchase,
                (string) $data['amount'],
                $data['destination_type'],
                (int) $data['destination_id'],
                $data['refunded_at'],
                $data['idempotency_key'],
            );

            return response()->json(['data' => $refund], 201);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }

    public function allocatePayment(Request $request, Operation $payment, PaymentAllocationService $service): JsonResponse
    {
        $user = $request->user();
        Gate::authorize('update', $payment);
        $data = $request->validate([
            'settlement_entry_id' => ['required', 'integer'],
            'allocations' => ['required', 'array', 'min:1'],
            'allocations.*.obligation_entry_id' => ['required', 'integer', 'distinct'],
            'allocations.*.amount' => ['required', 'numeric', 'gt:0'],
        ]);

        try {
            $service->allocate($payment, (int) $data['settlement_entry_id'], $data['allocations']);

            return response()->json(['data' => $payment->load('entries')], 201);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }

    public function reversePayment(Request $request, PaymentAllocation $allocation, PaymentReversalService $service): JsonResponse
    {
        $user = $request->user();
        abort_unless($user !== null, 401);
        Gate::authorize('update', $allocation);
        $data = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0'],
            'idempotency_key' => ['nullable', 'string', 'max:191'],
        ]);

        try {
            $reversal = $service->reverse((int) $user->id, $allocation, (string) $data['amount'], $data['idempotency_key'] ?? null);

            return response()->json(['data' => $reversal], 201);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }
}
