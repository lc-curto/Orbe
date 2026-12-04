<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('orbe:qa-reset {--force : Confirma a eliminação de todas as tabelas da base configurada}', function () {
    if (! app()->environment(['local', 'testing'])) {
        $this->error('Este comando só pode ser executado nos ambientes local ou testing.');

        return self::FAILURE;
    }

    if (! $this->option('force')) {
        $this->error('Operação destrutiva. Repete com --force apenas depois de confirmar a ligação à base local de QA.');

        return self::FAILURE;
    }

    $this->warn('A base de dados configurada será recriada integralmente.');
    $this->call('migrate:fresh', [
        '--seed' => true,
        '--seeder' => Database\Seeders\DatabaseSeeder::class,
        '--force' => true,
    ]);

    $this->info('Base de QA recriada com o cenário mensal Orbe.');

    return self::SUCCESS;
})->purpose('Recria a base local de QA e carrega o cenário financeiro mensal');
