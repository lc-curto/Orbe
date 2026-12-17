<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Models\Card;
use App\Models\CardInvoice;
use App\Models\Operation;
use App\Models\PurchaseAllocation;
use App\Services\RecurrenceService;
use App\Services\PurchaseCancellationService;
use App\Services\PurchaseRefundCancellationService;
use App\Services\PurchaseRefundService;
use App\Models\RecurrenceOccurrence;
use App\Models\RecurrenceSchedule;
use App\Services\CardInvoicePaymentService;
use App\Services\CardInvoiceSummaryService;
use App\Services\BasicOperationService;
use App\Services\CardRegistrationService;
use App\Services\PurchaseService;
use App\Services\InstallmentPlanService;
use App\Services\TransferService;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;

final class QaMovementsPreviewSeeder extends Seeder
{
    public function run(): void
    {
        DB::transaction(function (): void {
            $user = $this->createUser();
            $accounts = $this->createAccounts($user);
            $categories = $this->createCategories($user);

            $this->seedBasicMovements($user, $accounts, $categories);
            $this->seedTransfers($user, $accounts);
            $this->seedInstallmentPlans($user, $accounts, $categories);
            $this->seedCardPurchases($user, $accounts, $categories);
            $this->seedCardPayments($user, $accounts);
            $this->seedRefunds($user, $accounts, $categories);
            $this->seedRecurrences($user, $accounts, $categories);
            $this->seedPaginationScenario($user, $accounts, $categories);
        });
    }

    private function createUser(): mixed
    {
        return \App\Models\User::query()->firstOrCreate(
            ['email' => 'test@example.com'],
            ['name' => 'Orbe QA', 'password' => 'password'],
        );
    }

    private function createAccounts(mixed $user): array
    {
        $definitions = [
            'bank' => ['name' => 'QA Preview — Conta Banco', 'account_type' => 'BANK'],
            'cash' => ['name' => 'QA Preview — Dinheiro', 'account_type' => 'CASH'],
            'savings' => ['name' => 'QA Preview — Poupança', 'account_type' => 'BANK'],
        ];

        $accounts = [];

        foreach ($definitions as $key => $definition) {
            $accounts[$key] = \App\Models\FinancialAccount::query()->updateOrCreate(
                ['user_id' => $user->id, 'name' => $definition['name']],
                ['account_type' => $definition['account_type'], 'status' => 'ACTIVE'],
            );
        }

        return $accounts;
    }

    private function createCategories(mixed $user): array
    {
        $definitions = [
            'food' => ['name' => 'QA Preview — Alimentação', 'nature' => 'EXPENSE', 'classification' => 'VARIABLE'],
            'housing' => ['name' => 'QA Preview — Habitação', 'nature' => 'EXPENSE', 'classification' => 'FIXED'],
            'transport' => ['name' => 'QA Preview — Transportes', 'nature' => 'EXPENSE', 'classification' => 'VARIABLE'],
            'salary' => ['name' => 'QA Preview — Salário', 'nature' => 'INCOME', 'classification' => 'FIXED'],
            'other_income' => ['name' => 'QA Preview — Outros rendimentos', 'nature' => 'INCOME', 'classification' => 'VARIABLE'],
        ];

        $categories = [];

        foreach ($definitions as $key => $definition) {
            $categories[$key] = \App\Models\Category::query()->updateOrCreate(
                [
                    'user_id' => $user->id,
                    'name' => $definition['name'],
                    'nature' => $definition['nature'],
                ],
                [
                    'classification' => $definition['classification'],
                    'status' => 'ACTIVE',
                    'is_system' => false,
                ],
            );
        }

        return $categories;
    }

