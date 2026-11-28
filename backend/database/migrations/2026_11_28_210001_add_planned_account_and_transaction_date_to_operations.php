<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('operations', function (Blueprint $table): void {
            $table->foreignId('planned_account_id')
                ->nullable()
                ->after('account_id')
                ->constrained('financial_accounts')
                ->restrictOnDelete();
            $table->timestamp('transaction_at')->nullable()->after('planned_at');
        });
    }

    public function down(): void
    {
        Schema::table('operations', function (Blueprint $table): void {
            $table->dropForeign(['planned_account_id']);
            $table->dropColumn(['planned_account_id', 'transaction_at']);
        });
    }
};
