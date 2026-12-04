<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Models\Card;
use App\Models\Category;
use App\Models\FinancialAccount;
use App\Models\FinancialEntry;
use App\Models\Operation;
use App\Models\User;
use App\Services\CardInvoicePaymentService;
use App\Services\PurchaseRefundService;
use App\Services\PurchaseService;
use App\Services\TransferService;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

final class QaMonthlyScenarioSeeder extends Seeder
{
    public function run(): void
    {
        DB::transaction(function (): void {
            $user = User::query()->firstOrCreate(
                ['email' => 'test@example.com'],
                ['name' => 'Orbe QA', 'password' => 'password'],
            );

            // The dedicated QA reset command clears this user's financial data first.
            $accounts = [];
            foreach ([
                'Conta à ordem' => ['BANK', '1450.00'],
                'Dinheiro' => ['CASH', '80.00'],
                'Poupança' => ['BANK', '2000.00'],
            ] as $name => [$type, $balance]) {
                $accounts[$name] = FinancialAccount::query()->create([
                    'user_id' => $user->id, 'name' => $name, 'account_type' => $type, 'status' => 'ACTIVE',
                ]);
                $this->entryOperation($user->id, $accounts[$name]->id, null, 'ACCOUNT_OPENING_BALANCE', $balance, 'Saldo inicial — '.$name, CarbonImmutable::now()->startOfMonth()->subDay());
            }
            $closedAccount = FinancialAccount::query()->create([
                'user_id' => $user->id, 'name' => 'Conta antiga (encerrada)', 'account_type' => 'BANK', 'status' => 'CLOSED',
            ]);

            $categoryNames = [
                'Habitação' => 'EXPENSE', 'Eletricidade, água e gás' => 'EXPENSE',
                'Telecomunicações' => 'EXPENSE', 'Supermercado' => 'EXPENSE',
                'Restauração' => 'EXPENSE', 'Transportes' => 'EXPENSE',
                'Saúde e farmácia' => 'EXPENSE', 'Lazer' => 'EXPENSE',
                'Compras e serviços' => 'EXPENSE', 'Salário' => 'INCOME',
                'Trabalho extra' => 'INCOME', 'Outros rendimentos' => 'INCOME',
            ];
            $categories = [];
            foreach ($categoryNames as $name => $nature) {
                $categories[$name] = Category::query()->create([
                    'user_id' => $user->id, 'name' => $name, 'nature' => $nature, 'status' => 'ACTIVE',
                ]);
            }

            $bank = $accounts['Conta à ordem'];
            $cash = $accounts['Dinheiro'];
            $savings = $accounts['Poupança'];
            $today = CarbonImmutable::today();
            $monthStart = $today->startOfMonth();
            $date = fn (int $day, int $hour = 12): CarbonImmutable => $monthStart->setDay(min($day, $monthStart->daysInMonth))->setTime($hour, 0);

            $this->entryOperation($user->id, $bank->id, $categories['Salário']->id, 'INCOME', '1650.00', 'Salário', $date(2, 9));
            $this->entryOperation($user->id, $bank->id, $categories['Trabalho extra']->id, 'INCOME', '180.00', 'Trabalho extra', $date(3, 17));
            $this->entryOperation($user->id, $bank->id, $categories['Habitação']->id, 'EXPENSE', '850.00', 'Renda da casa', $date(4, 9));
            $this->entryOperation($user->id, $bank->id, $categories['Eletricidade, água e gás']->id, 'EXPENSE', '105.00', 'Eletricidade, água e gás', $date(5));
            $this->entryOperation($user->id, $bank->id, $categories['Telecomunicações']->id, 'EXPENSE', '45.00', 'Internet e telemóveis', $date(6));
            $this->entryOperation($user->id, $bank->id, $categories['Supermercado']->id, 'EXPENSE', '72.40', 'Supermercado — compras semanais', $date(7));
            $this->entryOperation($user->id, $cash->id, $categories['Transportes']->id, 'EXPENSE', '12.00', 'Passe / transportes', $date(8));
            $this->entryOperation($user->id, $bank->id, $categories['Saúde e farmácia']->id, 'EXPENSE', '18.60', 'Farmácia', $date(9));
            $this->entryOperation($user->id, $bank->id, $categories['Restauração']->id, 'EXPENSE', '34.50', 'Almoço fora', $date(10));
            $this->entryOperation($user->id, $cash->id, $categories['Lazer']->id, 'EXPENSE', '22.00', 'Cinema', $date(11));
            $this->entryOperation($user->id, $bank->id, $categories['Compras e serviços']->id, 'EXPENSE', '42.00', 'Pequenas compras', $date(12));

            // Pending, overdue and future movements are intentionally not posted to account balances.
            $this->pendingOperation($user->id, $categories['Supermercado']->id, 'EXPENSE', '63.20', 'Supermercado — por pagar', $today->subDays(2));
            $this->pendingOperation($user->id, $categories['Eletricidade, água e gás']->id, 'EXPENSE', '48.00', 'Acerto de eletricidade vencido', $today->subDays(4));
            $this->pendingOperation($user->id, $categories['Saúde e farmácia']->id, 'EXPENSE', '15.00', 'Consulta — pagamento previsto', $today->addDays(4));
            $this->pendingOperation($user->id, $categories['Outros rendimentos']->id, 'INCOME', '35.00', 'Reembolso a receber', $today->addDays(6));
            $this->pendingOperation($user->id, $categories['Salário']->id, 'INCOME', '1650.00', 'Salário previsto', $today->addMonthNoOverflow()->startOfMonth()->addDays(1));

            app(TransferService::class)->create(
                $user->id, '250.00',
                [
                    'out' => ['account_id' => $bank->id, 'state' => 'REALIZED', 'effective_at' => $date(13)->toDateString()],
                    'in' => ['account_id' => $savings->id, 'state' => 'REALIZED', 'effective_at' => $date(13)->toDateString()],
                ],
                'Reforço da poupança', 'qa:monthly:transfer:savings',
            );

            $card = Card::query()->create([
                'user_id' => $user->id, 'name' => 'Cartão principal',
                'credit_limit' => '2000.00', 'closing_day' => 30, 'due_day' => 10, 'status' => 'ACTIVE',
            ]);
            $purchaseService = app(PurchaseService::class);
            $purchase = $purchaseService->createForCard(
                $user->id, $card->id, '240.00', $today->toDateString(), 3,
                $categories['Compras e serviços']->id, 'qa:monthly:purchase:installments:3',
                'Eletrodoméstico — 3 prestações',
            );
            $purchaseService->createForCard(
                $user->id, $card->id, '360.00', $today->toDateString(), 6,
                $categories['Compras e serviços']->id, 'qa:monthly:purchase:installments:6',
                'Computador — 6 prestações',
            );
            $purchaseService->createForCard(
                $user->id, $card->id, '54.90', $today->toDateString(), 1,
                $categories['Supermercado']->id, 'qa:monthly:purchase:grocery',
                'Supermercado — cartão',
            );
            $purchaseService->createForCard(
                $user->id, $card->id, '79.90', $today->subMonthNoOverflow()->toDateString(), 1,
                $categories['Compras e serviços']->id, 'qa:monthly:purchase:previous-cycle',
                'Compra do ciclo anterior',
            );

            // Refunds are created through the domain service, not by inserting fake entries.
            app(PurchaseRefundService::class)->refund(
                $user->id, $purchase, '40.00', 'ACCOUNT', $bank->id,
                $today->toDateString(), 'qa:monthly:refund:partial',
            );

            // Settle the previous-cycle invoice using the real payment allocator.
            $previousAllocation = $purchase->entries()->whereHas('invoice', fn ($query) => $query->where('period_end', '<', $today->toDateString()))->first();
            if ($previousAllocation?->invoice_id) {
                $invoiceAmount = (string) $previousAllocation->amount;
                app(CardInvoicePaymentService::class)->pay(
                    $user->id, $previousAllocation->invoice_id, $bank->id,
                    $invoiceAmount, $today->toDateString(), 'qa:monthly:invoice-payment:previous',
                );
            }
        });
    }

