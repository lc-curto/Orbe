<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Card;
use App\Models\CardInvoice;
use App\Models\Operation;
use App\Services\CardInvoiceSummaryService;
use App\Services\DashboardReadService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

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
            ->with(['invoices' => fn ($query) => $query->orderByDesc('period_start')])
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
            ->with(['invoices' => fn ($query) => $query->orderByDesc('period_start')])
            ->findOrFail($card);
        $summaries = $invoiceSummaries->forInvoices($model->invoices->pluck('id')->all());

        return response()->json(['data' => $this->cardPayload($model, $summaries)]);
    }

    public function invoices(Request $request, CardInvoiceSummaryService $invoiceSummaries): JsonResponse
    {
        $invoices = CardInvoice::query()
            ->where('user_id', $request->user()->id)
            ->with('card')
            ->orderByDesc('period_start')
            ->get();
        $summaries = $invoiceSummaries->forInvoices($invoices->pluck('id')->all());

        return response()->json([
            'data' => $invoices->map(fn (CardInvoice $invoice): array => $this->invoicePayload($invoice, $summaries[$invoice->id] ?? null))->values()->all(),
        ]);
    }

    public function operations(Request $request): JsonResponse
    {
        $operations = Operation::query()
            ->where('user_id', $request->user()->id)
            ->where('state', '!=', 'SUPERSEDED')
            ->with(['category', 'account', 'plannedAccount', 'entries.invoice', 'entries.account', 'transferLegs.account'])
            ->orderByDesc('effective_at')
            ->orderByDesc('planned_at')
            ->orderByDesc('id')
            ->get();

        return response()->json(['data' => $operations]);
    }

    public function operationsPage(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'month' => ['sometimes', 'required', 'date_format:Y-m'],
            'date' => ['sometimes', 'required', 'date_format:Y-m-d'],
            'state' => ['sometimes', 'required', 'in:PENDING,REALIZED,CANCELLED'],
            'type' => ['sometimes', 'required', 'in:EXPENSE,INCOME,TRANSFER,PURCHASE'],
            'account_id' => ['sometimes', 'required', 'integer', 'min:1'],
            'category_id' => ['sometimes', 'required', 'integer', 'min:1'],
            'search' => ['sometimes', 'nullable', 'string', 'max:120'],
            'per_page' => ['sometimes', 'required', 'integer', 'min:1', 'max:100'],
            'page' => ['sometimes', 'required', 'integer', 'min:1'],
        ]);

        abort_if(isset($filters['month'], $filters['date']), 422, 'Escolha mês ou data, não ambos.');

        $query = Operation::query()
            ->where('user_id', $request->user()->id)
            ->where('state', '!=', 'SUPERSEDED')
            ->with(['category', 'account', 'plannedAccount', 'entries.invoice', 'entries.account', 'transferLegs.account']);

        if (isset($filters['month'])) {
            $start = $filters['month'].'-01';
            $end = (new \DateTimeImmutable($start))->modify('+1 month')->format('Y-m-d');
            $query->whereRaw('COALESCE(transaction_at, effective_at, planned_at) >= ?', [$start.' 00:00:00'])
                ->whereRaw('COALESCE(transaction_at, effective_at, planned_at) < ?', [$end.' 00:00:00']);
        }

        if (isset($filters['date'])) {
            $query->whereRaw('DATE(COALESCE(transaction_at, effective_at, planned_at)) = ?', [$filters['date']]);
        }

        if (isset($filters['state'])) {
            $query->where('state', $filters['state']);
        }
        if (isset($filters['type'])) {
            $query->where('operation_type', $filters['type']);
        }
        if (isset($filters['category_id'])) {
            $query->where('category_id', $filters['category_id']);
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
                ],
            ],
        ]);
    }

    /** @param array<int, array{obligation_amount:string,paid_amount:string,open_amount:string}> $summaries
     * @return array<string, mixed>
     */
    private function cardPayload(Card $card, array $summaries): array
    {
        $invoices = $card->invoices
            ->map(fn (CardInvoice $invoice): array => $this->invoicePayload($invoice, $summaries[$invoice->id] ?? null));
        $used = $invoices->reduce(
            fn (string $carry, array $invoice): string => bcadd($carry, $invoice['summary']['open_amount'], 4),
            '0.0000',
        );

        return array_merge($card->toArray(), [
            'summary' => [
                'used_amount' => $used,
                'available_amount' => bcsub((string) $card->credit_limit, $used, 4),
            ],
            'invoices' => $invoices->values()->all(),
        ]);
    }

    /** @param array{obligation_amount:string,paid_amount:string,open_amount:string}|null $summary
     * @return array<string, mixed>
     */
    private function invoicePayload(CardInvoice $invoice, ?array $summary): array
    {
        $payload = $invoice->toArray();
        $payload['summary'] = $summary ?? [
            'obligation_amount' => '0.0000',
            'paid_amount' => '0.0000',
            'open_amount' => '0.0000',
        ];

        return $payload;
    }
}
