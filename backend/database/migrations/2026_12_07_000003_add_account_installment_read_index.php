<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('operations', function (Blueprint $table): void {
            $table->index(
                ['user_id', 'state', 'operation_type', 'planned_at'],
                'operations_user_state_type_planned_idx',
            );
        });
    }

    public function down(): void
    {
        Schema::table('operations', function (Blueprint $table): void {
            $table->dropIndex('operations_user_state_type_planned_idx');
        });
    }
};