    private function seedBasicMovements(mixed $user, array $accounts, array $categories): void
    {
        $service = app(BasicOperationService::class);
        $today = CarbonImmutable::today();

        $service->create(
            $user->id,
            'INCOME',
            '2200.00',
            $accounts['bank']->id,
            $categories['salary']->id,
            'QA Preview — Salário recebido',
            'REALIZED',
            $today->toDateString(),
            null,
            'qa:preview:basic:salary',
        );

        $service->create(
            $user->id,
            'EXPENSE',
            '86.40',
            $accounts['bank']->id,
            $categories['food']->id,
            'QA Preview — Supermercado',
            'REALIZED',
            $today->toDateString(),
            null,
            'qa:preview:basic:supermarket',
        );

        $service->create(
            $user->id,
            'EXPENSE',
            '850.00',
            null,
            $categories['housing']->id,
            'QA Preview — Renda pendente',
            'PENDING',
            null,
            $today->addDays(3)->toDateString(),
            'qa:preview:basic:rent',
            $accounts['bank']->id,
        );

        $service->create(
            $user->id,
            'INCOME',
            '180.00',
            null,
            $categories['other_income']->id,
            'QA Preview — Trabalho extra pendente',
            'PENDING',
            null,
            $today->addDays(5)->toDateString(),
            'qa:preview:basic:extra-income',
        );
    }

    private function seedTransfers(mixed $user, array $accounts): void
    {
        $service = app(TransferService::class);
        $today = CarbonImmutable::today();

        $service->create(
            $user->id,
            '150.00',
            [
                'out' => [
                    'account_id' => $accounts['bank']->id,
                    'state' => 'REALIZED',
                    'effective_at' => $today->toDateString(),
                ],
                'in' => [
                    'account_id' => $accounts['savings']->id,
                    'state' => 'REALIZED',
                    'effective_at' => $today->toDateString(),
                ],
            ],
            'QA Preview — Transferência realizada',
            'qa:preview:transfer:realized',
        );

        $service->create(
            $user->id,
            '75.00',
            [
                'out' => [
                    'account_id' => $accounts['bank']->id,
                    'state' => 'PENDING',
                    'planned_at' => $today->addDays(2)->toDateString(),
                ],
                'in' => [
                    'account_id' => $accounts['cash']->id,
                    'state' => 'PENDING',
                    'planned_at' => $today->addDays(2)->toDateString(),
                ],
            ],
            'QA Preview — Transferência programada',
            'qa:preview:transfer:pending',
        );

        $service->create(
            $user->id,
            '90.00',
            [
                'out' => [
                    'account_id' => $accounts['bank']->id,
                    'state' => 'REALIZED',
                    'effective_at' => $today->toDateString(),
                ],
                'in' => [
                    'account_id' => $accounts['savings']->id,
                    'state' => 'PENDING',
                    'planned_at' => $today->addDays(3)->toDateString(),
                ],
            ],
            'QA Preview — Transferência parcialmente realizada',
            'qa:preview:transfer:partial',
        );
    }

    private function seedInstallmentPlans(mixed $user, array $accounts, array $categories): void
    {
        $service = app(InstallmentPlanService::class);

        $service->create($user->id, [
            'total_amount' => '900.00',
            'installments_count' => 6,
            'first_due_at' => '2026-12-15',
            'incurred_at' => '2026-12-01',
            'first_installment_paid' => true,
            'account_id' => $accounts['bank']->id,
            'paid_at' => '2026-12-10',
            'category_id' => $categories['food']->id,
            'description' => 'QA Preview — Equipamento de trabalho',
            'idempotency_key' => 'qa:preview:installment-plan:equipment',
        ]);

        $service->create($user->id, [
            'total_amount' => '600.00',
            'installments_count' => 4,
            'first_due_at' => '2027-01-15',
            'incurred_at' => '2026-12-01',
            'first_installment_paid' => false,
            'account_id' => $accounts['bank']->id,
            'paid_at' => null,
            'category_id' => $categories['housing']->id,
            'description' => 'QA Preview — Mobiliário',
            'idempotency_key' => 'qa:preview:installment-plan:furniture',
        ]);
    }

