<?php

declare(strict_types=1);

use Illuminate\\Database\\Migrations\\Migration;
use Illuminate\\Database\\Schema\\Blueprint;
use Illuminate\\Support\\Facades\\DB;
use Illuminate\\Support\\Facades\\Schema;

return new class extends Migration {
    public function up(): void
    {
        if (! Schema::hasColumn('categories', 'system_key')) {
            Schema::table('categories', function (Blueprint $table): void {
                $table->string('system_key', 40)->nullable()->after('is_system');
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
            DB::table('categories')
                ->where('name', $name)
                ->where('nature', 'EXPENSE')
                ->whereNull('system_key')
                ->update(['system_key' => $key]);
        }

        if (! $this->hasSystemKeyUniqueIndex()) {
            Schema::table('categories', function (Blueprint $table): void {
                $table->unique(['user_id', 'system_key']);
            });
        }
    }

    private function hasSystemKeyUniqueIndex(): bool
    {
        $indexes = DB::select("SHOW INDEX FROM categories WHERE Key_name = 'categories_user_id_system_key_unique'");

        return $indexes !== [];
    }

    public function down(): void
    {
        if ($this->hasSystemKeyUniqueIndex()) {
            Schema::table('categories', function (Blueprint $table): void {
                $table->dropUnique(['categories_user_id_system_key_unique']);
            });
        }

        if (Schema::hasColumn('categories', 'system_key')) {
            Schema::table('categories', function (Blueprint $table): void {
                $table->dropColumn('system_key');
            });
        }
    }
};
