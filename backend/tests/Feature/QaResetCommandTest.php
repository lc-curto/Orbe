<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

final class QaResetCommandTest extends TestCase
{
    use RefreshDatabase;

    #[Test]
    public function dry_run_does_not_delete_existing_users(): void
    {
        $user = User::factory()->create(['email' => 'qa-reset-safety@example.com']);

        $exitCode = Artisan::call('qa:reset', ['--dry-run' => true]);

        self::assertSame(0, $exitCode);
        self::assertDatabaseHas('users', ['id' => $user->id, 'email' => 'qa-reset-safety@example.com']);
    }

    #[Test]
    public function destructive_reset_without_force_does_not_delete_users(): void
    {
        $user = User::factory()->create(['email' => 'qa-reset-safety@example.com']);

        $exitCode = Artisan::call('qa:reset');

        self::assertSame(1, $exitCode);
        self::assertDatabaseHas('users', ['id' => $user->id, 'email' => 'qa-reset-safety@example.com']);
    }

    #[Test]
    public function force_still_requires_explicit_confirmation(): void
    {
        $user = User::factory()->create(['email' => 'qa-reset-safety@example.com']);

        $exitCode = Artisan::call('qa:reset', ['--force' => true]);

        self::assertSame(0, $exitCode);
        self::assertDatabaseHas('users', ['id' => $user->id, 'email' => 'qa-reset-safety@example.com']);
    }
}