    private function seedCardPurchases(mixed $user, array $accounts, array $categories): void
    {
        $cardName = 'QA Preview — Cartão principal';

        $card = Card::query()
            ->where('user_id', $user->id)
            ->where('name', $cardName)
            ->first();

        if ($card === null) {
            $card = app(CardRegistrationService::class)->create(
                userId: $user->id,
                name: $cardName,
                creditLimit: '5000.00',
                closingDay: 20,
                dueDay: 5,
                openingAmount: '0.00',
                distributions: [],
            );
        } else {
            if (
                $card->status !== 'ACTIVE'
                || (int) $card->closing_day !== 20
                || (int) $card->due_day !== 5
            ) {
                throw new RuntimeException(
                    'O cartão QA Preview existente tem configuração incompatível. Revê-o antes de continuar.'
                );
            }

            $hasOpenInvoice = CardInvoice::query()
                ->where('card_id', $card->id)
                ->where('cycle_state', 'OPEN')
                ->exists();

            if (! $hasOpenInvoice) {
                throw new RuntimeException(
                    'O cartão QA Preview existente não tem fatura aberta. Não será reconstruído automaticamente.'
                );
            }
        }

        $today = CarbonImmutable::today();
        $monthKey = $today->format('Y-m');
        $prefix = 'qa:preview:card-purchase:';

        $fixturesFromOtherMonths = \App\Models\Operation::query()
            ->where('user_id', $user->id)
            ->where('idempotency_key', 'like', $prefix.'%')
            ->where('idempotency_key', 'not like', $prefix.$monthKey.':%')
            ->exists();

        if ($fixturesFromOtherMonths) {
            throw new RuntimeException(
                'Existem compras QA Preview de outro mês. Revê os dados antes de criar novas compras.'
            );
        }

        $scenarios = [
            [
                'key' => $prefix.$monthKey.':single',
                'amount' => '120.00',
                'installments' => 1,
                'purchased_at' => $today->toDateString(),
                'description' => 'QA Preview — Compra à vista no cartão',
            ],
            [
                'key' => $prefix.$monthKey.':installments',
                'amount' => '360.00',
                'installments' => 3,
                'purchased_at' => $today->toDateString(),
                'description' => 'QA Preview — Compra parcelada no cartão (3x)',
            ],
            [
                'key' => $prefix.$monthKey.':historical',
                'amount' => '80.00',
                'installments' => 1,
                'purchased_at' => $today->subMonthNoOverflow()->toDateString(),
                'description' => 'QA Preview — Compra histórica para liquidação',
            ],
            [
                'key' => $prefix.$monthKey.':cancelable',
                'amount' => '200.00',
                'installments' => 2,
                'purchased_at' => $today->toDateString(),
                'description' => 'QA Preview — Compra para cancelamento',
            ],
        ];

        $purchaseService = app(PurchaseService::class);

        foreach ($scenarios as $scenario) {
            $exists = \App\Models\Operation::query()
                ->where('user_id', $user->id)
                ->where('idempotency_key', $scenario['key'])
                ->exists();

            if ($exists) {
                continue;
            }

            $purchaseService->createForCard(
                userId: $user->id,
                cardId: $card->id,
                amount: $scenario['amount'],
                purchasedAt: $scenario['purchased_at'],
                installmentsCount: $scenario['installments'],
                categoryId: $categories['food']->id,
                idempotencyKey: $scenario['key'],
                description: $scenario['description'],
            );
        }
    }

    private function seedCardPayments(mixed $user, array $accounts): void
    {
        $today = CarbonImmutable::today();
        $dateKey = $today->format('Ymd');
        $prefix = 'qa:preview:card-payment:';

        $oldFixtures = Operation::query()
            ->where('user_id', $user->id)
            ->where('idempotency_key', 'like', $prefix.'%')
            ->where('idempotency_key', 'not like', $prefix.$dateKey.':%')
            ->exists();

        if ($oldFixtures) {
            throw new RuntimeException(
                'Existem pagamentos QA Preview de outro dia. Revê os dados antes de continuar.'
            );
        }

        $purchasePrefix = 'qa:preview:card-purchase:'.$today->format('Y-m').':';

        $partialPurchase = Operation::query()
            ->where('user_id', $user->id)
            ->where('idempotency_key', $purchasePrefix.'single')
            ->firstOrFail();

        $historicalPurchase = Operation::query()
            ->where('user_id', $user->id)
            ->where('idempotency_key', $purchasePrefix.'historical')
            ->firstOrFail();

        $partialAllocation = PurchaseAllocation::query()
            ->where('purchase_operation_id', $partialPurchase->id)
            ->firstOrFail();

        $historicalAllocation = PurchaseAllocation::query()
            ->where('purchase_operation_id', $historicalPurchase->id)
            ->firstOrFail();

        $summaryService = app(CardInvoiceSummaryService::class);
        $paymentService = app(CardInvoicePaymentService::class);

        $partialKey = $prefix.$dateKey.':partial';

        $partialExists = Operation::query()
            ->where('user_id', $user->id)
            ->where('idempotency_key', $partialKey)
            ->exists();

        if (! $partialExists) {
            $partialSummary = $summaryService->forInvoice(
                $partialAllocation->invoice_id
            );

            if (bccomp($partialSummary['open_amount'], '50.0000', 4) <= 0) {
                throw new RuntimeException(
                    'A fatura não tem saldo suficiente para o pagamento parcial de 50 €.'
                );
            }

            $paymentService->pay(
                userId: $user->id,
                invoiceId: $partialAllocation->invoice_id,
                accountId: $accounts['bank']->id,
                amount: '50.0000',
                paidAt: $today->toDateString(),
                idempotencyKey: $partialKey,
            );
        }

        $fullKey = $prefix.$dateKey.':full';

        $fullExists = Operation::query()
            ->where('user_id', $user->id)
            ->where('idempotency_key', $fullKey)
            ->exists();

        if (! $fullExists) {
            $historicalSummary = $summaryService->forInvoice(
                $historicalAllocation->invoice_id
            );

            $openAmount = (string) $historicalSummary['open_amount'];

            if (bccomp($openAmount, '0', 4) <= 0) {
                throw new RuntimeException(
                    'A fatura histórica não tem saldo em aberto para liquidação.'
                );
            }

            $paymentService->pay(
                userId: $user->id,
                invoiceId: $historicalAllocation->invoice_id,
                accountId: $accounts['bank']->id,
                amount: $openAmount,
                paidAt: $today->toDateString(),
                idempotencyKey: $fullKey,
            );
        }
    }

