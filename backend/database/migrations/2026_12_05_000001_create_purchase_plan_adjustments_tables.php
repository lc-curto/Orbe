<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('purchase_plan_adjustments', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->restrictOnDelete();
            $table->foreignId('purchase_operation_id')->constrained('operations')->restrictOnDelete();
            $table->foreignId('refund_operation_id')->unique()->constrained('operations')->restrictOnDelete();
            $table->string('action', 16);
            $table->decimal('refund_amount', 19, 4);
            $table->timestamps();

            $table->index(['user_id', 'purchase_operation_id'], 'purchase_plan_adjustments_purchase_idx');
        });

        Schema::create('purchase_plan_adjustment_items', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('adjustment_id')->constrained('purchase_plan_adjustments')->restrictOnDelete();
            $table->foreignId('purchase_allocation_id')->constrained('purchase_allocations')->restrictOnDelete();
            $table->decimal('original_amount', 19, 4);
            $table->decimal('adjusted_amount', 19, 4);
            $table->decimal('difference_amount', 19, 4);
            $table->boolean('cancelled')->default(false);
            $table->timestamps();

            $table->unique(['adjustment_id', 'purchase_allocation_id'], 'purchase_plan_adjustment_item_unique');
        });

        Schema::table('financial_entries', function (Blueprint $table): void {
            $table->foreignId('purchase_plan_adjustment_item_id')
                ->nullable()
                ->after('purchase_allocation_id')
                ->constrained('purchase_plan_adjustment_items')
                ->restrictOnDelete();
            $table->index(['purchase_plan_adjustment_item_id'], 'financial_entries_plan_adjustment_idx');
        });
    }

    public function down(): void
    {
        Schema::table('financial_entries', function (Blueprint $table): void {
            $table->dropForeign(['purchase_plan_adjustment_item_id']);
            $table->dropIndex('financial_entries_plan_adjustment_idx');
            $table->dropColumn('purchase_plan_adjustment_item_id');
        });

        Schema::dropIfExists('purchase_plan_adjustment_items');
        Schema::dropIfExists('purchase_plan_adjustments');
    }
};
