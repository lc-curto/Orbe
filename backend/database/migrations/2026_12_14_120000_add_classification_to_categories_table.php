<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('categories', function (Blueprint $table): void {
            // Nullable only for existing categories: their classification cannot
            // be inferred safely from historic names or transaction patterns.
            $table->string('classification', 8)->nullable()->after('nature');
            $table->boolean('is_system')->default(false)->after('classification');
            $table->string('system_key', 40)->nullable()->after('is_system');
            $table->unique(['user_id', 'system_key']);
        });
    }

        $systemKeys = [
            'Habitação' => 'expense_housing',
            'Alimentação' => 'expense_food',
            'Transportes' => 'expense_transport',
            'Saúde' => 'expense_health',
            'Educação' => 'expense_education',
            'Lazer' => 'expense_leisure',
            'Seguros' => 'expense_insurance',
            'Subscrições' => 'expense_subscriptions',
        ];

        foreach ($systemKeys as $name => $key) {
            DB::table('categories')->where('name', $name)->where('nature', 'EXPENSE')->whereNull('system_key')->update(['system_key' => $key]);
        }
    }

    public function down(): void
    {
        Schema::table('categories', function (Blueprint $table): void {
            $table->dropUnique(['categories_user_id_system_key_unique']);
            $table->dropColumn(['classification', 'is_system', 'system_key']);
        });
    }
};
