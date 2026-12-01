<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Exceptions\FinancialInvariantViolation;
use App\Http\Controllers\Controller;
use App\Models\CardInvoice;
use App\Models\Operation;
use App\Models\PaymentAllocation;
use App\Services\CardInvoicePaymentService;
use App\Services\PaymentReversalService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class CardInvoicePaymentController extends Controller
{
    public function index(Request $request, int $invoice): JsonResponse
    {
        $userId = (int) $request->user()->id;
        CardInvoice::query()->where('user_id', $userId)->findOrFail($invoice);

        $allocations = PaymentAllocation::query()
            ->whereHas('obligationEntry', fn ($query) => $query->where('invoice_id', $invoice)->where('user_id', $userId))
            ->whereHas('paymentOperation', fn ($query) => $query->where('user_id', $userId)->where('operation_type', 'INVOICE_PAYMENT'))
            ->with(['paymentOperation.account', 'reversals'])
            ->orderByDesc('id')
            ->get();

        return response()->json([
            'data' => $allocations->map(function (PaymentAllocation $allocation): array {
                $payment = $allocation->paymentOperation;
                $reversed = (string) $allocation->reversals->sum('amount');

                return [
                    'allocation_id' => $allocation->id,
                    'amount' => (string) $allocation->amount,
                    'reversed_amount' => bcadd($reversed, '0', 4),
                    'reversible_amount' => bcsub((string) $allocation->amount, $reversed, 4),
                    'payment' => [
                        'id' => $payment->id,
                        'amount' => (string) $payment->amount,
                        'paid_at' => $payment->effective_at?->toDateString(),
                        'account' => $payment->account?->name,
                    ],
                ];
            })->values()->all(),
        ]);
    }

    public function reverse(Request $request, int $invoice, int $payment, PaymentReversalService $service): JsonResponse
    {
        $userId = (int) $request->user()->id;
        CardInvoice::query()->where('user_id', $userId)->findOrFail($invoice);
        $operation = Operation::query()
            ->where('user_id', $userId)
            ->where('operation_type', 'INVOICE_PAYMENT')
            ->findOrFail($payment);
        $data = $request->validate([
            'idempotency_key' => ['required', 'string', 'max:150'],
        ]);

        try {
            $result = DB::transaction(function () use ($invoice, $operation, $userId, $service, $data): array {
                $allocations = PaymentAllocation::query()
                    ->where('payment_operation_id', $operation->id)
                    ->whereHas('obligationEntry', fn ($query) => $query->where('invoice_id', $invoice)->where('user_id', $userId))
                    ->with('reversals')
                    ->lockForUpdate()
                    ->get();

                if ($allocations->isEmpty()) {
                    throw new FinancialInvariantViolation('O pagamento não tem alocações nesta fatura.');
                }

                $reversedCount = 0;
                foreach ($allocations as $allocation) {
                    $reversed = (string) $allocation->reversals->sum('amount');
                    $remaining = bcsub((string) $allocation->amount, $reversed, 4);
                    if (bccomp($remaining, '0', 4) <= 0) {
                        continue;
                    }
                    $service->reverse(
                        $userId,
                        $allocation,
                        $remaining,
                        $data['idempotency_key'].'-allocation-'.$allocation->id,
                    );
                    $reversedCount++;
                }

                return [
                    'reversed_allocations' => $reversedCount,
                    'already_reversed' => $reversedCount === 0,
                ];
            });

            return response()->json(['data' => $result]);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }

    public function store(Request $request, int $invoice, CardInvoicePaymentService $service): JsonResponse
    {
        $userId = (int) $request->user()->id;
        $data = $request->validate([
            'account_id' => ['required', 'integer', 'min:1'],
            'amount' => ['required', 'numeric', 'gt:0', 'regex:/^\\d{1,15}(?:\\.\\d{1,2})?$/'],
            'paid_at' => ['required', 'date_format:Y-m-d'],
            'idempotency_key' => ['nullable', 'string', 'max:191'],
        ]);

        try {
            $payment = $service->pay(
                $userId,
                $invoice,
                (int) $data['account_id'],
                (string) $data['amount'],
                $data['paid_at'],
                $data['idempotency_key'] ?? null,
            );

            return response()->json(['data' => $payment->load('entries')], 201);
        } catch (FinancialInvariantViolation $exception) {
            throw ValidationException::withMessages(['financial' => $exception->getMessage()]);
        }
    }
}
