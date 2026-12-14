<?php

declare(strict_types=1);

use Illuminate\\Database\\Migrations\\Migration;
use Illuminate\\Support\\Facades\\DB;

return new class extends Migration {
    public function up(): void
    {
        DB::statement('ALTER TABLE categories DROP CHECK chk_categories_status');
        DB::statement("ALTER TABLE categories ADD CONSTRAINT chk_categories_status CHECK (status IN ('ACTIVE', 'ARCHIVED', 'DELETED'))");
    }

    public function down(): void
    {
        // Deleted default categories are tombstones; remove them before restoring
        // the original status constraint because they have no financial references.
        DB::table('categories')->where('status', 'DELETED')->delete();
        DB::statement('ALTER TABLE categories DROP CHECK chk_categories_status');
        DB::statement("ALTER TABLE categories ADD CONSTRAINT chk_categories_status CHECK (status IN ('ACTIVE', 'ARCHIVED'))");
    }
};
