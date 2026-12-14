<?php

declare(strict_types=1);

use Illuminate\\Database\\Migrations\\Migration;
use Illuminate\\Database\\Schema\\Blueprint;
use Illuminate\\Support\\Facades\\DB;
use Illuminate\\Support\\Facades\\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('categories', function (Blueprint $table): void {
            // Nullable only for existing categories: their classification cannot
            // be inferred safely from historic names or transaction patterns.
            $table->string('classification', 8)->nullable()->after('nature');
            $table->boolean('is_system')->default(false)->after('classification');
        });

        DB::statement("ALTER TABLE categories ADD CONSTRAINT chk_categories_classification CHECK (classification IS NULL OR classification IN ('FIXED', 'VARIABLE'))");
    }

    public function down(): void
    {
        DB::statement('ALTER TABLE categories DROP CONSTRAINT IF EXISTS chk_categories_classification');

        Schema::table('categories', function (Blueprint $table): void {
            $table->dropColumn(['classification', 'is_system']);
        });
    }
};
