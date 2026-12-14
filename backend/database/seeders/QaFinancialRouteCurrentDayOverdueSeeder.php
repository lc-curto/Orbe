<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Models\Category;
use App\Models\FinancialAccount;
use App\Models\FinancialEntry;
use App\Models\Operation;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

final class QaFinancialRouteCurrentDayOverdueSeeder extends Seeder
{
    public function run(): void
    {
        DB::transaction(function (): void {
            $user = User::query()->create([
                'name' => 'Orbe QA',
                'email' => 'test@example.com',
                'password' => 'password',
            ]);

            $account = FinancialAccount::query()->create([
                'user_id' => $user->id,
                'name' => 'Conta QA',
                'account_type' => 'BANK',
                'status' => 'ACTIVE',
            ]);

            $openingDate = CarbonImmutable::parse('2026-12-11 12:00:00');

            $opening = Operation::query()->create([
                'user_id' => $user->id,
                'category_id' => null,
                'account_id' => $account->id,
                'operation_type' => 'ACCOUNT_OPENING_BALANCE',
                'state' => 'REALIZED',
                'amount' => '2000.00',
                'description' => 'Saldo inicial QA',
                'effective_at' => $openingDate,
                'transaction_at' => $openingDate,
            ]);

            FinancialEntry::query()->create([
                'user_id' => $user->id,
                'operation_id' => $opening->id,
                'account_id' => $account->id,
                'amount' => '2000.00',
                'effect' => 'INCREASE',
                'state' => 'REALIZED',
                'effective_at' => $openingDate,
            ]);

            $category = Category::query()->create([
                'user_id' => $user->id,
                'name' => 'Despesas QA',
                'nature' => 'EXPENSE',
                'status' => 'ACTIVE',
            ]);

            $this->pendingExpense(
                $user->id,
                $category->id,
                '150.00',
                'Despesa vencida QA',
                CarbonImmutable::parse('2026-12-12 12:00:00')
            );

            $this->pendingExpense(
                $user->id,
                $category->id,
                '800.00',
                'Despesa com vencimento QA',
                CarbonImmutable::parse('2026-12-13 12:00:00')
            );
        });
    }

    private function pendingExpense(
        int $userId,
        int $categoryId,
        string $amount,
        string $description,
        CarbonImmutable $date
    ): void {
        Operation::query()->create([
            'user_id' => $userId,
            'category_id' => $categoryId,
            'operation_type' => 'EXPENSE',
            'state' => 'PENDING',
            'amount' => $amount,
            'description' => $description,
            'planned_at' => $date,
            'effective_at' => null,
        ]);
    }
}
