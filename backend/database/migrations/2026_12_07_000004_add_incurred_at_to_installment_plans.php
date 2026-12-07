<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        if (! Schema::hasColumn('installment_plans', 'incurred_at')) {
            Schema::table('installment_plans', function (Blueprint $table): void {
                $table->date('incurred_at')->nullable();
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('installment_plans', 'incurred_at')) {
            Schema::table('installment_plans', function (Blueprint $table): void {
                $table->dropColumn('incurred_at');
            });
        }
    }
};
