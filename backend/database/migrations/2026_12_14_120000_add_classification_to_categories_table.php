<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('categories', function (Blueprint $table): void {
            // Existing categories remain unclassified until explicitly reviewed.
            $table->string('classification', 8)->nullable()->after('nature');
            $table->boolean('is_system')->default(false)->after('classification');
        });

    }

    public function down(): void
    {
        Schema::table('categories', function (Blueprint $table): void {
            $table->dropColumn(['classification', 'is_system']);
        });
    }
};
