<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('card_opening_balance_reconstructions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('opening_balance_id')->constrained('card_opening_balances')->cascadeOnDelete();
            $table->foreignId('invoice_id')->constrained('card_invoices')->cascadeOnDelete();
            $table->string('description', 180);
            $table->decimal('purchase_amount', 19, 4);
            $table->unsignedInteger('installments_count');
            $table->unsignedInteger('current_installment_number');
            $table->decimal('current_amount', 19, 4);
            $table->date('first_installment_month');
            $table->json('installment_schedule');
            $table->timestamps();
            $table->index(['opening_balance_id', 'invoice_id'], 'cobr_opening_invoice_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('card_opening_balance_reconstructions');
    }
};