    private function entryOperation(int $userId, int $accountId, ?int $categoryId, string $type, string $amount, string $description, CarbonImmutable $at): Operation
    {
        $operation = Operation::query()->create([
            'user_id' => $userId, 'category_id' => $categoryId, 'account_id' => $accountId,
            'operation_type' => $type, 'state' => 'REALIZED', 'amount' => $amount,
            'description' => $description, 'effective_at' => $at, 'transaction_at' => $at,
        ]);
        FinancialEntry::query()->create([
            'user_id' => $userId, 'operation_id' => $operation->id, 'account_id' => $accountId,
            'amount' => $amount, 'effect' => $type === 'INCOME' || $type === 'ACCOUNT_OPENING_BALANCE' ? 'INCREASE' : 'DECREASE',
            'state' => 'REALIZED', 'effective_at' => $at,
        ]);

        return $operation;
    }

    private function pendingOperation(int $userId, int $categoryId, string $type, string $amount, string $description, CarbonImmutable $at): Operation
    {
        return Operation::query()->create([
            'user_id' => $userId, 'category_id' => $categoryId, 'operation_type' => $type,
            'state' => 'PENDING', 'amount' => $amount, 'description' => $description,
            'planned_at' => $at, 'effective_at' => null,
        ]);
    }
}
