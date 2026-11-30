<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('purchase_allocations', function (Blueprint $table): void {
            $table->index(['invoice_id', 'id'], 'purchase_allocations_invoice_id_id_index');
        });
    }

    public function down(): void
    {
        Schema::table('purchase_allocations', function (Blueprint $table): void {
            $table->dropIndex('purchase_allocations_invoice_id_id_index');
        });
    }
};
