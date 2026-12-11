<?php

declare(strict_types=1);

namespace App\\Console\\Commands;

use Illuminate\\Console\\Command;
use Illuminate\\Support\\Facades\\DB;
use Illuminate\\Database\\Seeder;
use RuntimeException;
use Throwable;

final class QaResetCommand extends Command
{
    protected $signature = 'qa:reset
        {--seeder=QaMonthlyScenarioSeeder : QA seeder to run after reset}
        {--dry-run : Show what would be reset without changing data}
        {--force : Confirm destructive reset of every application table}';

    protected $description = 'Reset a local/test database and recreate the single deterministic Orbe QA user';

    /**
     * Only explicitly approved QA seeders may be used by this destructive command.
     *
     * @var list<string>
     */
    private const ALLOWED_SEEDERS = [
        'QaMonthlyScenarioSeeder',
        'QaFinancialDataSeeder',
        'QaCardDataSeeder',
        'QaClosedOctoberInvoiceSeeder',
        'QaEmptyStateSeeder',
        'QaRefundScenarioSeeder',
        'QaFinancialRouteF01Seeder',
    ];

    public function handle(): int
    {
        if (! app()->environment(['local', 'testing'])) {
            $this->error('qa:reset só pode ser executado em APP_ENV=local ou testing.');

            return self::FAILURE;
        }

        if (app()->environment('production')) {
            $this->error('qa:reset está bloqueado em produção.');

            return self::FAILURE;
        }

        $seeder = (string) $this->option('seeder');

        if (! in_array($seeder, self::ALLOWED_SEEDERS, true)) {
            $this->error("Seeder '{$seeder}' não autorizado. Seeders permitidos: ".implode(', ', self::ALLOWED_SEEDERS));

            return self::FAILURE;
        }

        $seederClass = 'Database\\Seeders\\'.$seeder;

        if (! class_exists($seederClass) || ! is_subclass_of($seederClass, Seeder::class)) {
            $this->error("Seeder '{$seederClass}' não existe ou não é um seeder Laravel válido.");

            return self::FAILURE;
        }

        $connection = DB::connection();
        $driver = $connection->getDriverName();

        if (! in_array($driver, ['mysql', 'sqlite'], true)) {
            $this->error("Driver {$driver} não suportado. Use MySQL ou SQLite.");

            return self::FAILURE;
        }

        $tables = $this->applicationTables($driver);

        if ($this->option('dry-run')) {
            $this->info('DRY RUN — nenhuma alteração será feita.');
            $this->line('Ambiente: '.app()->environment());
            $this->line('Base de dados: '.$connection->getDatabaseName());
            $this->line('Seeder: '.$seederClass);
            $this->line('Tabelas a limpar: '.count($tables));
            foreach ($tables as $table) {
                $this->line(' - '.$table);
            }
            $this->line('Depois será executado o seeder escolhido; validação: apenas test@example.com.');

            return self::SUCCESS;
        }

        if (! $this->option('force')) {
            $this->error('Operação destrutiva. Revê o dry-run e executa com --force.');

            return self::FAILURE;
        }

        if (! $this->confirm('Isto apagará todos os dados de todas as tabelas da aplicação nesta base local/teste. Continuar?', false)) {
            $this->warn('Reset cancelado.');

            return self::SUCCESS;
        }

        $this->setForeignKeyChecks($driver, false);

        try {
            DB::transaction(function () use ($connection, $tables, $seederClass): void {
                foreach ($tables as $table) {
                    $connection->table($table)->delete();
                }

                if ($this->call('db:seed', [
                    '--class' => $seederClass,
                    '--force' => true,
                ]) !== self::SUCCESS) {
                    throw new RuntimeException("Falha ao executar o seeder {$seederClass}.");
                }

                $userCount = DB::table('users')->count();
                $qaUser = DB::table('users')->where('email', 'test@example.com')->count();

                if ($userCount !== 1 || $qaUser !== 1) {
                    throw new RuntimeException("Reset terminou com {$userCount} utilizadores; esperado: apenas test@example.com.");
                }
            });
        } catch (Throwable $exception) {
            $this->error('Reset QA falhou e a transação foi revertida: '.$exception->getMessage());

            return self::FAILURE;
        } finally {
            $this->setForeignKeyChecks($driver, true);
        }

        $this->info("Reset QA concluído com {$seederClass}. Existe apenas o utilizador test@example.com.");
        $this->line('Password local do seeder: password');

        return self::SUCCESS;
    }

    /**
     * Return every base table except Laravel's migration ledger.
     *
     * @return list<string>
     */
    private function applicationTables(string $driver): array
    {
        if ($driver === 'mysql') {
            $rows = DB::select("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'");
            $tables = array_map(static fn (object $row): string => (string) array_values((array) $row)[0], $rows);
        } else {
            $rows = DB::select("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'");
            $tables = array_map(static fn (object $row): string => (string) $row->name, $rows);
        }

        return array_values(array_filter($tables, static fn (string $table): bool => $table !== 'migrations'));
    }

    private function setForeignKeyChecks(string $driver, bool $enabled): void
    {
        if ($driver === 'mysql') {
            DB::statement('SET FOREIGN_KEY_CHECKS = '.($enabled ? '1' : '0'));

            return;
        }

        DB::statement('PRAGMA foreign_keys = '.($enabled ? 'ON' : 'OFF'));
    }
}