    private function seedRefunds(mixed $user, array $accounts, array $categories): void
    {
        $today = CarbonImmutable::today();
        $dateKey = $today->format('Ymd');
        $prefix = 'qa:preview:refund:';
        $purchasePrefix = 'qa:preview:card-purchase:'.$today->format('Y-m').':';

        $single = Operation::query()
            ->where('user_id', $user->id)
            ->where('idempotency_key', $purchasePrefix.'single')
            ->firstOrFail();

        $installmentPurchase = Operation::query()
            ->where('user_id', $user->id)
            ->where('idempotency_key', $purchasePrefix.'installments')
            ->firstOrFail();

        $singleKey = $prefix.$dateKey.':account';
        $refundService = app(PurchaseRefundService::class);

        $accountRefund = Operation::query()
            ->where('user_id', $user->id)
            ->where('idempotency_key', $singleKey)
            ->first();

        if ($accountRefund === null) {
            $accountRefund = $refundService->refund(
                userId: $user->id,
                purchase: $single,
                amount: '20.00',
                destinationType: 'ACCOUNT',
                destinationId: $accounts['bank']->id,
                refundedAt: $today->toDateString(),
                idempotencyKey: $singleKey,
            );
        }

        $cancelRefundKey = $prefix.$dateKey.':cancel-refund';
        $cancelRefund = Operation::query()
            ->where('user_id', $user->id)
            ->where('idempotency_key', $cancelRefundKey)
            ->first();

        if ($cancelRefund === null) {
            $cancelRefund = $refundService->refund(
                userId: $user->id,
                purchase: $single,
                amount: '10.00',
                destinationType: 'ACCOUNT',
                destinationId: $accounts['bank']->id,
                refundedAt: $today->toDateString(),
                idempotencyKey: $cancelRefundKey,
            );
        }

        if ($cancelRefund->state === 'REALIZED') {
            app(PurchaseRefundCancellationService::class)->cancel(
                $user->id,
                $cancelRefund,
            );
        }

        $installmentKey = $prefix.$dateKey.':reduced';

        $existingAdjustmentRefund = Operation::query()
            ->where('user_id', $user->id)
            ->where('idempotency_key', $installmentKey)
            ->first();

        if ($existingAdjustmentRefund === null) {
            $allocation = PurchaseAllocation::query()
                ->where('purchase_operation_id', $installmentPurchase->id)
                ->join('card_invoices', 'card_invoices.id', '=', 'purchase_allocations.invoice_id')
                ->whereDate('card_invoices.period_end', '>=', $today->toDateString())
                ->orderBy('card_invoices.period_end')
                ->select('purchase_allocations.*')
                ->first();

            if ($allocation === null) {
                throw new RuntimeException(
                    'Não existe prestação elegível para o cenário de redução.'
                );
            }

            $refundService->refund(
                userId: $user->id,
                purchase: $installmentPurchase,
                amount: '30.00',
                destinationType: 'INVOICE',
                destinationId: $allocation->invoice_id,
                refundedAt: $today->toDateString(),
                idempotencyKey: $installmentKey,
                installmentPlanAction: 'REDUCED',
            );
        }

        $cancelable = Operation::query()
            ->where('user_id', $user->id)
            ->where('idempotency_key', $purchasePrefix.'cancelable')
            ->firstOrFail();

        $cancellationKey = $prefix.$dateKey.':purchase-cancellation';

        $alreadyCancelled = Operation::query()
            ->where('user_id', $user->id)
            ->where('source_operation_id', $cancelable->id)
            ->exists();

        if (
            !$alreadyCancelled
            && !Operation::query()
                ->where('user_id', $user->id)
                ->where('idempotency_key', $cancellationKey)
                ->exists()
        ) {
            app(PurchaseCancellationService::class)->cancel(
                $user->id,
                $cancelable,
                $cancellationKey,
            );
        }
    }

