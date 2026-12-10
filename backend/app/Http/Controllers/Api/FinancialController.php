<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Exceptions\FinancialInvariantViolation;
use App\Http\Controllers\Controller;
use App\Models\Card;
use App\Models\CardOpeningBalance;
use App\Models\CardOpeningBalanceReconstruction;
use App\Models\Operation;
use App\Models\PaymentAllocation;
use App\Services\CardOpeningBalanceReconstructionService;
use App\Services\CardOpeningBalanceService;
use App\Services\CardRegistrationService;
use App\Services\PaymentAllocationService;
use App\Services\PaymentReversalService;
use App\Services\PurchaseCancellationService;
use App\Services\PurchaseRefundCancellationService;
use App\Services\PurchaseRefundService;
use App\Services\PurchaseService;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

final class FinancialController extends Controller
{
    public function createCard(Request $request, CardRegistrationService $service): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'credit_limit' => ['required', 'numeric', 'gt:0', 'regex:/^\\d{1,15}(?:\\.\\d{1,2}0{0,2})?$/'],
            'closing_day' => ['required', 'integer', 'between:1,31'],
            'due_day' => ['required', 'integer', 'between:1,31'],
            'opening_balance' => ['required', 'numeric', 'gte:0', 'regex:/^\\d{1,15}(?:\\.\\d{1,2}0{0,2})?$/'],
            'distributions' => ['sometimes', 'array'],
            'distributions.*.invoice_month' => ['required', 'date_format:Y-m', 'distinct'],
            'distributions.*.amount' => ['required', 'numeric', 'gt:0', 'regex:/^\\d{1,15}(?:\\.\\d{1,2}0{0,2})?$/'],
            'reconstructions' => ['sometimes', 'array'],
            'reconstructions.*.invoice_month' => ['required', 'date_format:Y-m', 'distinct'],
            'reconstructions.*.items' => ['required', 'array', 'min:1'],
            'reconstructions.*.items.*.description' => ['required', 'string', 'max:180'],
            'reconstructions.*.items.*.purchase_amount' => ['required', 'numeric', 'gt:0', 'regex:/^\\d{1,15}(?:\\.\\d{1,2}0{0,2})?$/'],
            'reconstructions.*.items.*.installments_count' => ['required', 'integer', 'min:1'],
            'reconstructions.*.items.*.current_installment_number' => ['required', 'integer', 'min:1'],
            'reconstructions.*.items.*.current_amount' => ['required', 'numeric', 'gt:0', 'regex:/^\\d{1,15}(?:\\.\\d{1,2}0{0,2})?$/'],
            'reconstructions.*.items.*.schedule' => ['required', 'array', 'min:1'],
            'reconstructions.*.items.*.schedule.*.number' => ['required', 'integer', 'min:1'],
            'reconstructions.*.items.*.schedule.*.amount' => ['required', 'numeric', 'gt:0', 'regex:/^\\d{1,15}(?:\\.\\d{1,2}0{0,2})?$/'],
        ]);

        try {
            $card = $service->create(
                (int) $request->user()->id,
                $data['name'],
                (string) $data['credit_limit'],
                (int) $data['closing_day'],
                (int) $data['due_day'],
                (string) $data['opening_balance'],
                $data['distributions'] ?? [],
                $data['reconstructions'] ?? [],
            );

            return response()->json(['data' => $card], 201);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }

    public function updateCard(Request $request, Card $card, CardRegistrationService $service): JsonResponse
    {
        Gate::authorize('update', $card);

        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'credit_limit' => ['required', 'numeric', 'gt:0', 'regex:/^\d{1,15}(?:\.\d{1,2}0{0,2})?$/'],
            'closing_day' => ['required', 'integer', 'between:1,31'],
            'due_day' => ['required', 'integer', 'between:1,31'],
        ]);

        try {
            $updated = $service->update(
                (int) $request->user()->id,
                $card,
                trim($data['name']),
                (string) $data['credit_limit'],
                (int) $data['closing_day'],
                (int) $data['due_day'],
            );

            return response()->json(['data' => $updated]);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }

    public function openingBalance(Request $request, Card $card, CardOpeningBalanceService $service): JsonResponse
    {
        $user = $request->user();
        Gate::authorize('update', $card);
        $data = $request->validate([
            'declared_amount' => ['required', 'numeric', 'gt:0', 'regex:/^\\d{1,15}(?:\\.\\d{1,2}0{0,2})?$/'],
            'distributions' => ['required', 'array', 'min:1'],
            'distributions.*.invoice_id' => ['nullable', 'integer'],
            'distributions.*.invoice_month' => ['nullable', 'date_format:Y-m'],
            'distributions.*.amount' => ['required', 'numeric', 'gt:0', 'regex:/^\\d{1,15}(?:\\.\\d{1,2}0{0,2})?$/'],
        ]);

        try {
            $distributions = array_map(function (array $item) use ($card, $user): array {
                if (! empty($item['invoice_id'])) {
                    return $item;
                }
                $period = Carbon\CarbonImmutable::createFromFormat('!Y-m', (string) $item['invoice_month']);
                $invoice = CardInvoice::query()
                    ->where('user_id', $user->id)
                    ->where('card_id', $card->id)
                    ->whereYear('period_end', $period->year)
                    ->whereMonth('period_end', $period->month)
                    ->firstOrFail();

                return ['invoice_id' => $invoice->id, 'amount' => $item['amount']];
            }, $data['distributions']);
            $opening = $service->create((int) $user->id, $card, (string) $data['declared_amount'], $distributions);

            return response()->json(['data' => $opening->load('distributions')], 201);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }

    public function updateCardOpeningBalance(Request $request, Card $card, CardOpeningBalanceService $service): JsonResponse
    {
        Gate::authorize('update', $card);

        $data = $request->validate([
            'declared_amount' => ['required', 'numeric', 'gte:0', 'regex:/^\d{1,15}(?:\.\d{1,2}0{0,2})?$/'],
            'distributions' => ['required', 'array'],
            'distributions.*.invoice_id' => ['nullable', 'integer'],
            'distributions.*.invoice_month' => ['nullable', 'date_format:Y-m'],
            'distributions.*.amount' => ['required', 'numeric', 'gte:0', 'regex:/^\d{1,15}(?:\.\d{1,2}0{0,2})?$/'],
        ]);

        try {
            $opening = $service->update(
                (int) $request->user()->id,
                $card,
                (string) $data['declared_amount'],
                $data['distributions'],
            );

            return response()->json(['data' => $opening->load('distributions.invoice')]);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }

    public function createOpeningBalanceReconstruction(Request $request, Card $card, CardOpeningBalanceReconstructionService $service): JsonResponse
    {
        Gate::authorize('update', $card);

        $data = $request->validate([
            'invoice_id' => ['required', 'integer', 'min:1'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.description' => ['required', 'string', 'max:180'],
            'items.*.purchase_amount' => ['required', 'numeric', 'gt:0', 'regex:/^\d{1,15}(?:\.\d{1,2}0{0,2})?$/'],
            'items.*.installments_count' => ['required', 'integer', 'min:1'],
            'items.*.current_installment_number' => ['required', 'integer', 'min:1'],
            'items.*.current_amount' => ['required', 'numeric', 'gt:0', 'regex:/^\d{1,15}(?:\.\d{1,2}0{0,2})?$/'],
            'items.*.schedule' => ['required', 'array', 'min:1'],
            'items.*.schedule.*.number' => ['required', 'integer', 'min:1'],
            'items.*.schedule.*.amount' => ['required', 'numeric', 'gt:0', 'regex:/^\d{1,15}(?:\.\d{1,2}0{0,2})?$/'],
        ]);

        try {
            $opening = CardOpeningBalance::query()
                ->where('card_id', $card->id)
                ->where('user_id', $request->user()->id)
                ->firstOrFail();
            $created = $service->createForInvoice(
                (int) $request->user()->id,
                $card,
                $opening,
                (int) $data['invoice_id'],
                $data['items'],
            );

            return response()->json(['data' => $created], 201);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }

    public function updateOpeningBalanceReconstruction(Request $request, CardOpeningBalanceReconstruction $reconstruction, CardOpeningBalanceReconstructionService $service): JsonResponse
    {
        $data = $request->validate([
            'description' => ['sometimes', 'required', 'string', 'max:180'],
            'purchase_amount' => ['sometimes', 'required', 'numeric', 'gt:0', 'regex:/^\\d{1,15}(?:\\.\\d{1,2}0{0,2})?$/'],
            'installments_count' => ['sometimes', 'required', 'integer', 'min:1'],
            'current_installment_number' => ['sometimes', 'required', 'integer', 'min:1'],
            'current_amount' => ['sometimes', 'required', 'numeric', 'gt:0', 'regex:/^\\d{1,15}(?:\\.\\d{1,2}0{0,2})?$/'],
            'schedule' => ['sometimes', 'required', 'array', 'min:1'],
            'schedule.*.number' => ['required_with:schedule', 'integer', 'min:1'],
            'schedule.*.amount' => ['required_with:schedule', 'numeric', 'gt:0', 'regex:/^\\d{1,15}(?:\\.\\d{1,2}0{0,2})?$/'],
        ]);

        try {
            return response()->json(['data' => $service->update((int) $request->user()->id, $reconstruction, $data)]);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }

    public function cancelOpeningBalanceReconstruction(Request $request, CardOpeningBalanceReconstruction $reconstruction, CardOpeningBalanceReconstructionService $service): JsonResponse
    {
        try {
            $service->cancel((int) $request->user()->id, $reconstruction);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }

        return response()->json(['data' => ['id' => $reconstruction->id, 'cancelled' => true]]);
    }

    public function purchase(Request $request, PurchaseService $service): JsonResponse
    {
        $user = $request->user();
        abort_unless($user !== null, 401);
        $data = $request->validate([
            'card_id' => ['required', 'integer', 'min:1'],
            'amount' => ['required', 'numeric', 'gt:0', 'regex:/^\\d{1,15}(?:\\.\\d{1,2}0{0,2})?$/'],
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

    public function cancelPurchaseRefund(Request $request, Operation $refund, PurchaseRefundCancellationService $service): JsonResponse
    {
        $user = $request->user();
        abort_unless($user !== null, 401);
        Gate::authorize('update', $refund);

        try {
            return response()->json(['data' => $service->cancel((int) $user->id, $refund)]);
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
            'amount' => ['required', 'numeric', 'gt:0', 'regex:/^\\d{1,15}(?:\\.\\d{1,2}0{0,2})?$/'],
            'destination_type' => ['required', 'in:INVOICE,ACCOUNT'],
            'destination_id' => ['required', 'integer', 'min:1'],
            'refunded_at' => ['required', 'date_format:Y-m-d'],
            'idempotency_key' => ['required', 'string', 'max:191'],
            'installment_plan_action' => ['sometimes', 'in:KEEP,REDUCED,CANCELLED'],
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
                $data['installment_plan_action'] ?? 'KEEP',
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
