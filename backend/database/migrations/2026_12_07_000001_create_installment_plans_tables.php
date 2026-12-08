<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('installment_plans', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->restrictOnDelete();
            $table->foreignId('category_id')->constrained()->restrictOnDelete();
            $table->string('description', 500)->nullable();
            $table->decimal('total_amount', 19, 4);
            $table->unsignedSmallInteger('installments_count');
            $table->date('first_due_at');
            $table->string('frequency', 16)->default('MONTHLY');
            $table->string('state', 16)->default('ACTIVE');
            $table->string('idempotency_key', 191);
            $table->char('idempotency_payload_hash', 64);
            $table->timestamps();
            $table->unique(['user_id', 'idempotency_key'], 'installment_plans_user_idempotency_unique');
            $table->index(['user_id', 'state', 'created_at'], 'installment_plans_user_state_created_idx');
        });

        Schema::create('installments', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('installment_plan_id')->constrained('installment_plans')->restrictOnDelete();
            $table->foreignId('operation_id')->unique()->constrained('operations')->restrictOnDelete();
            $table->unsignedSmallInteger('sequence');
            $table->decimal('amount', 19, 4);
            $table->date('due_at');
            $table->string('state', 16);
            $table->timestamps();
            $table->unique(['installment_plan_id', 'sequence'], 'installments_plan_sequence_unique');
            $table->index(['installment_plan_id', 'state', 'due_at'], 'installments_plan_state_due_idx');
        });

        Schema::table('installment_plans', function (Blueprint $table): void {
            $table->index(['user_id', 'first_due_at'], 'installment_plans_user_due_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('installments');
        Schema::dropIfExists('installment_plans');
    }
};
