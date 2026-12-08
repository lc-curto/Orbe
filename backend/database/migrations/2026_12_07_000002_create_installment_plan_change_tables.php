<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('installment_plan_changes', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->restrictOnDelete();
            $table->foreignId('installment_plan_id')->constrained('installment_plans')->restrictOnDelete();
            $table->decimal('old_total_amount', 19, 4);
            $table->decimal('new_total_amount', 19, 4);
            $table->decimal('remaining_amount', 19, 4);
            $table->date('next_due_at');
            $table->string('idempotency_key', 191);
            $table->char('idempotency_payload_hash', 64);
            $table->timestamps();
            $table->unique(['user_id', 'idempotency_key'], 'installment_plan_changes_user_idempotency_unique');
            $table->index(['installment_plan_id', 'created_at'], 'installment_plan_changes_plan_created_idx');
        });

        Schema::create('installment_plan_change_items', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('installment_plan_change_id')->constrained('installment_plan_changes')->restrictOnDelete();
            $table->foreignId('installment_id')->constrained('installments')->restrictOnDelete();
            $table->decimal('old_amount', 19, 4);
            $table->decimal('new_amount', 19, 4);
            $table->date('old_due_at');
            $table->date('new_due_at');
            $table->timestamps();
            $table->unique(['installment_plan_change_id', 'installment_id'], 'installment_plan_change_items_change_installment_unique');
            $table->index(['installment_id', 'created_at'], 'installment_plan_change_items_installment_created_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('installment_plan_change_items');
        Schema::dropIfExists('installment_plan_changes');
    }
};
