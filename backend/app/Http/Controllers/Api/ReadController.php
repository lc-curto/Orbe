<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Card;
use App\Models\CardInvoice;
use App\Models\CardOpeningBalanceReconstructionInstallment;
use App\Models\FinancialEntry;
use App\Models\Operation;
use App\Models\PaymentReversalAllocation;
use App\Models\PurchaseAllocation;
use App\Services\CardInvoiceSummaryService;
use App\Services\DashboardReadService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class ReadController extends Controller
{
    public function dashboard(Request $request, DashboardReadService $readModel): JsonResponse
    {
        $filters = $request->validate(['month' => ['required', 'date_format:Y-m']]);

        return response()->json([
            'data' => $readModel->dashboard((int) $request->user()->id, $filters['month']),
        ]);
    }

    public function operationsSummary(Request $request, DashboardReadService $readModel): JsonResponse
    {
        $filters = $request->validate(['month' => ['required', 'date_format:Y-m']]);

        return response()->json([
            'data' => $readModel->operationsSummary((int) $request->user()->id, $filters['month']),
        ]);
    }

    public function cards(Request $request, CardInvoiceSummaryService $invoiceSummaries): JsonResponse
    {
        $cards = Card::query()
            ->where('user_id', $request->user()->id)
            ->with(['openingBalance.distributions.invoice.openingBalanceReconstructionInstallments', 'openingBalance.distributions.invoice.openingBalanceReconstructions.installments', 'invoices' => fn ($query) => $query->with(['openingBalanceDistributions', 'openingBalanceReconstructions.installments', 'openingBalanceReconstructionInstallments.reconstruction'])->orderByDesc('period_start')])
            ->orderBy('name')
            ->get();
        $summaries = $invoiceSummaries->forInvoices($cards->flatMap(fn (Card $card) => $card->invoices->pluck('id'))->all());

        return response()->json([
            'data' => $cards->map(fn (Card $card): array => $this->cardPayload($card, $summaries))->values()->all(),
        ]);
    }

    public function card(Request $request, int $card, CardInvoiceSummaryService $invoiceSummaries): JsonResponse
    {
        $model = Card::query()
            ->where('user_id', $request->user()->id)
            ->with(['openingBalance.distributions.invoice.openingBalanceReconstructionInstallments', 'openingBalance.distributions.invoice.openingBalanceReconstructions.installments', 'invoices' => fn ($query) => $query->with(['openingBalanceDistributions', 'openingBalanceReconstructions.installments', 'openingBalanceReconstructionInstallments.reconstruction'])->orderByDesc('period_start')])
            ->findOrFail($card);
        $summaries = $invoiceSummaries->forInvoices($model->invoices->pluck('id')->all());

        return response()->json(['data' => $this->cardPayload($model, $summaries)]);
    }

    public function invoices(Request $request, CardInvoiceSummaryService $invoiceSummaries): JsonResponse
    {
        $invoices = CardInvoice::query()
            ->where('user_id', $request->user()->id)
            ->with(['card.openingBalance', 'openingBalanceDistributions', 'openingBalanceReconstructions', 'openingBalanceReconstructionInstallments.reconstruction'])
            ->orderByDesc('period_start')
            ->get();
        $summaries = $invoiceSummaries->forInvoices($invoices->pluck('id')->all());
        $openingOperationIds = $invoices
            ->map(fn (CardInvoice $invoice) => $invoice->card?->openingBalance?->operation_id)
            ->filter()
            ->unique()
            ->map(fn ($id): int => (int) $id)
            ->values()
            ->all();
        $correctionsByOperation = $this->openingBalanceCorrectionAmountsForOperations($openingOperationIds);

        return response()->json([
            'data' => $invoices->map(function (CardInvoice $invoice) use ($summaries, $correctionsByOperation): array {
                $operationId = $invoice->card?->openingBalance?->operation_id;
                $correction = $operationId === null
                    ? '0.0000'
                    : ($correctionsByOperation[(int) $operationId][$invoice->id] ?? '0.0000');

                return $this->invoicePayload($invoice, $summaries[$invoice->id] ?? null, $correction);
            })->values()->all(),
        ]);
    }

    public function installments(Request $request): JsonResponse
    {
        $userId = (int) $request->user()->id;
        $filters = $request->validate([
            'card_id' => ['sometimes', 'integer', 'min:1'],
            'invoice_id' => ['sometimes', 'integer', 'min:1'],
            'purchase_operation_id' => ['sometimes', 'integer', 'min:1'],
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ]);

        if (isset($filters['purchase_operation_id'])) {
            Operation::query()
                ->where('user_id', $userId)
                ->where('operation_type', 'PURCHASE')
                ->findOrFail((int) $filters['purchase_operation_id']);
        }

        if (isset($filters['card_id'])) {
            Card::query()->where('user_id', $userId)->findOrFail((int) $filters['card_id']);
        }

        if (isset($filters['invoice_id'])) {
            $invoice = CardInvoice::query()
                ->where('user_id', $userId)
                ->findOrFail((int) $filters['invoice_id']);

            if (isset($filters['card_id']) && (int) $invoice->card_id !== (int) $filters['card_id']) {
                abort(404);
            }
        }

        $query = PurchaseAllocation::query()
            ->join('card_invoices', 'card_invoices.id', '=', 'purchase_allocations.invoice_id')
            ->join('cards', 'cards.id', '=', 'card_invoices.card_id')
            ->join('operations', 'operations.id', '=', 'purchase_allocations.purchase_operation_id')
            ->where('card_invoices.user_id', $userId)
            ->where('cards.user_id', $userId)
            ->where('operations.user_id', $userId)
            ->where('operations.operation_type', 'PURCHASE')
            ->whereNotExists(function ($reversalQuery): void {
                $reversalQuery->selectRaw('1')
                    ->from('operations as purchase_reversals')
                    ->whereColumn('purchase_reversals.source_operation_id', 'operations.id')
                    ->whereColumn('purchase_reversals.user_id', 'operations.user_id')
                    ->where('purchase_reversals.operation_type', 'PURCHASE_REVERSAL');
            })
            ->select('purchase_allocations.*')
            ->selectRaw('(SELECT COUNT(*) FROM purchase_allocations pa2 INNER JOIN card_invoices ci2 ON ci2.id = pa2.invoice_id WHERE pa2.purchase_operation_id = purchase_allocations.purchase_operation_id AND (ci2.period_end < card_invoices.period_end OR (ci2.period_end = card_invoices.period_end AND pa2.id <= purchase_allocations.id))) as installment_number')
            ->with(['operation' => fn ($operationQuery) => $operationQuery->withSum(['purchaseRefunds as refunded_amount' => fn ($refundQuery) => $refundQuery->where('state', 'REALIZED')], 'amount')
                ->with(['category', 'purchaseAllocations.invoice', 'purchaseAllocations.entries.paymentAllocations.reversals', 'purchaseAllocations.planAdjustmentItems.adjustment.refund', 'planAdjustment']), 'invoice.card', 'planAdjustmentItems.adjustment.refund']);

        if (isset($filters['card_id'])) {
            $query->where('card_invoices.card_id', (int) $filters['card_id']);
        }
        if (isset($filters['purchase_operation_id'])) {
            $query->where('purchase_allocations.purchase_operation_id', (int) $filters['purchase_operation_id']);
        }
        if (isset($filters['invoice_id'])) {
            $query->where('purchase_allocations.invoice_id', (int) $filters['invoice_id']);
        }

        $aggregate = (clone $query->getQuery())
            ->cloneWithout(['columns', 'orders', 'limit', 'offset'])
            ->cloneWithoutBindings(['select', 'order'])
            ->selectRaw('COUNT(purchase_allocations.id) as aggregate_count, COALESCE(SUM(purchase_allocations.amount), 0) as aggregate_amount')
            ->first();

        $page = $query
            ->orderByRaw('COALESCE(operations.transaction_at, operations.effective_at, operations.planned_at) DESC')
            ->orderByDesc('purchase_allocations.id')
            ->paginate((int) ($filters['per_page'] ?? 25))
            ->withQueryString();

        $page->setCollection($page->getCollection()->map(function (PurchaseAllocation $allocation): PurchaseAllocation {
            $activeItems = $allocation->planAdjustmentItems
                ->filter(fn ($item): bool => $item->adjustment?->refund?->state === 'REALIZED');
            $discount = $activeItems->reduce(
                fn (string $total, $item): string => bcadd($total, (string) $item->difference_amount, 4),
                '0.0000',
            );
            $cancelled = $activeItems->contains(fn ($item): bool => (bool) $item->cancelled);
            $obligation = $allocation->entries->first(
                fn ($entry): bool => $entry->effect === 'DECREASE' && $entry->state === 'REALIZED',
            );
            $netPaid = '0.0000';
            foreach ($obligation?->paymentAllocations ?? [] as $paymentAllocation) {
                $reversed = $paymentAllocation->reversals->reduce(
                    fn (string $total, $reversal): string => bcadd($total, (string) $reversal->amount, 4),
                    '0.0000',
                );
                $netPaid = bcadd($netPaid, bcsub((string) $paymentAllocation->amount, $reversed, 4), 4);
            }
            $adjustable = ! $cancelled && bccomp($netPaid, '0.0000', 4) === 0
                && bccomp(bcsub((string) $allocation->amount, $discount, 4), '0.0000', 4) > 0;

            $obligation = $allocation->entries->first(
                fn (FinancialEntry $entry): bool => $entry->effect === 'DECREASE' && $entry->state === 'REALIZED',
            );
            $netPaid = '0.0000';
            foreach ($obligation?->paymentAllocations ?? [] as $paymentAllocation) {
                $reversed = $paymentAllocation->reversals->reduce(
                    fn (string $total, PaymentReversalAllocation $reversal): string => bcadd($total, (string) $reversal->amount, 4),
                    '0.0000',
                );
                $netPaid = bcadd($netPaid, bcsub((string) $paymentAllocation->amount, $reversed, 4), 4);
            }
            $adjustedAmount = $cancelled ? '0.0000' : bcsub((string) $allocation->amount, $discount, 4);
            $allocation->setAttribute('adjusted_amount', $adjustedAmount);
            $allocation->setAttribute('plan_adjustment_discount', $discount);
            $allocation->setAttribute('plan_adjustment_action', $cancelled ? 'CANCELLED' : (bccomp($discount, '0.0000', 4) > 0 ? 'REDUCED' : null));
            $allocation->setAttribute(
                'refund_adjustable',
                ! $cancelled && bccomp($netPaid, '0.0000', 4) === 0 && bccomp($adjustedAmount, '0.0000', 4) > 0,
            );
            $allocation->setAttribute('refund_adjustable', $adjustable);

            return $allocation;
        }));

        return response()->json([
            'data' => [
                'items' => $page->items(),
                'meta' => [
                    'current_page' => $page->currentPage(),
                    'last_page' => $page->lastPage(),
                    'per_page' => $page->perPage(),
                    'total' => $page->total(),
                    'from' => $page->firstItem(),
                    'to' => $page->lastItem(),
                    'total_items' => (int) ($aggregate->aggregate_count ?? 0),
                    'total_amount' => bcadd((string) ($aggregate->aggregate_amount ?? '0.0000'), '0.0000', 4),
                ],
            ],
        ]);
    }

    public function operations(Request $request): JsonResponse
    {
        $operations = Operation::query()
            ->where('user_id', $request->user()->id)
            ->where('state', '!=', 'SUPERSEDED')
            ->where('operation_type', '!=', 'CARD_OPENING_BALANCE_ADJUSTMENT')
            ->where('operation_type', '!=', 'CARD_OPENING_BALANCE')
            ->where(fn ($query) => $query->where('operation_type', '!=', 'PURCHASE_REFUND')->orWhere('state', '!=', 'CANCELLED'))
            ->with(['category', 'account', 'plannedAccount', 'installment', 'entries.invoice', 'entries.account', 'purchaseAllocations.invoice', 'purchaseAllocations.entries.paymentAllocations.reversals', 'purchaseAllocations.planAdjustmentItems.adjustment.refund', 'planAdjustment', 'transferLegs.account', 'source.purchaseAllocations.invoice'])
            ->withSum(['purchaseRefunds as refunded_amount' => fn ($refundQuery) => $refundQuery->where('state', 'REALIZED')], 'amount')
            ->orderByDesc('effective_at')
            ->orderByDesc('planned_at')
            ->orderByDesc('id')
            ->get();

        $operations->each(fn (Operation $operation): Operation => $this->appendPurchaseAllocationAdjustments($operation));

        return response()->json(['data' => $operations]);
    }

    public function operationsPage(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'month' => ['sometimes', 'required', 'date_format:Y-m'],
            'date' => ['sometimes', 'required', 'date_format:Y-m-d'],
            'state' => ['sometimes', 'required', 'in:PENDING,REALIZED,CANCELLED'],
            'type' => ['sometimes', 'required', 'in:EXPENSE,INCOME,TRANSFER,PURCHASE,PURCHASE_REFUND,PURCHASE_REVERSAL,INVOICE_PAYMENT,PAYMENT_REVERSAL,ACCOUNT_OPENING_BALANCE,CARD,INSTALLMENT'],
            'account_id' => ['sometimes', 'required', 'integer', 'min:1'],
            'category_id' => ['sometimes', 'required', 'integer', 'min:1'],
            'invoice_id' => ['sometimes', 'required', 'integer', 'min:1'],
            'search' => ['sometimes', 'nullable', 'string', 'max:120'],
            'per_page' => ['sometimes', 'required', 'integer', 'min:1', 'max:100'],
            'page' => ['sometimes', 'required', 'integer', 'min:1'],
        ]);

        abort_if(isset($filters['month'], $filters['date']), 422, 'Escolha mês ou data, não ambos.');

        $query = Operation::query()
            ->where('user_id', $request->user()->id)
            ->where('state', '!=', 'SUPERSEDED')
            ->where('operation_type', '!=', 'CARD_OPENING_BALANCE_ADJUSTMENT')
            ->where('operation_type', '!=', 'CARD_OPENING_BALANCE')
            ->where(fn ($query) => $query->where('operation_type', '!=', 'PURCHASE_REFUND')->orWhere('state', '!=', 'CANCELLED'))
            // Cancellation/reversal records are internal compensation entries.
            // A reversed purchase is retained in the database, but omitted from
            // the customer-facing operational list.
            ->where('operation_type', '!=', 'PURCHASE_REVERSAL')
            ->whereNotExists(function ($reversalQuery): void {
                $reversalQuery->selectRaw('1')
                    ->from('operations as purchase_reversals')
                    ->whereColumn('purchase_reversals.source_operation_id', 'operations.id')
                    ->whereColumn('purchase_reversals.user_id', 'operations.user_id')
                    ->where('purchase_reversals.operation_type', 'PURCHASE_REVERSAL');
            })
            ->with(['category', 'account', 'plannedAccount', 'installment.plan', 'entries.invoice', 'entries.account', 'purchaseAllocations.invoice', 'purchaseAllocations.entries.paymentAllocations.reversals', 'purchaseAllocations.planAdjustmentItems.adjustment.refund', 'planAdjustment', 'transferLegs.account', 'source.purchaseAllocations.invoice'])
            ->withExists(['purchaseReversals as has_purchase_reversal'])
            ->withSum(['purchaseRefunds as refunded_amount' => fn ($refundQuery) => $refundQuery->where('state', 'REALIZED')], 'amount');

        if (isset($filters['month'])) {
            $start = $filters['month'].'-01';
            $end = (new \DateTimeImmutable($start))->modify('+1 month')->format('Y-m-d');

            $query->where(function ($monthQuery) use ($start, $end): void {
                $monthQuery->where(function ($dateQuery) use ($start, $end): void {
                    $dateQuery->where('operation_type', '!=', 'PURCHASE')
                        ->whereRaw('COALESCE(transaction_at, effective_at, planned_at) >= ?', [$start.' 00:00:00'])
                        ->whereRaw('COALESCE(transaction_at, effective_at, planned_at) < ?', [$end.' 00:00:00']);
                })->orWhere(function ($purchaseQuery) use ($start, $end): void {
                    $purchaseQuery->where('operation_type', 'PURCHASE')
                        ->whereExists(function ($allocationQuery) use ($start, $end): void {
                            $allocationQuery->selectRaw('1')
                                ->from('purchase_allocations as pa')
                                ->join('card_invoices as ci', 'ci.id', '=', 'pa.invoice_id')
                                ->whereColumn('pa.purchase_operation_id', 'operations.id')
                                ->whereColumn('ci.user_id', 'operations.user_id')
                                ->where('ci.period_end', '>=', $start)
                                ->where('ci.period_end', '<', $end);
                        });
                });
            });
        }

        if (isset($filters['date'])) {
            $query->whereRaw('DATE(COALESCE(transaction_at, effective_at, planned_at)) = ?', [$filters['date']]);
        }

        if (isset($filters['state'])) {
            $query->where('state', $filters['state']);
            if ($filters['state'] === 'REALIZED') {
                // A realized record must never be exposed in a future-dated history view.
                $query->whereRaw('DATE(COALESCE(transaction_at, effective_at)) <= ?', [now()->toDateString()]);
            }
        }
        if (isset($filters['type'])) {
            match ($filters['type']) {
                'EXPENSE' => $query->where('operation_type', 'EXPENSE')->whereDoesntHave('installment'),
                'INCOME' => $query->where('operation_type', 'INCOME'),
                'TRANSFER' => $query->where('operation_type', 'TRANSFER'),
                'CARD' => $query->whereIn('operation_type', ['PURCHASE', 'PURCHASE_REFUND', 'PURCHASE_REVERSAL', 'INVOICE_PAYMENT', 'PAYMENT_REVERSAL']),
                'INSTALLMENT' => $query->where('operation_type', 'EXPENSE')->whereHas('installment'),
                default => $query->where('operation_type', $filters['type']),
            };
        }
        if (isset($filters['category_id'])) {
            $query->where('category_id', $filters['category_id']);
        }
        if (isset($filters['invoice_id'])) {
            $invoiceId = (int) $filters['invoice_id'];
            CardInvoice::query()->where('user_id', $request->user()->id)->findOrFail($invoiceId);
            $query->whereHas('entries', fn ($entries) => $entries->where('invoice_id', $invoiceId));
        }
        if (isset($filters['account_id'])) {
            $accountId = (int) $filters['account_id'];
            $query->where(function ($accountQuery) use ($accountId): void {
                $accountQuery->where('account_id', $accountId)
                    ->orWhere('planned_account_id', $accountId)
                    ->orWhereHas('entries', fn ($entries) => $entries->where('account_id', $accountId))
                    ->orWhereHas('transferLegs', fn ($legs) => $legs->where('account_id', $accountId));
            });
        }
        if (isset($filters['search']) && trim($filters['search']) !== '') {
            $search = '%'.trim($filters['search']).'%';
            $query->where(function ($searchQuery) use ($search): void {
                $searchQuery->where('description', 'like', $search)
                    ->orWhereHas('category', fn ($categoryQuery) => $categoryQuery->where('name', 'like', $search))
                    ->orWhereHas('account', fn ($accountQuery) => $accountQuery->where('name', 'like', $search))
                    ->orWhereHas('plannedAccount', fn ($accountQuery) => $accountQuery->where('name', 'like', $search))
                    ->orWhereHas('entries.account', fn ($accountQuery) => $accountQuery->where('name', 'like', $search))
                    ->orWhereHas('transferLegs.account', fn ($accountQuery) => $accountQuery->where('name', 'like', $search));
            });
        }

        $page = $query
            ->orderByRaw('COALESCE(transaction_at, effective_at, planned_at) DESC')
            ->orderByDesc('id')
            ->paginate((int) ($filters['per_page'] ?? 25))
            ->withQueryString();

        $page->setCollection($page->getCollection()->map(
            fn (Operation $operation): Operation => $this->appendPurchaseAllocationAdjustments($operation),
        ));

        $reconstructedQuery = CardOpeningBalanceReconstructionInstallment::query()
            ->whereHas('invoice', function ($invoiceQuery) use ($request, $filters): void {
                $invoiceQuery->where('user_id', $request->user()->id);
                if (isset($filters['month'])) {
                    $start = $filters['month'].'-01';
                    $end = (new \DateTimeImmutable($start))->modify('+1 month')->format('Y-m-d');
                    $invoiceQuery->whereDate('period_end', '>=', $start)->whereDate('period_end', '<', $end);
                }
                if (isset($filters['date'])) {
                    $invoiceQuery->whereDate('period_end', $filters['date']);
                }
                if (isset($filters['invoice_id'])) {
                    $invoiceQuery->whereKey((int) $filters['invoice_id']);
                }
                if (($filters['state'] ?? null) === 'REALIZED') {
                    $invoiceQuery->whereDate('period_end', '<=', now()->toDateString());
                }
            })
            ->whereHas('reconstruction.openingBalance', fn ($openingQuery) => $openingQuery->where('user_id', $request->user()->id))
            ->with(['reconstruction.openingBalance.card', 'invoice.card'])
            ->orderByDesc('id');

        if (isset($filters['state']) && $filters['state'] !== 'REALIZED') {
            $reconstructedQuery->whereRaw('1 = 0');
        }
        if (isset($filters['type']) && ! in_array($filters['type'], ['CARD', 'INSTALLMENT'], true)) {
            $reconstructedQuery->whereRaw('1 = 0');
        }
        if (isset($filters['account_id']) || isset($filters['category_id'])) {
            $reconstructedQuery->whereRaw('1 = 0');
        }
        if (isset($filters['search']) && trim((string) $filters['search']) !== '') {
            $search = '%'.trim((string) $filters['search']).'%';
            $reconstructedQuery->where(function ($searchQuery) use ($search): void {
                $searchQuery->whereHas('reconstruction', fn ($reconstructionQuery) => $reconstructionQuery->where('description', 'like', $search))
                    ->orWhereHas('invoice.card', fn ($cardQuery) => $cardQuery->where('name', 'like', $search));
            });
        }

        $reconstructedItems = $reconstructedQuery->get()->map(function (CardOpeningBalanceReconstructionInstallment $allocation): array {
            $reconstruction = $allocation->reconstruction;
            $invoice = $allocation->invoice;

            return [
                'id' => -((int) $allocation->id),
                'operation_type' => 'OPENING_BALANCE_RECONSTRUCTION',
                'state' => 'REALIZED',
                'amount' => (string) $allocation->amount,
                'description' => $reconstruction->description,
                'transaction_at' => $invoice->period_end?->toDateString(),
                'effective_at' => $invoice->period_end?->toDateString(),
                'planned_at' => null,
                'is_opening_balance_reconstruction' => true,
                'installment_number' => (int) $allocation->installment_number,
                'installments_count' => (int) $reconstruction->installments_count,
                'purchase_amount' => (string) $reconstruction->purchase_amount,
                'card_name' => $invoice->card?->name,
                'invoice_id' => (int) $invoice->id,
                'invoice_period' => $invoice->period_end?->format('Y-m'),
            ];
        })->values()->all();

        return response()->json([
            'data' => [
                'items' => $page->items(),
                'reconstructed_items' => $reconstructedItems,
                'meta' => [
                    'current_page' => $page->currentPage(),
                    'last_page' => $page->lastPage(),
                    'per_page' => $page->perPage(),
                    'total' => $page->total(),
                    'from' => $page->firstItem(),
                    'to' => $page->lastItem(),
                ],
            ],
        ]);
    }

    private function appendPurchaseAllocationAdjustments(Operation $operation): Operation
    {
        foreach ($operation->purchaseAllocations as $allocation) {
            $activeItems = $allocation->planAdjustmentItems
                ->filter(fn ($item): bool => $item->adjustment?->refund?->state === 'REALIZED');
            $discount = $activeItems->reduce(
                fn (string $total, $item): string => bcadd($total, (string) $item->difference_amount, 4),
                '0.0000',
            );
            $cancelled = $activeItems->contains(fn ($item): bool => (bool) $item->cancelled);

            $adjustedAmount = $cancelled ? '0.0000' : bcsub((string) $allocation->amount, $discount, 4);
            $obligation = $allocation->entries->first(
                fn ($entry): bool => $entry->effect === 'DECREASE' && $entry->state === 'REALIZED',
            );
            $netPaid = '0.0000';

            foreach ($obligation?->paymentAllocations ?? [] as $paymentAllocation) {
                $reversed = $paymentAllocation->reversals->reduce(
                    fn (string $total, $reversal): string => bcadd($total, (string) $reversal->amount, 4),
                    '0.0000',
                );
                $netPaid = bcadd($netPaid, bcsub((string) $paymentAllocation->amount, $reversed, 4), 4);
            }

            $allocation->setAttribute('adjusted_amount', $adjustedAmount);
            $allocation->setAttribute('plan_adjustment_discount', $discount);
            $allocation->setAttribute('plan_adjustment_action', $cancelled ? 'CANCELLED' : (bccomp($discount, '0.0000', 4) > 0 ? 'REDUCED' : null));
            $allocation->setAttribute(
                'refund_adjustable',
                ! $cancelled && bccomp($netPaid, '0.0000', 4) === 0 && bccomp($adjustedAmount, '0.0000', 4) > 0,
            );
        }

        return $operation;
    }

    /** @param array<int, array{obligation_amount:string,paid_amount:string,open_amount:string}> $summaries
     * @return array<string, mixed>
     */
    /** @param array<int, array{obligation_amount:string,paid_amount:string,open_amount:string}> $summaries
     * @return array<string, mixed>
     */
    private function cardPayload(Card $card, array $summaries): array
    {
        $openingBalance = $card->openingBalance;
        $correctionsByInvoice = $openingBalance === null
            ? []
            : $this->openingBalanceCorrectionAmounts((int) $openingBalance->operation_id);

        $invoices = $card->invoices
            ->map(fn (CardInvoice $invoice): array => $this->invoicePayload(
                $invoice,
                $summaries[$invoice->id] ?? null,
                (string) ($correctionsByInvoice[$invoice->id] ?? '0.0000'),
            ));
        $used = $invoices->reduce(
            fn (string $carry, array $invoice): string => bcadd($carry, $invoice['summary']['open_amount'], 4),
            '0.0000',
        );

        $available = bcsub((string) $card->credit_limit, $used, 4);
        $openingBalancePayload = null;
        if ($openingBalance !== null) {
            $currentTotal = '0.0000';
            $distributionRows = $openingBalance->distributions->map(function ($distribution) use ($summaries, $correctionsByInvoice, &$currentTotal): array {
                $invoiceSummary = $summaries[$distribution->invoice_id] ?? [
                    'paid_amount' => '0.0000',
                    'open_amount' => '0.0000',
                ];
                $currentAmount = bcadd(
                    (string) $distribution->amount,
                    (string) ($correctionsByInvoice[$distribution->invoice_id] ?? '0.0000'),
                    4,
                );
                $currentTotal = bcadd($currentTotal, $currentAmount, 4);

                return [
                    'invoice_id' => $distribution->invoice_id,
                    'invoice_month' => $distribution->invoice?->period_end?->format('Y-m'),
                    'amount' => $distribution->amount,
                    'current_amount' => $currentAmount,
                    'obligation_amount' => $invoiceSummary['obligation_amount'],
                    'paid_amount' => $invoiceSummary['paid_amount'],
                    'identified_amount' => $distribution->invoice === null
                        ? '0.0000'
                        : $this->identifiedAmountForInvoice($distribution->invoice),
                    'open_amount' => $invoiceSummary['open_amount'],
                ];
            })->values()->all();

            $openingBalancePayload = [
                'id' => $openingBalance->id,
                'declared_amount' => $openingBalance->declared_amount,
                'current_amount' => $currentTotal,
                'distributions' => $distributionRows,
            ];
        }

        return array_merge($card->toArray(), [
            'summary' => [
                'used_amount' => $used,
                'available_amount' => bccomp($available, '0.0000', 4) > 0 ? $available : '0.0000',
                'over_limit_amount' => bccomp($available, '0.0000', 4) < 0 ? bcmul($available, '-1', 4) : '0.0000',
            ],
            'opening_balance' => $openingBalancePayload,
            'can_change_closing_day' => true,
            'invoices' => $invoices->values()->all(),
        ]);
    }

    private function identifiedAmountForInvoice(CardInvoice $invoice): string
    {
        $identifiedAmount = '0.0000';
        foreach ($invoice->openingBalanceReconstructionInstallments as $allocation) {
            $identifiedAmount = bcadd($identifiedAmount, (string) $allocation->amount, 4);
        }
        foreach ($invoice->openingBalanceReconstructions as $reconstruction) {
            if (! $reconstruction->installments->contains('invoice_id', $invoice->id)) {
                $identifiedAmount = bcadd($identifiedAmount, (string) $reconstruction->current_amount, 4);
            }
        }

        return $identifiedAmount;
    }

    /** @param array{obligation_amount:string,paid_amount:string,open_amount:string}|null $summary
     * @return array<string, mixed>
     */
    private function invoicePayload(CardInvoice $invoice, ?array $summary, string $openingBalanceCorrection = '0.0000'): array
    {
        $payload = $invoice->toArray();
        unset($payload['opening_balance_reconstruction_installments']);
        $installmentRows = $invoice->openingBalanceReconstructionInstallments
            ->sortBy('installment_number')
            ->map(function ($allocation): array {
                $item = $allocation->reconstruction;

                return [
                    'id' => $item->id,
                    'description' => $item->description,
                    'purchase_amount' => $item->purchase_amount,
                    'installments_count' => $item->installments_count,
                    'current_installment_number' => $allocation->installment_number,
                    'current_amount' => $allocation->amount,
                    'first_installment_month' => $item->first_installment_month?->format('Y-m'),
                    'installment_schedule' => $item->installment_schedule,
                    'can_edit_future_schedule' => true,
                ];
            })->values();

        $legacyReconstructions = $invoice->openingBalanceReconstructions
            ->filter(fn ($item): bool => ! $item->installments->contains('invoice_id', $invoice->id))
            ->map(fn ($item): array => [
                'id' => $item->id,
                'description' => $item->description,
                'purchase_amount' => $item->purchase_amount,
                'installments_count' => $item->installments_count,
                'current_installment_number' => $item->current_installment_number,
                'current_amount' => $item->current_amount,
                'first_installment_month' => $item->first_installment_month?->format('Y-m'),
                'installment_schedule' => $item->installment_schedule,
                'can_edit_future_schedule' => false,
            ]);

        $payload['opening_balance_reconstructions'] = $installmentRows
            ->concat($legacyReconstructions)
            ->values()
            ->all();

        $distributionAmount = '0.0000';
        foreach ($invoice->openingBalanceDistributions as $distribution) {
            $distributionAmount = bcadd($distributionAmount, (string) $distribution->amount, 4);
        }
        $distributionAmount = bcadd($distributionAmount, $openingBalanceCorrection, 4);

        $identifiedAmount = '0.0000';
        foreach ($payload['opening_balance_reconstructions'] as $reconstruction) {
            $identifiedAmount = bcadd($identifiedAmount, (string) $reconstruction['current_amount'], 4);
        }

        $payload['opening_balance_summary'] = [
            'distributed_amount' => $distributionAmount,
            'identified_amount' => $identifiedAmount,
            'unidentified_amount' => bccomp($distributionAmount, $identifiedAmount, 4) > 0
                ? bcsub($distributionAmount, $identifiedAmount, 4)
                : '0.0000',
        ];
        $payload['summary'] = $summary ?? [
            'obligation_amount' => '0.0000',
            'paid_amount' => '0.0000',
            'open_amount' => '0.0000',
        ];

        return $payload;
    }

    /** @return array<int, string> */
    /** @return array<int, string> */
    private function openingBalanceCorrectionAmounts(int $openingOperationId): array
    {
        return $this->openingBalanceCorrectionAmountsForOperations([$openingOperationId])[$openingOperationId] ?? [];
    }

    /**
     * @param  array<int, int>  $openingOperationIds
     * @return array<int, array<int, string>>
     */
    private function openingBalanceCorrectionAmountsForOperations(array $openingOperationIds): array
    {
        if ($openingOperationIds === []) {
            return [];
        }

        $rows = DB::table('financial_entries')
            ->join('operations', 'operations.id', '=', 'financial_entries.operation_id')
            ->whereIn('operations.source_operation_id', $openingOperationIds)
            ->where('operations.operation_type', 'CARD_OPENING_BALANCE_ADJUSTMENT')
            ->select('operations.source_operation_id', 'financial_entries.invoice_id')
            ->selectRaw("SUM(CASE WHEN financial_entries.effect = 'DECREASE' THEN financial_entries.amount ELSE -financial_entries.amount END) as amount")
            ->groupBy('operations.source_operation_id', 'financial_entries.invoice_id')
            ->get();

        $result = [];
        foreach ($rows as $row) {
            $result[(int) $row->source_operation_id][(int) $row->invoice_id] = bcadd((string) $row->amount, '0.0000', 4);
        }

        return $result;
    }
}
