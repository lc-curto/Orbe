<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Models\Card;
use App\Models\CardInvoice;
use App\Models\Category;
use App\Models\FinancialAccount;
use App\Models\FinancialEntry;
use App\Models\Operation;
use App\Models\PurchaseAllocation;
use App\Models\RecurrenceSchedule;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

final class QaFinancialRouteF01Seeder extends Seeder
{
    public function run(): void
    {
        DB::transaction(function (): void {
            $today = CarbonImmutable::today();

            $user = User::query()->updateOrCreate(
                ['email' => 'test@example.com'],
                ['name' => 'Orbe QA', 'password' => 'password'],
            );

            $account = FinancialAccount::query()->updateOrCreate(
                ['user_id' => $user->id, 'name' => 'QA F-01 — Conta Banco'],
                ['account_type' => 'BANK', 'status' => 'ACTIVE'],
            );

            $expenseCategory = Category::query()->updateOrCreate(
                ['user_id' => $user->id, 'name' => 'QA F-01 — Despesas', 'nature' => 'EXPENSE'],
                ['status' => 'ACTIVE'],
            );

            $incomeCategory = Category::query()->updateOrCreate(
                ['user_id' => $user->id, 'name' => 'QA F-01 — Rendimentos', 'nature' => 'INCOME'],
                ['status' => 'ACTIVE'],
            );

            $this->realizedOperation(
                $user->id,
                $account->id,
                null,
                'qa:f01:opening-balance',
                'ACCOUNT_OPENING_BALANCE',
                '1000.0000',
                'QA F-01 — Saldo inicial',
                $today->subDays(20)->setTime(9, 0),
                'INCREASE',
            );

            $this->realizedOperation(
                $user->id,
                $account->id,
                $incomeCategory->id,
                'qa:f01:realized-income',
                'INCOME',
                '500.0000',
                'QA F-01 — Rendimento realizado',
                $today->subDays(5)->setTime(10, 0),
                'INCREASE',
            );

            $this->realizedOperation(
                $user->id,
                $account->id,
                $expenseCategory->id,
                'qa:f01:realized-expense',
                'EXPENSE',
                '200.0000',
                'QA F-01 — Despesa realizada',
                $today->subDays(2)->setTime(12, 0),
                'DECREASE',
            );

            $this->pendingOperation(
                $user->id,
                $expenseCategory->id,
                'qa:f01:overdue-expense',
                'EXPENSE',
                '100.0000',
                'QA F-01 — Despesa pendente vencida',
                $today->subDays(3)->setTime(9, 0),
            );

            $this->pendingOperation(
                $user->id,
                $incomeCategory->id,
                'qa:f01:overdue-income',
                'INCOME',
                '150.0000',
                'QA F-01 — Rendimento pendente vencido',
                $today->subDays(4)->setTime(9, 0),
            );

            $this->pendingOperation(
                $user->id,
                $expenseCategory->id,
                'qa:f01:future-expense',
                'EXPENSE',
                '80.0000',
                'QA F-01 — Despesa futura',
                $today->addDays(3)->setTime(9, 0),
            );

            $this->pendingOperation(
                $user->id,
                $incomeCategory->id,
                'qa:f01:future-income',
                'INCOME',
                '250.0000',
                'QA F-01 — Rendimento futuro',
                $today->addDays(5)->setTime(9, 0),
            );

            RecurrenceSchedule::query()->updateOrCreate(
                ['user_id' => $user->id, 'idempotency_key' => 'qa:f01:overdue-recurrence'],
                [
                    'nature' => 'EXPENSE',
                    'amount' => '50.0000',
                    'account_id' => $account->id,
                    'category_id' => $expenseCategory->id,
                    'description' => 'QA F-01 — Recorrência vencida',
                    'frequency' => 'MONTHLY',
                    'first_occurrence_at' => $today->subDays(2)->setTime(8, 0),
                    'status' => 'ACTIVE',
                    'end_at' => $today->subDays(2)->setTime(8, 0),
                ],
            );

            $this->overdueInvoice($user, $expenseCategory, $today);
        });
    }

