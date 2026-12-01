<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Models\Category;
use App\Models\FinancialAccount;
use App\Models\FinancialEntry;
use App\Models\Operation;
use App\Models\User;
use Illuminate\Database\Seeder;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Creates a predictable, non-destructive dataset for local UI/API QA.
 *
 * Intended for development databases only. It creates opening-balance entries
 * through financial_entries, plus repeatable realized and pending operations.
 */
final class QaFinancialDataSeeder extends Seeder
{
    public function run(): void
    {
        DB::transaction(function (): void {
            $user = User::firstOrCreate(
                ['email' => 'test@example.com'],
                ['name' => 'Orbe QA', 'password' => 'password'],
            );

            $accounts = [
                ['name' => 'QA — Conta Banco', 'account_type' => 'BANK', 'status' => 'ACTIVE'],
                ['name' => 'QA — Conta Dinheiro', 'account_type' => 'CASH', 'status' => 'ACTIVE'],
                ['name' => 'QA — Conta Encerrada', 'account_type' => 'BANK', 'status' => 'CLOSED'],
            ];

            $accountModels = [];
            foreach ($accounts as $attributes) {
                $accountModels[$attributes['name']] = FinancialAccount::updateOrCreate(
                    ['user_id' => $user->id, 'name' => $attributes['name']],
                    ['account_type' => $attributes['account_type'], 'status' => $attributes['status']],
                );
            }

            $categories = [
                ['name' => 'QA — Alimentação', 'nature' => 'EXPENSE', 'status' => 'ACTIVE'],
                ['name' => 'QA — Transportes', 'nature' => 'EXPENSE', 'status' => 'ACTIVE'],
                ['name' => 'QA — Habitação', 'nature' => 'EXPENSE', 'status' => 'ACTIVE'],
                ['name' => 'QA — Lazer', 'nature' => 'EXPENSE', 'status' => 'ACTIVE'],
                ['name' => 'QA — Salário', 'nature' => 'INCOME', 'status' => 'ACTIVE'],
                ['name' => 'QA — Investimentos', 'nature' => 'INCOME', 'status' => 'ACTIVE'],
                ['name' => 'QA — Outros rendimentos', 'nature' => 'INCOME', 'status' => 'ACTIVE'],
                ['name' => 'QA — Categoria arquivada', 'nature' => 'EXPENSE', 'status' => 'ARCHIVED'],
            ];

            $categoryModels = [];
            foreach ($categories as $attributes) {
                $categoryModels[$attributes['name']] = Category::updateOrCreate(
                    [
                        'user_id' => $user->id,
                        'name' => $attributes['name'],
                        'nature' => $attributes['nature'],
                    ],
                    ['status' => $attributes['status']],
                );
            }

            $bank = $accountModels['QA — Conta Banco'];
            $food = $categoryModels['QA — Alimentação'];
            $transport = $categoryModels['QA — Transportes'];
            $salary = $categoryModels['QA — Salário'];

            $opening = $this->upsertOperation($user->id, 'qa:opening-balance:bank', [
                'category_id' => null,
                'account_id' => $bank->id,
                'operation_type' => 'ACCOUNT_OPENING_BALANCE',
                'state' => 'REALIZED',
                'amount' => '1200.0000',
                'description' => 'QA — Saldo inicial banco',
                'effective_at' => now()->subMonths(2)->startOfMonth()->setTime(9, 0),
                'planned_at' => null,
            ]);
            $this->upsertEntry($user->id, $opening->id, $bank->id, '1200.0000', 'INCREASE', $opening->effective_at);

            $salaryOperation = $this->upsertOperation($user->id, 'qa:realized:salary', [
                'category_id' => $salary->id,
                'account_id' => $bank->id,
                'operation_type' => 'INCOME',
                'state' => 'REALIZED',
                'amount' => '1800.0000',
                'description' => 'QA — Salário recebido',
                'effective_at' => now()->subDays(15)->setTime(10, 0),
                'planned_at' => null,
            ]);
            $this->upsertEntry($user->id, $salaryOperation->id, $bank->id, '1800.0000', 'INCREASE', $salaryOperation->effective_at);

            $fuel = $this->upsertOperation($user->id, 'qa:realized:fuel', [
                'category_id' => $transport->id,
                'account_id' => $bank->id,
                'operation_type' => 'EXPENSE',
                'state' => 'REALIZED',
                'amount' => '45.0000',
                'description' => 'QA — Combustível pago',
                'effective_at' => now()->subDays(3)->setTime(16, 0),
                'planned_at' => null,
            ]);
            $this->upsertEntry($user->id, $fuel->id, $bank->id, '45.0000', 'DECREASE', $fuel->effective_at);

            // Current-month operations reserved for repeatable confirmation QA.
            // Pending operations have no effective account or financial entry.
            $this->upsertOperation($user->id, 'qa:pending:confirm-expense', [
                'category_id' => $food->id,
                'account_id' => null,
                'operation_type' => 'EXPENSE',
                'state' => 'PENDING',
                'amount' => '25.0000',
                'description' => 'QA — Despesa pendente para confirmar',
                'effective_at' => null,
                'planned_at' => now()->startOfDay()->setTime(17, 0),
            ]);

            $this->upsertOperation($user->id, 'qa:pending:confirm-income', [
                'category_id' => $salary->id,
                'account_id' => null,
                'operation_type' => 'INCOME',
                'state' => 'PENDING',
                'amount' => '75.0000',
                'description' => 'QA — Rendimento pendente para confirmar',
                'effective_at' => null,
                'planned_at' => now()->startOfDay()->setTime(17, 30),
            ]);

            $overdueDate = now()->subDay()->setTime(12, 0);
            $this->upsertOperation($user->id, 'qa:pending:supermarket-overdue', [
                'category_id' => $food->id,
                'account_id' => null,
                'operation_type' => 'EXPENSE',
                'state' => 'PENDING',
                'amount' => '100.0000',
                'description' => 'Supermercado',
                'effective_at' => null,
                'planned_at' => $overdueDate,
            ]);

            $this->upsertOperation($user->id, 'qa:pending:rent-future', [
                'category_id' => $categoryModels['QA — Habitação']->id,
                'account_id' => null,
                'operation_type' => 'EXPENSE',
                'state' => 'PENDING',
                'amount' => '850.0000',
                'description' => 'QA — Renda a pagar',
                'effective_at' => null,
                'planned_at' => now()->addDays(5)->setTime(9, 0),
            ]);

            $this->upsertOperation($user->id, 'qa:pending:salary-future', [
                'category_id' => $salary->id,
                'account_id' => null,
                'operation_type' => 'INCOME',
                'state' => 'PENDING',
                'amount' => '2200.0000',
                'description' => 'QA — Salário previsto',
                'effective_at' => null,
                'planned_at' => now()->addDays(10)->setTime(9, 0),
            ]);

            // Additional realized movements across October and November 2026.
            // Fixed dates and idempotency keys keep reports and account balances repeatable.
            $historicalMovements = [
                ['2026-10-07 10:00:00', 'qa:history:oct:freelance-income', 'INCOME', '300.0000', 'QA — Trabalho extra outubro', $categoryModels['QA — Outros rendimentos']->id, 'INCREASE'],
                ['2026-10-12 18:30:00', 'qa:history:oct:restaurant', 'EXPENSE', '65.0000', 'QA — Restaurante outubro', $categoryModels['QA — Lazer']->id, 'DECREASE'],
                ['2026-11-04 13:00:00', 'qa:history:nov:grocery', 'EXPENSE', '110.0000', 'QA — Supermercado novembro', $food->id, 'DECREASE'],
                ['2026-11-21 20:00:00', 'qa:history:nov:cinema', 'EXPENSE', '40.0000', 'QA — Lazer novembro', $categoryModels['QA — Lazer']->id, 'DECREASE'],
            ];

            foreach ($historicalMovements as [$date, $key, $type, $amount, $description, $categoryId, $effect]) {
                $operation = $this->upsertOperation($user->id, $key, [
                    'category_id' => $categoryId,
                    'account_id' => $bank->id,
                    'operation_type' => $type,
                    'state' => 'REALIZED',
                    'amount' => $amount,
                    'description' => $description,
                    'effective_at' => CarbonImmutable::parse($date),
                    'planned_at' => null,
                ]);
                $this->upsertEntry($user->id, $operation->id, $bank->id, $amount, $effect, $operation->effective_at);
            }

            // Fixed pending fixtures provide a month-by-month view from October
            // 2026 through January 2027, including overdue, current and future cases.
            $monthlyPending = [
                ['2026-10-20 09:00:00', 'qa:monthly:oct:rent', 'EXPENSE', '820.0000', 'QA — Renda outubro pendente', $categoryModels['QA — Habitação']->id],
                ['2026-10-24 12:00:00', 'qa:monthly:oct:food', 'EXPENSE', '95.0000', 'QA — Compras outubro pendentes', $food->id],
                ['2026-11-10 09:00:00', 'qa:monthly:nov:salary', 'INCOME', '1900.0000', 'QA — Salário novembro previsto', $salary->id],
                ['2026-11-25 16:00:00', 'qa:monthly:nov:utilities', 'EXPENSE', '135.0000', 'QA — Contas novembro pendentes', $categoryModels['QA — Habitação']->id],
                ['2026-12-16 09:00:00', 'qa:monthly:dec:bonus', 'INCOME', '450.0000', 'QA — Rendimento extra dezembro', $categoryModels['QA — Outros rendimentos']->id],
                ['2026-12-19 12:00:00', 'qa:monthly:dec:food', 'EXPENSE', '175.0000', 'QA — Supermercado dezembro', $food->id],
                ['2027-01-11 09:00:00', 'qa:monthly:jan:utilities', 'EXPENSE', '135.0000', 'QA — Contas janeiro', $categoryModels['QA — Habitação']->id],
                ['2027-01-20 09:00:00', 'qa:monthly:jan:side-income', 'INCOME', '450.0000', 'QA — Rendimento extra janeiro', $categoryModels['QA — Outros rendimentos']->id],
                ['2027-01-27 20:00:00', 'qa:monthly:jan:leisure', 'EXPENSE', '70.0000', 'QA — Lazer janeiro', $categoryModels['QA — Lazer']->id],
            ];

            foreach ($monthlyPending as [$date, $key, $type, $amount, $description, $categoryId]) {
                $this->upsertOperation($user->id, $key, [
                    'category_id' => $categoryId,
                    'account_id' => null,
                    'operation_type' => $type,
                    'state' => 'PENDING',
                    'amount' => $amount,
                    'description' => $description,
                    'effective_at' => null,
                    'planned_at' => CarbonImmutable::parse($date),
                ]);
            }

            // Pagination stress fixtures: 30 operations per month (Oct 2026-Jan 2027).
            // Past months use paired low-value realized income/expense operations (net zero);
            // December and January use small pending operations for route and state filters.
            $volumeMonths = [
                ['2026-10', 'REALIZED'],
                ['2026-11', 'REALIZED'],
                ['2026-12', 'REALIZED'],
                ['2026-12', 'PENDING'],
                ['2027-01', 'PENDING'],
            ];

            foreach ($volumeMonths as [$month, $state]) {
                if ($state === 'REALIZED') {
                    for ($index = 1; $index <= 15; $index++) {
                        $amount = number_format(1 + ($index % 9), 4, '.', '');
                        $day = $month === '2026-12' ? '01' : str_pad((string) (1 + $index), 2, '0', STR_PAD_LEFT);
                        $date = CarbonImmutable::parse($month.'-'.$day);
                        foreach ([
                            ['INCOME', 'INCREASE', $salary->id, 'rendimento'],
                            ['EXPENSE', 'DECREASE', $food->id, 'despesa'],
                        ] as [$type, $effect, $categoryId, $label]) {
                            $key = 'qa:pagination:'.$month.':'.$index.':'.$type;
                            $operation = $this->upsertOperation($user->id, $key, [
                                'category_id' => $categoryId,
                                'account_id' => $bank->id,
                                'operation_type' => $type,
                                'state' => 'REALIZED',
                                'amount' => $amount,
                                'description' => 'QA — Movimento pequeno '.$label.' '.str_replace('-', '/', $month).' #'.$index,
                                'effective_at' => $month === '2026-12'
                                    ? $date->setTime(0, $index * 2 + ($type === 'EXPENSE' ? 1 : 0))
                                    : $date->setTime($type === 'INCOME' ? 9 : 18, $index),
                                'planned_at' => null,
                            ]);
                            $this->upsertEntry($user->id, $operation->id, $bank->id, $amount, $effect, $operation->effective_at);
                        }
                    }
                    continue;
                }

                for ($index = 1; $index <= 30; $index++) {
                    $type = $index % 2 === 0 ? 'EXPENSE' : 'INCOME';
                    $categoryId = $type === 'EXPENSE' ? $food->id : $salary->id;
                    $amount = number_format(1 + ($index % 9), 4, '.', '');
                    $date = CarbonImmutable::parse($month.'-'.str_pad((string) min($index, 28), 2, '0', STR_PAD_LEFT));
                    $this->upsertOperation($user->id, 'qa:pagination:'.$month.':'.$index, [
                        'category_id' => $categoryId,
                        'account_id' => null,
                        'operation_type' => $type,
                        'state' => 'PENDING',
                        'amount' => $amount,
                        'description' => 'QA — Movimento pendente pequeno '.str_replace('-', '/', $month).' #'.$index,
                        'effective_at' => null,
                        'planned_at' => $date->setTime(8 + ($index % 10), $index % 60),
                    ]);
                }
            }

            // Fixed, deterministic next-quarter entries for the 3-month route view.
            // Idempotency keys prevent duplicates when this seeder is rerun.
            $nextQuarter = [
                ['2027-01-05 09:00:00', 'qa:next-quarter:jan:salary', 'INCOME', '2200.0000', 'QA — Salário janeiro', $salary->id],
                ['2027-01-08 09:00:00', 'qa:next-quarter:jan:rent', 'EXPENSE', '850.0000', 'QA — Renda janeiro', $categoryModels['QA — Habitação']->id],
                ['2027-01-18 12:00:00', 'qa:next-quarter:jan:food', 'EXPENSE', '120.0000', 'QA — Supermercado janeiro', $food->id],
                ['2027-02-05 09:00:00', 'qa:next-quarter:feb:salary', 'INCOME', '2200.0000', 'QA — Salário fevereiro', $salary->id],
                ['2027-02-08 09:00:00', 'qa:next-quarter:feb:rent', 'EXPENSE', '850.0000', 'QA — Renda fevereiro', $categoryModels['QA — Habitação']->id],
                ['2027-02-18 12:00:00', 'qa:next-quarter:feb:food', 'EXPENSE', '145.0000', 'QA — Supermercado fevereiro', $food->id],
                ['2027-03-05 09:00:00', 'qa:next-quarter:mar:salary', 'INCOME', '2200.0000', 'QA — Salário março', $salary->id],
                ['2027-03-08 09:00:00', 'qa:next-quarter:mar:rent', 'EXPENSE', '850.0000', 'QA — Renda março', $categoryModels['QA — Habitação']->id],
                ['2027-03-18 12:00:00', 'qa:next-quarter:mar:food', 'EXPENSE', '160.0000', 'QA — Supermercado março', $food->id],
            ];

            foreach ($nextQuarter as [$date, $key, $type, $amount, $description, $categoryId]) {
                $this->upsertOperation($user->id, $key, [
                    'category_id' => $categoryId,
                    'account_id' => null,
                    'operation_type' => $type,
                    'state' => 'PENDING',
                    'amount' => $amount,
                    'description' => $description,
                    'effective_at' => null,
                    'planned_at' => CarbonImmutable::parse($date),
                ]);
            }
        });
    }

    /** @param array<string, mixed> $attributes */
    private function upsertOperation(int $userId, string $key, array $attributes): Operation
    {
        $operation = Operation::query()->where('user_id', $userId)->where('idempotency_key', $key)->first();

        if ($operation === null) {
            $operation = new Operation(['user_id' => $userId]);
        }

        // Re-running the QA seeder resets only its keyed pending fixtures.
        // Remove effects created when a confirmation case was manually completed.
        if (($attributes['state'] ?? null) === 'PENDING') {
            $operation->entries()->delete();
        }

        $operation->fill(array_merge($attributes, ['user_id' => $userId, 'idempotency_key' => $key]));
        $operation->save();

        return $operation;
    }

    private function upsertEntry(int $userId, int $operationId, int $accountId, string $amount, string $effect, mixed $date): void
    {
        FinancialEntry::query()->updateOrCreate(
            ['user_id' => $userId, 'operation_id' => $operationId, 'effect' => $effect],
            [
                'account_id' => $accountId,
                'amount' => $amount,
                'state' => 'REALIZED',
                'effective_at' => $date,
            ],
        );
    }
}