    private function seedRecurrences(mixed $user, array $accounts, array $categories): void
    {
        $today = CarbonImmutable::today();
        $key = 'qa:preview:recurrence:monthly-expense';

        $schedule = RecurrenceSchedule::query()
            ->where('user_id', $user->id)
            ->where('idempotency_key', $key)
            ->first();

        $service = app(RecurrenceService::class);

        if ($schedule === null) {
            $schedule = $service->createSchedule(
                userId: $user->id,
                nature: 'EXPENSE',
                amount: '45.00',
                categoryId: $categories['transport']->id,
                description: 'QA Preview — Recorrência mensal',
                frequency: 'MONTHLY',
                firstOccurrenceAt: $today->setTime(9, 0)->toDateTimeString(),
                endAt: null,
                idempotencyKey: $key,
            );
        }

        $until = $today->addMonths(3)->endOfMonth();

        $schedule = $service->generate(
            $user->id,
            $schedule,
            $until->toDateTimeString(),
        );

        $occurrences = $service->listOccurrences($user->id, $schedule);

        if ($occurrences->count() < 3) {
            throw new RuntimeException(
                'A recorrência QA Preview não gerou as três ocorrências esperadas.'
            );
        }

        $first = $occurrences->get(0);
        if ($first->state === 'PENDING') {
            $service->materialize(
                $user->id,
                $first,
                $accounts['bank']->id,
                $today->toDateString(),
            );
        }

        $second = $occurrences->get(1);
        if ($second->state === 'PENDING') {
            $service->updateOccurrenceAndFollowing(
                $user->id,
                $second,
                [
                    'amount' => '48.00',
                    'description' => 'QA Preview — Recorrência alterada',
                ],
            );
        }

        $third = $occurrences->get(2)->fresh();
        if ($third->state === 'PENDING') {
            $service->cancel(
                $user->id,
                $third,
            );
        }
    }

    private function seedPaginationScenario(mixed $user, array $accounts, array $categories): void
    {
        $today = CarbonImmutable::today();
        $monthKey = $today->format('Y-m');
        $prefix = 'qa:preview:pagination:';

        $oldFixtures = Operation::query()
            ->where('user_id', $user->id)
            ->where('idempotency_key', 'like', $prefix.'%')
            ->where('idempotency_key', 'not like', $prefix.$monthKey.':%')
            ->exists();

        if ($oldFixtures) {
            throw new RuntimeException(
                'Existem movimentos de paginação QA Preview de outro mês.'
            );
        }

        $service = app(BasicOperationService::class);
        $date = $today->startOfMonth()->toDateString();

        for ($index = 1; $index <= 105; $index++) {
            $number = str_pad((string) $index, 3, '0', STR_PAD_LEFT);

            $service->create(
                userId: $user->id,
                nature: 'EXPENSE',
                amount: '1.00',
                accountId: $accounts['bank']->id,
                categoryId: $categories['food']->id,
                description: 'QA Preview — Paginação '.$number,
                state: 'REALIZED',
                effectiveAt: $date,
                plannedAt: null,
                idempotencyKey: $prefix.$monthKey.':'.$number,
            );
        }
    }
}