    private function realizedOperation(
        int $userId,
        int $accountId,
        ?int $categoryId,
        string $key,
        string $type,
        string $amount,
        string $description,
        CarbonImmutable $date,
        string $effect,
    ): void {
        $operation = Operation::query()->updateOrCreate(
            ['user_id' => $userId, 'idempotency_key' => $key],
            [
                'category_id' => $categoryId,
                'account_id' => $accountId,
                'operation_type' => $type,
                'state' => 'REALIZED',
                'amount' => $amount,
                'description' => $description,
                'effective_at' => $date,
                'planned_at' => null,
            ],
        );

        FinancialEntry::query()->updateOrCreate(
            ['user_id' => $userId, 'operation_id' => $operation->id, 'effect' => $effect],
            [
                'account_id' => $accountId,
                'invoice_id' => null,
                'amount' => $amount,
                'state' => 'REALIZED',
                'effective_at' => $date,
            ],
        );
    }

    private function pendingOperation(
        int $userId,
        int $categoryId,
        string $key,
        string $type,
        string $amount,
        string $description,
        CarbonImmutable $plannedAt,
    ): void {
        $operation = Operation::query()->updateOrCreate(
            ['user_id' => $userId, 'idempotency_key' => $key],
            [
                'category_id' => $categoryId,
                'account_id' => null,
                'operation_type' => $type,
                'state' => 'PENDING',
                'amount' => $amount,
                'description' => $description,
                'effective_at' => null,
                'planned_at' => $plannedAt,
            ],
        );

        $operation->entries()->delete();
    }

    private function overdueInvoice(User $user, Category $category, CarbonImmutable $today): void
    {
        $periodStart = $today->subMonthNoOverflow()->startOfMonth();
        $periodEnd = $today->subMonthNoOverflow()->endOfMonth();
        $dueDate = $today->subDay();

        $card = Card::query()->updateOrCreate(
            ['user_id' => $user->id, 'name' => 'QA F-01 — Cartão'],
            [
                'credit_limit' => '2000.0000',
                'closing_day' => 28,
                'due_day' => $dueDate->day,
                'status' => 'ACTIVE',
            ],
        );

        $invoice = CardInvoice::query()->updateOrCreate(
            [
                'card_id' => $card->id,
                'period_start' => $periodStart->toDateString(),
                'period_end' => $periodEnd->toDateString(),
            ],
            [
                'user_id' => $user->id,
                'due_date' => $dueDate->toDateString(),
                'cycle_state' => 'CLOSED',
            ],
        );

        $purchaseDate = $periodStart->addDays(14)->setTime(12, 0);
        $purchase = Operation::query()->updateOrCreate(
            ['user_id' => $user->id, 'idempotency_key' => 'qa:f01:overdue-invoice-purchase'],
            [
                'category_id' => $category->id,
                'account_id' => null,
                'operation_type' => 'PURCHASE',
                'state' => 'REALIZED',
                'amount' => '300.0000',
                'description' => 'QA F-01 — Compra associada à fatura vencida',
                'effective_at' => $purchaseDate,
                'planned_at' => null,
            ],
        );

        FinancialEntry::query()->updateOrCreate(
            ['user_id' => $user->id, 'operation_id' => $purchase->id, 'invoice_id' => $invoice->id],
            [
                'account_id' => null,
                'amount' => '300.0000',
                'effect' => 'DECREASE',
                'state' => 'REALIZED',
                'effective_at' => $purchaseDate,
            ],
        );

        PurchaseAllocation::query()->updateOrCreate(
            ['purchase_operation_id' => $purchase->id, 'invoice_id' => $invoice->id],
            ['amount' => '300.0000'],
        );
    }
}
