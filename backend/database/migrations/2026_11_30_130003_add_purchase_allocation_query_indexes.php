<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('card_invoices', function (Blueprint $table): void {
            $table->index(['card_id', 'due_date', 'id'], 'card_invoices_card_due_date_id_index');
        });
    }

    public function down(): void
    {
        Schema::table('card_invoices', function (Blueprint $table): void {
            $table->dropForeign(['card_id']);
            $table->dropIndex('card_invoices_card_due_date_id_index');
            $table->foreign('card_id')->references('id')->on('cards')->restrictOnDelete();
        });
    }
};
