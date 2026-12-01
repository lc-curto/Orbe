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
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Creates a closed October 2026 invoice with a €100 outstanding balance
 * for manual invoice-payment QA. Intended for local/development databases.
 *
 * Safe to rerun before payment. It deliberately refuses to reset the fixture
 * once payment allocations exist, preserving financial history.
 */
final class QaClosedOctoberInvoiceSeeder extends Seeder
{
    private const CARD_NAME = 'QA — Cartão Fatura Outubro';
    private const CATEGORY_NAME = 'QA — Fatura cartão';
    private const PURCHASE_KEY = 'qa:invoice-payment:october-2026:purchase';

    public function run(): void
    {
        DB::transaction(function (): void {
            $user = User::firstOrCreate(
                ['email' => 'test@example.com'],
                ['name' => 'Orbe QA', 'password' => 'password'],
            );

            $card = Card::query()->updateOrCreate(
                ['user_id' => $user->id, 'name' => self::CARD_NAME],
                [
                    'credit_limit' => '2000.0000',
                    'closing_day' => 31,
                    'due_day' => 10,
                    'status' => 'ACTIVE',
                ],
            );

            $category = Category::query()->updateOrCreate(
                ['user_id' => $user->id, 'name' => self::CATEGORY_NAME, 'nature' => 'EXPENSE'],
                ['status' => 'ACTIVE'],
            );

            $account = FinancialAccount::query()
                ->where('user_id', $user->id)
                ->where('name', 'QA — Conta Banco')
                ->where('status', 'ACTIVE')
                ->first();

            if ($account === null) {
                throw new RuntimeException(
                    'Conta QA ausente. Executa primeiro: php artisan db:seed --class=QaFinancialDataSeeder',
                );
            }

            $invoice = CardInvoice::query()->firstOrNew([
                'card_id' => $card->id,
                'period_start' => '2026-10-01',
                'period_end' => '2026-10-31',
            ]);

            $invoice->fill([
                'user_id' => $user->id,
                'due_date' => '2026-11-10',
                'cycle_state' => 'CLOSED',
            ]);
            $invoice->save();

            $purchase = Operation::query()
                ->where('user_id', $user->id)
                ->where('idempotency_key', self::PURCHASE_KEY)
                ->first();

            if ($purchase !== null && $invoice->purchaseAllocations()->where('purchase_operation_id', $purchase->id)->exists()) {
                if (DB::table('payment_allocations')
                    ->join('financial_entries', 'financial_entries.id', '=', 'payment_allocations.obligation_entry_id')
                    ->where('financial_entries.invoice_id', $invoice->id)
                    ->exists()) {
                    throw new RuntimeException(
                        'A fatura QA já tem pagamentos. Não é seguro repor o saldo; usa uma base QA limpa para repetir o cenário.',
                    );
                }

                $purchase->update([
                    'category_id' => $category->id,
                    'account_id' => null,
                    'operation_type' => 'PURCHASE',
                    'state' => 'REALIZED',
                    'amount' => '100.0000',
                    'description' => 'QA — Compra cartão fatura outubro',
                    'effective_at' => '2026-10-15 12:00:00',
                    'planned_at' => null,
                ]);

                $entry = FinancialEntry::query()
                    ->where('operation_id', $purchase->id)
                    ->where('invoice_id', $invoice->id)
                    ->firstOrFail();
                $entry->update([
                    'user_id' => $user->id,
                    'account_id' => null,
                    'amount' => '100.0000',
                    'effect' => 'DECREASE',
                    'state' => 'REALIZED',
                    'effective_at' => '2026-10-15 12:00:00',
                ]);

                $invoice->purchaseAllocations()
                    ->where('purchase_operation_id', $purchase->id)
                    ->update(['amount' => '100.0000']);

                return;
            }

            if ($purchase !== null) {
                throw new RuntimeException(
                    'A operação de compra QA existe sem a alocação esperada. Revê os dados locais antes de continuar.',
                );
            }

            $purchase = Operation::query()->create([
                'user_id' => $user->id,
                'category_id' => $category->id,
                'account_id' => null,
                'operation_type' => 'PURCHASE',
                'description' => 'QA — Compra cartão fatura outubro',
                'state' => 'REALIZED',
                'amount' => '100.0000',
                'effective_at' => '2026-10-15 12:00:00',
                'planned_at' => null,
                'idempotency_key' => self::PURCHASE_KEY,
            ]);

            $entry = FinancialEntry::query()->create([
                'user_id' => $user->id,
                'operation_id' => $purchase->id,
                'account_id' => null,
                'invoice_id' => $invoice->id,
                'amount' => '100.0000',
                'effect' => 'DECREASE',
                'state' => 'REALIZED',
                'effective_at' => '2026-10-15 12:00:00',
            ]);

            PurchaseAllocation::query()->create([
                'purchase_operation_id' => $purchase->id,
                'invoice_id' => $invoice->id,
                'amount' => '100.0000',
            ]);
        });
    }
}
