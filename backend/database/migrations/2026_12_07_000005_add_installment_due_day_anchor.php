<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        if (! Schema::hasColumn('installment_plans', 'due_day')) {
            Schema::table('installment_plans', function (Blueprint $table): void {
                $table->unsignedTinyInteger('due_day')->nullable();
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('installment_plans', 'due_day')) {
            Schema::table('installment_plans', function (Blueprint $table): void {
                $table->dropColumn('due_day');
            });
        }
    }
};
