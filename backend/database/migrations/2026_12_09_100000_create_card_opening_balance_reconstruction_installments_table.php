<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('card_opening_balance_reconstruction_installments', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('reconstruction_id')->constrained('card_opening_balance_reconstructions', 'id', 'cobri_reconstruction_fk')->cascadeOnDelete();
            $table->foreignId('invoice_id')->constrained('card_invoices', 'id', 'cobri_invoice_fk')->cascadeOnDelete();
            $table->unsignedInteger('installment_number');
            $table->decimal('amount', 19, 4);
            $table->timestamps();
            $table->unique(['reconstruction_id', 'installment_number'], 'cobri_reconstruction_number_uq');
            $table->index(['invoice_id', 'reconstruction_id'], 'cobri_invoice_reconstruction_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('card_opening_balance_reconstruction_installments');
    }
};
