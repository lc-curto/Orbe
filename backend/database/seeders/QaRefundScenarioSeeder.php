<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Models\Card;
use App\Models\Category;
use App\Models\FinancialAccount;
use App\Models\User;
use App\Services\CardInvoicePaymentService;
use App\Services\PurchaseService;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

final class QaRefundScenarioSeeder extends Seeder
{
    private const PURCHASE_AMOUNT = '600.00';
    private const INSTALLMENTS = 6;

    public function run(): void
    {
        DB::transaction(function (): void {
            $user = User::query()->firstOrCreate(
                ['email' => 'test@example.com'],
                ['name' => 'Orbe QA', 'password' => 'password'],
            );

            $card = Card::query()->firstOrCreate(
                ['user_id' => $user->id, 'name' => 'Cartão QA — Devoluções'],
                [
                    'credit_limit' => '5000.0000',
                    'closing_day' => 20,
                    'due_day' => 5,
                    'status' => 'ACTIVE',
                ],
            );

            $paidScenarioCard = Card::query()->firstOrCreate(
                ['user_id' => $user->id, 'name' => 'Cartão QA — Prestações pagas'],
                [
                    'credit_limit' => '5000.0000',
                    'closing_day' => 20,
                    'due_day' => 5,
                    'status' => 'ACTIVE',
                ],
            );

            $account = FinancialAccount::query()->firstOrCreate(
                ['user_id' => $user->id, 'name' => 'Conta QA — Pagamento de faturas'],
                ['account_type' => 'BANK', 'status' => 'ACTIVE'],
            );

            $category = Category::query()->firstOrCreate(
                ['user_id' => $user->id, 'name' => 'QA — Compras para devolução', 'nature' => 'EXPENSE'],
                ['status' => 'ACTIVE'],
            );

            $today = CarbonImmutable::today();
            $purchaseService = app(PurchaseService::class);

            $dateKey = $today->format('Ymd');
            $scenarios = [
                [
                    'key' => 'qa:refund:keep:'.$dateKey,
                    'description' => 'QA PR28 — KEEP — 600 EUR em 6x100',
                    'date' => $today->toDateString(),
                ],
                [
                    'key' => 'qa:refund:reduced:'.$dateKey,
                    'description' => 'QA PR28 — REDUCED — 600 EUR em 6x100',
                    'date' => $today->toDateString(),
                ],
                [
                    'key' => 'qa:refund:cancelled:'.$dateKey,
                    'description' => 'QA PR28 — CANCELLED — 600 EUR em 6x100',
                    'date' => $today->toDateString(),
                ],
            ];

            foreach ($scenarios as $scenario) {
                $purchaseService->createForCard(
                    userId: $user->id,
                    cardId: $card->id,
                    amount: self::PURCHASE_AMOUNT,
                    purchasedAt: $scenario['date'],
                    installmentsCount: self::INSTALLMENTS,
                    categoryId: $category->id,
                    idempotencyKey: $scenario['key'],
                    description: $scenario['description'],
                );
            }

            // Anchor the purchase to the previous month: installment 1 belongs
            // to a closed cycle, installment 2 to the current cycle, and
            // installments 3–6 to future cycles. This avoids overdue
            // unpaid installments regardless of the day the seeder runs.
            $paidScenarioKey = 'qa:refund:paid-installments:'.$dateKey;
            $paidScenarioDate = $today->subMonthsNoOverflow(1)->setDay(6)->toDateString();
            $paidPurchase = $purchaseService->createForCard(
                userId: $user->id,
                cardId: $paidScenarioCard->id,
                amount: self::PURCHASE_AMOUNT,
                purchasedAt: $paidScenarioDate,
                installmentsCount: self::INSTALLMENTS,
                categoryId: $category->id,
                idempotencyKey: $paidScenarioKey,
                description: 'QA PR28 — PRESTAÇÕES PAGAS — 600 EUR em 6x100',
            );

            $allocations = $paidPurchase->purchaseAllocations()
                ->with('invoice')
                ->orderBy('id')
                ->get();

            if ($allocations->count() !== self::INSTALLMENTS) {
                throw new \RuntimeException('O cenário com prestações pagas não criou exatamente seis alocações.');
            }

            $paymentService = app(CardInvoicePaymentService::class);
            foreach ($allocations->take(2) as $index => $allocation) {
                $paymentService->pay(
                    userId: $user->id,
                    invoiceId: (int) $allocation->invoice_id,
                    accountId: $account->id,
                    amount: '100.00',
                    paidAt: $today->toDateString(),
                    idempotencyKey: 'qa:refund:paid-installment:'.$dateKey.':'.($index + 1),
                );
            }

            $this->command?->info('QA PR #28 preparado para test@example.com.');
            $this->command?->table(
                ['Cenário', 'Compra', 'Prestações', 'Estado inicial'],
                [
                    ['KEEP', '600,00 €', '6 × 100,00 €', 'Todas por pagar'],
                    ['REDUCED', '600,00 €', '6 × 100,00 €', 'Todas por pagar'],
                    ['CANCELLED', '600,00 €', '6 × 100,00 €', 'Todas por pagar'],
                    ['PRESTAÇÕES PAGAS', '600,00 €', '6 × 100,00 €', '2 pagas + 4 por pagar'],
                ],
            );
        });
    }
}
