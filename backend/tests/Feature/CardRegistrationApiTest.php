<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Card;
use App\Models\CardInvoice;
use App\Models\CardOpeningBalance;
use App\Models\CardOpeningBalanceReconstruction;
use App\Models\Operation;
use App\Models\FinancialAccount;
use App\Models\User;
use App\Services\CardInvoiceSummaryService;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

final class CardRegistrationApiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-08 12:00:00');
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    #[Test]
    public function user_can_register_a_card_with_opening_balance_distributed_across_monthly_invoices(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $response = $this->postJson('/api/cards', [
            'name' => 'Cartão principal',
            'credit_limit' => '3000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '500.00',
            'distributions' => [
                ['invoice_month' => '2026-10', 'amount' => '300.00'],
                ['invoice_month' => '2026-11', 'amount' => '200.00'],
            ],
        ])->assertCreated();

        $cardId = (int) $response->json('data.id');
        self::assertSame('Cartão principal', Card::query()->findOrFail($cardId)->name);
        // October, November and the current December cycle are created.
        $this->assertDatabaseCount('card_invoices', 3);
        $this->assertDatabaseHas('card_opening_balances', [
            'card_id' => $cardId,
            'declared_amount' => '500.0000',
        ]);
        self::assertSame(2, CardOpeningBalance::query()->where('card_id', $cardId)->firstOrFail()->distributions()->count());
        $this->assertDatabaseCount('financial_entries', 2);
        $this->assertDatabaseCount('card_opening_balance_reconstructions', 0);
        $summaries = app(CardInvoiceSummaryService::class)->forInvoices(
            $response->json('data.invoices.*.id'),
        );
        self::assertEqualsCanonicalizing(['0.0000', '300.0000', '200.0000'], array_column($summaries, 'obligation_amount'));
        $this->getJson('/api/cards')->assertOk()->assertJsonFragment(['obligation_amount' => '300.0000'])->assertJsonFragment(['obligation_amount' => '200.0000']);
    }

    #[Test]
    public function reconstructed_installments_are_included_in_monthly_movements_without_creating_operations(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $created = $this->postJson('/api/cards', [
            'name' => 'Cartão QA',
            'credit_limit' => '2000.00',
            'closing_day' => 25,
            'due_day' => 5,
            'opening_balance' => '300.00',
            'distributions' => [
                ['invoice_month' => '2026-12', 'amount' => '150.00'],
                ['invoice_month' => '2027-01', 'amount' => '150.00'],
            ],
            'reconstructions' => [[
                'invoice_month' => '2026-12',
                'items' => [[
                    'description' => 'Compra QA parcelada',
                    'purchase_amount' => '300.00',
                    'installments_count' => 2,
                    'current_installment_number' => 1,
                    'current_amount' => '150.00',
                    'schedule' => [
                        ['number' => 1, 'amount' => '150.00'],
                        ['number' => 2, 'amount' => '150.00'],
                    ],
                ]],
            ]],
        ])->assertCreated();

        $cardId = (int) $created->json('data.id');
        $operationsBefore = Operation::query()->where('user_id', $user->id)->count();

        $december = $this->getJson('/api/operations/page?month=2026-12')
            ->assertOk()
            ->assertJsonPath('data.reconstructed_items.0.description', 'Compra QA parcelada')
            ->assertJsonPath('data.reconstructed_items.0.amount', '150.0000')
            ->assertJsonPath('data.reconstructed_items.0.installment_number', 1)
            ->assertJsonPath('data.reconstructed_items.0.invoice_period', '2026-12');
        self::assertSame([], $december->json('data.items'));

        $this->getJson('/api/operations/page?month=2027-01')
            ->assertOk()
            ->assertJsonPath('data.reconstructed_items.0.description', 'Compra QA parcelada')
            ->assertJsonPath('data.reconstructed_items.0.amount', '150.0000')
            ->assertJsonPath('data.reconstructed_items.0.installment_number', 2)
            ->assertJsonPath('data.reconstructed_items.0.invoice_period', '2027-01');

        self::assertSame($operationsBefore, Operation::query()->where('user_id', $user->id)->count());
        $this->assertDatabaseCount('financial_entries', 2);
        self::assertSame(1, Card::query()->whereKey($cardId)->count());
    }

    #[Test]
    public function reconstruction_is_optional_and_persists_multiple_invoice_details_without_duplicate_obligations(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $response = $this->postJson('/api/cards', [
            'name' => 'Cartão reconstruído',
            'credit_limit' => '3000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '150.00',
            'distributions' => [
                ['invoice_month' => '2026-12', 'amount' => '50.00'],
                ['invoice_month' => '2027-01', 'amount' => '50.00'],
                ['invoice_month' => '2027-02', 'amount' => '50.00'],
            ],
            'reconstructions' => [
                [
                    'invoice_month' => '2026-12',
                    'items' => [[
                        'description' => 'Ténis',
                        'purchase_amount' => '200.00',
                        'installments_count' => 4,
                        'current_installment_number' => 2,
                        'current_amount' => '50.00',
                        'schedule' => [
                            ['number' => 1, 'amount' => '50.00'],
                            ['number' => 2, 'amount' => '50.00'],
                            ['number' => 3, 'amount' => '50.00'],
                            ['number' => 4, 'amount' => '50.00'],
                        ],
                    ]],
                ],
            ],
        ])->assertCreated();

        $cardId = (int) $response->json('data.id');
        $this->assertDatabaseHas('card_opening_balance_reconstructions', [
            'description' => 'Ténis',
            'purchase_amount' => '200.0000',
            'current_installment_number' => 2,
            'current_amount' => '50.0000',
        ]);

        // The reconstruction is metadata over the existing opening-balance obligation.
        // It must not create another financial entry or duplicate the invoice amount.
        $this->assertDatabaseCount('financial_entries', 3);
        // Only the current installment and future installments are associated.
        // Historical installments do not create associations or historical invoices.
        $this->assertDatabaseCount('card_opening_balance_reconstruction_installments', 3);
        $this->assertDatabaseCount('card_invoices', 3);
        $this->assertDatabaseMissing('card_opening_balance_reconstruction_installments', [
            'installment_number' => 1,
        ]);
        $this->assertDatabaseMissing('card_invoices', [
            'card_id' => $cardId,
            'period_end' => '2026-11-20',
        ]);
        $decemberInvoice = CardInvoice::query()->where('card_id', $cardId)->whereDate('period_end', '2026-12-20')->firstOrFail();
        $januaryInvoice = CardInvoice::query()->where('card_id', $cardId)->whereDate('period_end', '2027-01-20')->firstOrFail();
        $februaryInvoice = CardInvoice::query()->where('card_id', $cardId)->whereDate('period_end', '2027-02-20')->firstOrFail();
        $invoiceId = (int) $decemberInvoice->id;
        $this->getJson('/api/invoices')
            ->assertOk()
            ->assertJsonFragment(['description' => 'Ténis', 'current_installment_number' => 2, 'current_amount' => '50.0000'])
            ->assertJsonFragment(['description' => 'Ténis', 'current_installment_number' => 3, 'current_amount' => '50.0000'])
            ->assertJsonFragment(['description' => 'Ténis', 'current_installment_number' => 4, 'current_amount' => '50.0000']);

        $this->assertDatabaseHas('card_opening_balance_reconstruction_installments', ['invoice_id' => $januaryInvoice->id, 'installment_number' => 3, 'amount' => '50.0000']);
        $this->assertDatabaseHas('card_opening_balance_reconstruction_installments', ['invoice_id' => $februaryInvoice->id, 'installment_number' => 4, 'amount' => '50.0000']);

        $this->assertDatabaseHas('opening_balance_distributions', [
            'invoice_id' => $invoiceId,
            'amount' => '50.0000',
        ]);
    }

    #[Test]
    public function reconstruction_cannot_exceed_the_distributed_amount_of_its_invoice(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $this->postJson('/api/cards', [
            'name' => 'Cartão acima do limite',
            'credit_limit' => '3000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '100.00',
            'distributions' => [
                ['invoice_month' => '2026-12', 'amount' => '100.00'],
            ],
            'reconstructions' => [
                [
                    'invoice_month' => '2026-12',
                    'items' => [[
                        'description' => 'Compra acima do saldo',
                        'purchase_amount' => '200.00',
                        'installments_count' => 1,
                        'current_installment_number' => 1,
                        'current_amount' => '120.00',
                        'schedule' => [['number' => 1, 'amount' => '200.00']],
                    ]],
                ],
            ],
        ])->assertUnprocessable()->assertJsonValidationErrors('financial');

        $this->assertDatabaseCount('cards', 0);
        $this->assertDatabaseCount('card_opening_balance_reconstructions', 0);
    }

    #[Test]
    public function opening_balance_can_be_distributed_to_future_invoices_without_equal_monthly_splitting(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $response = $this->postJson('/api/cards', [
            'name' => 'Cartão com faturas futuras',
            'credit_limit' => '1000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '350.00',
            'distributions' => [
                ['invoice_month' => '2026-11', 'amount' => '100.00'],
                ['invoice_month' => '2026-12', 'amount' => '175.00'],
                ['invoice_month' => '2027-01', 'amount' => '50.00'],
                ['invoice_month' => '2027-02', 'amount' => '25.00'],
            ],
        ])->assertCreated();

        $cardId = (int) $response->json('data.id');
        $this->assertDatabaseCount('cards', 1);
        $this->assertDatabaseHas('card_invoices', [
            'card_id' => $cardId,
            'period_end' => '2027-01-20',
            'cycle_state' => 'PLANNED',
        ]);
        $this->assertDatabaseHas('card_invoices', [
            'card_id' => $cardId,
            'period_end' => '2027-02-20',
            'cycle_state' => 'PLANNED',
        ]);
        $this->assertDatabaseCount('opening_balance_distributions', 4);
    }

    #[Test]
    public function card_registration_rejects_distribution_that_does_not_equal_declared_balance(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $this->postJson('/api/cards', [
            'name' => 'Cartão inválido',
            'credit_limit' => '3000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '500.00',
            'distributions' => [
                ['invoice_month' => '2026-10', 'amount' => '300.00'],
                ['invoice_month' => '2026-11', 'amount' => '199.99'],
            ],
        ])->assertUnprocessable()->assertJsonValidationErrors('financial');

        $this->assertDatabaseCount('cards', 0);
        $this->assertDatabaseCount('operations', 0);
    }

    #[Test]
    public function zero_opening_balance_does_not_create_an_opening_balance_operation(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $this->postJson('/api/cards', [
            'name' => 'Cartão sem dívida',
            'credit_limit' => '1000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '0.00',
            'distributions' => [],
        ])->assertCreated();

        $this->assertDatabaseCount('cards', 1);
        $this->assertDatabaseCount('card_invoices', 1);
        $this->assertDatabaseCount('card_opening_balances', 0);
        $this->assertDatabaseCount('operations', 0);
    }

#[Test]
    public function opening_balance_reconstruction_can_be_edited_and_cancelled_without_changing_the_invoice_debt(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $response = $this->postJson('/api/cards', [
            'name' => 'Cartão reconstruído',
            'credit_limit' => '1000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '150.00',
            'distributions' => [
                ['invoice_month' => '2026-12', 'amount' => '50.00'],
                ['invoice_month' => '2027-01', 'amount' => '50.00'],
                ['invoice_month' => '2027-02', 'amount' => '50.00'],
            ],
            'reconstructions' => [[
                'invoice_month' => '2026-12',
                'items' => [[
                    'description' => 'Telemóvel',
                    'purchase_amount' => '150.00',
                    'installments_count' => 3,
                    'current_installment_number' => 1,
                    'current_amount' => '50.00',
                    'schedule' => [
                        ['number' => 1, 'amount' => '50.00'],
                        ['number' => 2, 'amount' => '50.00'],
                        ['number' => 3, 'amount' => '50.00'],
                    ],
                ]],
            ]],
        ])->assertCreated();

        $reconstruction = CardOpeningBalanceReconstruction::query()->firstOrFail();
        $invoiceId = (int) $reconstruction->invoice_id;
        $financialEntriesBefore = \App\Models\FinancialEntry::query()->count();

        $this->patchJson('/api/opening-balance-reconstructions/'.$reconstruction->id, [
            'description' => 'Telemóvel atualizado',
            'current_amount' => '40.00',
        ])->assertOk()->assertJsonPath('data.description', 'Telemóvel atualizado');

        $this->assertDatabaseHas('card_opening_balance_reconstruction_installments', [
            'reconstruction_id' => $reconstruction->id,
            'invoice_id' => $invoiceId,
            'installment_number' => 1,
            'amount' => '40.0000',
        ]);
        $this->assertDatabaseCount('financial_entries', $financialEntriesBefore);

        $this->deleteJson('/api/opening-balance-reconstructions/'.$reconstruction->id)
            ->assertOk()
            ->assertJsonPath('data.cancelled', true);

        $this->assertDatabaseMissing('card_opening_balance_reconstructions', ['id' => $reconstruction->id]);
        $this->assertDatabaseMissing('card_opening_balance_reconstruction_installments', ['reconstruction_id' => $reconstruction->id]);
        $this->assertDatabaseCount('financial_entries', $financialEntriesBefore);
        $this->assertDatabaseHas('opening_balance_distributions', [
            'invoice_id' => $invoiceId,
            'amount' => '50.0000',
        ]);
    }

    #[Test]
    public function user_can_adjust_future_reconstruction_installments_without_changing_the_purchase_total(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $created = $this->postJson('/api/cards', [
            'name' => 'Cartão com plano editável',
            'credit_limit' => '1000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '170.00',
            'distributions' => [
                ['invoice_month' => '2026-12', 'amount' => '50.00'],
                ['invoice_month' => '2027-01', 'amount' => '60.00'],
                ['invoice_month' => '2027-02', 'amount' => '60.00'],
            ],
            'reconstructions' => [[
                'invoice_month' => '2026-12',
                'items' => [[
                    'description' => 'Compra parcelada',
                    'purchase_amount' => '150.00',
                    'installments_count' => 3,
                    'current_installment_number' => 1,
                    'current_amount' => '50.00',
                    'schedule' => [
                        ['number' => 1, 'amount' => '50.00'],
                        ['number' => 2, 'amount' => '50.00'],
                        ['number' => 3, 'amount' => '50.00'],
                    ],
                ]],
            ]],
        ])->assertCreated();

        $reconstruction = CardOpeningBalanceReconstruction::query()->firstOrFail();

        $this->patchJson('/api/opening-balance-reconstructions/'.$reconstruction->id, [
            'schedule' => [
                ['number' => 1, 'amount' => '50.00'],
                ['number' => 2, 'amount' => '40.00'],
                ['number' => 3, 'amount' => '60.00'],
            ],
        ])->assertOk();

        $this->assertDatabaseHas('card_opening_balance_reconstructions', [
            'id' => $reconstruction->id,
            'purchase_amount' => '150.0000',
        ]);
        $this->assertDatabaseHas('card_opening_balance_reconstruction_installments', [
            'reconstruction_id' => $reconstruction->id,
            'installment_number' => 2,
            'amount' => '40.0000',
        ]);
        $this->assertDatabaseHas('card_opening_balance_reconstruction_installments', [
            'reconstruction_id' => $reconstruction->id,
            'installment_number' => 3,
            'amount' => '60.0000',
        ]);
        self::assertEquals([
            ['number' => 1, 'amount' => '50.00'],
            ['number' => 2, 'amount' => '40.00'],
            ['number' => 3, 'amount' => '60.00'],
        ], CardOpeningBalanceReconstruction::query()->findOrFail($reconstruction->id)->installment_schedule);
    }

    #[Test]
    public function future_reconstruction_plan_cannot_exceed_the_distribution_of_any_target_invoice(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $this->postJson('/api/cards', [
            'name' => 'Cartão com limite de distribuição',
            'credit_limit' => '1000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '150.00',
            'distributions' => [
                ['invoice_month' => '2026-12', 'amount' => '50.00'],
                ['invoice_month' => '2027-01', 'amount' => '50.00'],
                ['invoice_month' => '2027-02', 'amount' => '50.00'],
            ],
            'reconstructions' => [[
                'invoice_month' => '2026-12',
                'items' => [[
                    'description' => 'Plano limitado',
                    'purchase_amount' => '150.00',
                    'installments_count' => 3,
                    'current_installment_number' => 1,
                    'current_amount' => '50.00',
                    'schedule' => [
                        ['number' => 1, 'amount' => '50.00'],
                        ['number' => 2, 'amount' => '50.00'],
                        ['number' => 3, 'amount' => '50.00'],
                    ],
                ]],
            ]],
        ])->assertCreated();

        $reconstruction = CardOpeningBalanceReconstruction::query()->firstOrFail();

        $this->patchJson('/api/opening-balance-reconstructions/'.$reconstruction->id, [
            'schedule' => [
                ['number' => 1, 'amount' => '50.00'],
                ['number' => 2, 'amount' => '40.00'],
                ['number' => 3, 'amount' => '60.00'],
            ],
        ])->assertUnprocessable()->assertJsonValidationErrors('financial');

        $this->assertDatabaseHas('card_opening_balance_reconstruction_installments', [
            'reconstruction_id' => $reconstruction->id,
            'installment_number' => 2,
            'amount' => '50.0000',
        ]);
        $this->assertDatabaseHas('card_opening_balance_reconstruction_installments', [
            'reconstruction_id' => $reconstruction->id,
            'installment_number' => 3,
            'amount' => '50.0000',
        ]);
    }

    #[Test]
    public function reconstruction_cannot_be_deleted_when_it_contains_a_fully_paid_invoice_installment(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $created = $this->postJson('/api/cards', [
            'name' => 'Cartão com prestação liquidada',
            'credit_limit' => '1000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '100.00',
            'distributions' => [['invoice_month' => '2026-12', 'amount' => '100.00']],
            'reconstructions' => [[
                'invoice_month' => '2026-12',
                'items' => [[
                    'description' => 'Compra identificada',
                    'purchase_amount' => '100.00',
                    'installments_count' => 1,
                    'current_installment_number' => 1,
                    'current_amount' => '100.00',
                    'schedule' => [['number' => 1, 'amount' => '100.00']],
                ]],
            ]],
        ])->assertCreated();

        $cardId = (int) $created->json('data.id');
        $invoice = CardInvoice::query()->where('card_id', $cardId)->firstOrFail();
        $account = FinancialAccount::query()->create([
            'user_id' => $user->id,
            'name' => 'Conta para pagamento',
            'account_type' => 'BANK',
            'status' => 'ACTIVE',
        ]);
        $reconstruction = CardOpeningBalanceReconstruction::query()->firstOrFail();

        $this->postJson('/api/invoices/'.$invoice->id.'/payments', [
            'account_id' => $account->id,
            'amount' => '100.00',
            'paid_at' => '2026-12-08',
            'idempotency_key' => 'opening-reconstruction-paid-delete',
        ])->assertCreated();

        $this->deleteJson('/api/opening-balance-reconstructions/'.$reconstruction->id)
            ->assertUnprocessable()
            ->assertJsonValidationErrors('financial');

        $this->assertDatabaseHas('card_opening_balance_reconstructions', ['id' => $reconstruction->id]);
        $this->assertDatabaseHas('card_opening_balance_reconstruction_installments', [
            'reconstruction_id' => $reconstruction->id,
            'invoice_id' => $invoice->id,
            'amount' => '100.0000',
        ]);
    }

    #[Test]
    public function invoice_read_model_sums_new_and_legacy_reconstruction_identifications(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $created = $this->postJson('/api/cards', [
            'name' => 'Cartão com reconstruções mistas',
            'credit_limit' => '1000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '100.00',
            'distributions' => [['invoice_month' => '2026-12', 'amount' => '100.00']],
            'reconstructions' => [[
                'invoice_month' => '2026-12',
                'items' => [[
                    'description' => 'Reconstrução nova',
                    'purchase_amount' => '40.00',
                    'installments_count' => 1,
                    'current_installment_number' => 1,
                    'current_amount' => '40.00',
                    'schedule' => [['number' => 1, 'amount' => '40.00']],
                ]],
            ]],
        ])->assertCreated();

        $cardId = (int) $created->json('data.id');
        $opening = CardOpeningBalance::query()->where('card_id', $cardId)->firstOrFail();
        $invoice = CardInvoice::query()->where('card_id', $cardId)->firstOrFail();

        CardOpeningBalanceReconstruction::query()->create([
            'opening_balance_id' => $opening->id,
            'invoice_id' => $invoice->id,
            'description' => 'Reconstrução legada',
            'purchase_amount' => '20.0000',
            'installments_count' => 1,
            'current_installment_number' => 1,
            'current_amount' => '20.0000',
            'first_installment_month' => '2026-12-01',
            'installment_schedule' => [['number' => 1, 'amount' => '20.00']],
        ]);

        $this->getJson('/api/cards')
            ->assertOk()
            ->assertJsonFragment(['identified_amount' => '60.0000'])
            ->assertJsonFragment([
                'distributed_amount' => '100.0000',
                'identified_amount' => '60.0000',
                'unidentified_amount' => '40.0000',
            ])
            ->assertJsonFragment(['description' => 'Reconstrução nova', 'can_edit_future_schedule' => true])
            ->assertJsonFragment(['description' => 'Reconstrução legada', 'can_edit_future_schedule' => false]);
    }

    #[Test]
    public function user_can_update_card_settings_without_recreating_its_opening_balance(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $created = $this->postJson('/api/cards', [
            'name' => 'Cartão original',
            'credit_limit' => '1000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '100.00',
            'distributions' => [['invoice_month' => '2026-12', 'amount' => '100.00']],
        ])->assertCreated();

        $cardId = (int) $created->json('data.id');

        $this->patchJson('/api/cards/'.$cardId, [
            'name' => 'Cartão atualizado',
            'credit_limit' => '500.00',
            'closing_day' => 20,
            'due_day' => 10,
        ])->assertOk()->assertJsonPath('data.name', 'Cartão atualizado');

        $this->assertDatabaseHas('cards', [
            'id' => $cardId,
            'name' => 'Cartão atualizado',
            'credit_limit' => '500.0000',
            'closing_day' => 20,
            'due_day' => 10,
        ]);
        $this->assertDatabaseHas('card_opening_balances', [
            'card_id' => $cardId,
            'declared_amount' => '100.0000',
        ]);
        $this->assertDatabaseCount('operations', 1);
        $this->assertDatabaseCount('financial_entries', 1);

        $this->getJson('/api/cards')
            ->assertOk()
            ->assertJsonPath('data.0.summary.available_amount', '400.0000')
            ->assertJsonPath('data.0.summary.over_limit_amount', '0.0000');
    }

    #[Test]
    public function card_credit_limit_can_be_lower_than_current_usage_and_reports_the_over_limit_amount(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $created = $this->postJson('/api/cards', [
            'name' => 'Cartão acima do limite',
            'credit_limit' => '1000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '500.00',
            'distributions' => [['invoice_month' => '2026-12', 'amount' => '500.00']],
        ])->assertCreated();

        $cardId = (int) $created->json('data.id');

        $this->patchJson('/api/cards/'.$cardId, [
            'name' => 'Cartão acima do limite',
            'credit_limit' => '400.00',
            'closing_day' => 20,
            'due_day' => 5,
        ])->assertOk();

        $this->getJson('/api/cards')
            ->assertOk()
            ->assertJsonPath('data.0.summary.used_amount', '500.0000')
            ->assertJsonPath('data.0.summary.available_amount', '0.0000')
            ->assertJsonPath('data.0.summary.over_limit_amount', '100.0000');
    }

    #[Test]
    public function closing_day_can_be_changed_after_activity_without_rewriting_the_current_cycle(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $created = $this->postJson('/api/cards', [
            'name' => 'Cartão com dívida',
            'credit_limit' => '1000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '100.00',
            'distributions' => [['invoice_month' => '2026-12', 'amount' => '100.00']],
        ])->assertCreated();

        $cardId = (int) $created->json('data.id');

        $this->patchJson('/api/cards/'.$cardId, [
            'name' => 'Cartão com dívida',
            'credit_limit' => '1000.00',
            'closing_day' => 25,
            'due_day' => 5,
        ])->assertOk()->assertJsonPath('data.closing_day', 25);

        $this->assertDatabaseHas('cards', ['id' => $cardId, 'closing_day' => 25]);
        $this->getJson('/api/cards')->assertOk()->assertJsonPath('data.0.can_change_closing_day', true);
        $this->assertDatabaseHas('card_invoices', [
            'card_id' => $cardId,
            'period_end' => '2026-12-20',
            'period_start' => '2026-11-21',
            'due_date' => '2027-01-05',
        ]);
    }

    #[Test]
    public function unidentified_opening_balance_is_exposed_in_invoice_read_models(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $created = $this->postJson('/api/cards', [
            'name' => 'Cartão com residual',
            'credit_limit' => '1000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '100.00',
            'distributions' => [['invoice_month' => '2026-12', 'amount' => '100.00']],
            'reconstructions' => [[
                'invoice_month' => '2026-12',
                'items' => [[
                    'description' => 'Compra identificada',
                    'purchase_amount' => '80.00',
                    'installments_count' => 1,
                    'current_installment_number' => 1,
                    'current_amount' => '80.00',
                    'schedule' => [['number' => 1, 'amount' => '80.00']],
                ]],
            ]],
        ])->assertCreated();

        $this->getJson('/api/invoices')
            ->assertOk()
            ->assertJsonFragment([
                'distributed_amount' => '100.0000',
                'identified_amount' => '80.0000',
                'unidentified_amount' => '20.0000',
            ]);

        $this->getJson('/api/cards')
            ->assertOk()
            ->assertJsonFragment([
                'distributed_amount' => '100.0000',
                'identified_amount' => '80.0000',
                'unidentified_amount' => '20.0000',
            ]);
    }


    #[Test]
    public function user_can_redistribute_opening_balance_through_a_traceable_correction_operation(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $created = $this->postJson('/api/cards', [
            'name' => 'Cartão para redistribuir',
            'credit_limit' => '1000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '100.00',
            'distributions' => [
                ['invoice_month' => '2026-12', 'amount' => '60.00'],
                ['invoice_month' => '2027-01', 'amount' => '40.00'],
            ],
        ])->assertCreated();

        $cardId = (int) $created->json('data.id');
        $december = CardInvoice::query()->where('card_id', $cardId)->whereDate('period_end', '2026-12-20')->firstOrFail();
        $january = CardInvoice::query()->where('card_id', $cardId)->whereDate('period_end', '2027-01-20')->firstOrFail();

        $this->patchJson('/api/cards/'.$cardId.'/opening-balance', [
            'declared_amount' => '100.00',
            'distributions' => [
                ['invoice_id' => $december->id, 'amount' => '70.00'],
                ['invoice_id' => $january->id, 'amount' => '30.00'],
            ],
        ])->assertOk()->assertJsonPath('data.declared_amount', '100.0000');

        $this->assertDatabaseHas('card_opening_balances', [
            'card_id' => $cardId,
            'declared_amount' => '100.0000',
        ]);
        $this->assertDatabaseHas('operations', [
            'operation_type' => 'CARD_OPENING_BALANCE',
            'amount' => '100.0000',
        ]);
        $this->assertDatabaseHas('opening_balance_distributions', [
            'invoice_id' => $december->id,
            'amount' => '60.0000',
        ]);
        $this->assertDatabaseHas('opening_balance_distributions', [
            'invoice_id' => $january->id,
            'amount' => '40.0000',
        ]);
        $this->assertDatabaseHas('opening_balance_adjustments', [
            'source_distribution_id' => \App\Models\OpeningBalanceDistribution::query()->where('invoice_id', $january->id)->value('id'),
            'adjustment_type' => 'REDISTRIBUTION',
            'amount' => '10.0000',
        ]);
        $this->assertDatabaseCount('operations', 2);
        $this->assertDatabaseCount('financial_entries', 4);

        $this->getJson('/api/cards')
            ->assertOk()
            ->assertJsonFragment(['current_amount' => '100.0000']);

        $this->getJson('/api/operations/page?type=CARD')
            ->assertOk()
            ->assertJsonMissing(['operation_type' => 'CARD_OPENING_BALANCE_ADJUSTMENT']);
        $this->getJson('/api/operations')
            ->assertOk()
            ->assertJsonMissing(['operation_type' => 'CARD_OPENING_BALANCE_ADJUSTMENT']);
    }

    #[Test]
    public function user_can_add_a_new_future_invoice_when_redistributing_opening_balance(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $created = $this->postJson('/api/cards', [
            'name' => 'Cartão com novo ciclo',
            'credit_limit' => '1000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '100.00',
            'distributions' => [
                ['invoice_month' => '2026-12', 'amount' => '60.00'],
                ['invoice_month' => '2027-01', 'amount' => '40.00'],
            ],
        ])->assertCreated();

        $cardId = (int) $created->json('data.id');

        $this->patchJson('/api/cards/'.$cardId.'/opening-balance', [
            'declared_amount' => '120.00',
            'distributions' => [
                ['invoice_month' => '2026-12', 'amount' => '60.00'],
                ['invoice_month' => '2027-01', 'amount' => '40.00'],
                ['invoice_month' => '2027-02', 'amount' => '20.00'],
            ],
        ])->assertOk();

        $february = CardInvoice::query()
            ->where('card_id', $cardId)
            ->whereDate('period_end', '2027-02-20')
            ->firstOrFail();

        $this->assertDatabaseHas('card_invoices', [
            'id' => $february->id,
            'cycle_state' => 'PLANNED',
        ]);
        $this->assertDatabaseHas('opening_balance_distributions', [
            'opening_balance_id' => CardOpeningBalance::query()->where('card_id', $cardId)->value('id'),
            'invoice_id' => $february->id,
            'amount' => '20.0000',
        ]);
        $this->assertDatabaseHas('financial_entries', [
            'invoice_id' => $february->id,
            'effect' => 'DECREASE',
            'amount' => '20.0000',
        ]);
        // This is newly declared debt, not a transfer from an existing invoice.
        $this->assertDatabaseCount('opening_balance_adjustments', 0);

        $this->getJson('/api/cards')
            ->assertOk()
            ->assertJsonFragment(['current_amount' => '120.0000'])
            ->assertJsonFragment(['distributed_amount' => '20.0000']);
        $this->assertDatabaseCount('opening_balance_distributions', 3);
    }

    #[Test]
    public function user_can_increase_opening_debt_without_mutating_the_original_operation(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $created = $this->postJson('/api/cards', [
            'name' => 'Cartão com correção de total',
            'credit_limit' => '1000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '100.00',
            'distributions' => [
                ['invoice_month' => '2026-12', 'amount' => '60.00'],
                ['invoice_month' => '2027-01', 'amount' => '40.00'],
            ],
        ])->assertCreated();

        $cardId = (int) $created->json('data.id');
        $december = CardInvoice::query()->where('card_id', $cardId)->whereDate('period_end', '2026-12-20')->firstOrFail();
        $january = CardInvoice::query()->where('card_id', $cardId)->whereDate('period_end', '2027-01-20')->firstOrFail();

        $this->patchJson('/api/cards/'.$cardId.'/opening-balance', [
            'declared_amount' => '120.00',
            'distributions' => [
                ['invoice_id' => $december->id, 'amount' => '70.00'],
                ['invoice_id' => $january->id, 'amount' => '50.00'],
            ],
        ])->assertOk();

        $this->assertDatabaseHas('card_opening_balances', [
            'card_id' => $cardId,
            'declared_amount' => '100.0000',
        ]);
        $this->assertDatabaseHas('operations', [
            'operation_type' => 'CARD_OPENING_BALANCE',
            'amount' => '100.0000',
        ]);
        $this->assertDatabaseCount('operations', 3);
        $this->assertDatabaseCount('financial_entries', 4);

        $this->getJson('/api/cards')
            ->assertOk()
            ->assertJsonFragment(['current_amount' => '120.0000'])
            ->assertJsonFragment(['distributed_amount' => '70.0000'])
            ->assertJsonFragment(['distributed_amount' => '50.0000']);
    }

    #[Test]
    public function opening_balance_distribution_cannot_be_reduced_below_net_payments_already_made(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $created = $this->postJson('/api/cards', [
            'name' => 'Cartão com pagamento parcial',
            'credit_limit' => '1000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '100.00',
            'distributions' => [['invoice_month' => '2026-12', 'amount' => '100.00']],
        ])->assertCreated();

        $cardId = (int) $created->json('data.id');
        $invoice = CardInvoice::query()->where('card_id', $cardId)->firstOrFail();
        $account = FinancialAccount::query()->create([
            'user_id' => $user->id,
            'name' => 'Conta para pagamento parcial',
            'account_type' => 'BANK',
            'status' => 'ACTIVE',
        ]);

        $this->postJson('/api/invoices/'.$invoice->id.'/payments', [
            'account_id' => $account->id,
            'amount' => '40.00',
            'paid_at' => '2026-12-08',
            'idempotency_key' => 'opening-balance-paid-floor',
        ])->assertCreated();

        $this->patchJson('/api/cards/'.$cardId.'/opening-balance', [
            'declared_amount' => '30.00',
            'distributions' => [['invoice_id' => $invoice->id, 'amount' => '30.00']],
        ])->assertUnprocessable()->assertJsonValidationErrors('financial');

        $this->getJson('/api/cards')
            ->assertOk()
            ->assertJsonPath('data.0.opening_balance.current_amount', '100.0000')
            ->assertJsonPath('data.0.invoices.0.summary.open_amount', '60.0000');
    }

    #[Test]
    public function opening_balance_distribution_cannot_be_reduced_below_an_identified_installment(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $created = $this->postJson('/api/cards', [
            'name' => 'Cartão com reconstrução',
            'credit_limit' => '1000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '100.00',
            'distributions' => [['invoice_month' => '2026-12', 'amount' => '100.00']],
            'reconstructions' => [[
                'invoice_month' => '2026-12',
                'items' => [[
                    'description' => 'Compra identificada',
                    'purchase_amount' => '80.00',
                    'installments_count' => 1,
                    'current_installment_number' => 1,
                    'current_amount' => '80.00',
                    'schedule' => [['number' => 1, 'amount' => '80.00']],
                ]],
            ]],
        ])->assertCreated();

        $cardId = (int) $created->json('data.id');
        $invoice = CardInvoice::query()->where('card_id', $cardId)->whereDate('period_end', '2026-12-20')->firstOrFail();

        $this->patchJson('/api/cards/'.$cardId.'/opening-balance', [
            'declared_amount' => '70.00',
            'distributions' => [['invoice_id' => $invoice->id, 'amount' => '70.00']],
        ])->assertUnprocessable()->assertJsonValidationErrors('financial');

        $this->assertDatabaseHas('card_opening_balances', [
            'card_id' => $cardId,
            'declared_amount' => '100.0000',
        ]);
    }

    #[Test]
    public function user_can_add_a_reconstruction_after_card_registration_using_unidentified_balance(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $created = $this->postJson('/api/cards', [
            'name' => 'Cartão para identificar depois',
            'credit_limit' => '1000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '100.00',
            'distributions' => [['invoice_month' => '2026-12', 'amount' => '100.00']],
        ])->assertCreated();

        $cardId = (int) $created->json('data.id');
        $invoice = CardInvoice::query()->where('card_id', $cardId)->whereDate('period_end', '2026-12-20')->firstOrFail();

        $this->postJson('/api/cards/'.$cardId.'/opening-balance/reconstructions', [
            'invoice_id' => $invoice->id,
            'items' => [[
                'description' => 'Compra identificada posteriormente',
                'purchase_amount' => '80.00',
                'installments_count' => 1,
                'current_installment_number' => 1,
                'current_amount' => '80.00',
                'schedule' => [['number' => 1, 'amount' => '80.00']],
            ]],
        ])->assertCreated();

        $this->getJson('/api/cards')
            ->assertOk()
            ->assertJsonFragment([
                'distributed_amount' => '100.0000',
                'identified_amount' => '80.0000',
                'unidentified_amount' => '20.0000',
            ]);

        $this->assertDatabaseCount('financial_entries', 1);
    }



    #[Test]
    public function changing_closing_day_reschedules_future_cycles_but_keeps_current_invoice_and_entries(): void
    {
        \Carbon\CarbonImmutable::setTestNow('2026-12-09 12:00:00');
        try {
            $user = User::factory()->create();
            Sanctum::actingAs($user);

            $created = $this->postJson('/api/cards', [
                'name' => 'Cartão com ciclos futuros',
                'credit_limit' => '1000.00',
                'closing_day' => 20,
                'due_day' => 5,
                'opening_balance' => '200.00',
                'distributions' => [
                    ['invoice_month' => '2026-12', 'amount' => '100.00'],
                    ['invoice_month' => '2027-01', 'amount' => '100.00'],
                ],
            ])->assertCreated();

            $cardId = (int) $created->json('data.id');
            $current = CardInvoice::query()->where('card_id', $cardId)->whereDate('period_end', '2026-12-20')->firstOrFail();
            $future = CardInvoice::query()->where('card_id', $cardId)->whereDate('period_end', '2027-01-20')->firstOrFail();
            $futureEntryIds = $future->entries()->pluck('id')->all();

            $this->patchJson('/api/cards/'.$cardId, [
                'name' => 'Cartão com ciclos futuros',
                'credit_limit' => '1000.00',
                'closing_day' => 25,
                'due_day' => 10,
            ])->assertOk()->assertJsonPath('data.closing_day', 25);

            $this->assertDatabaseHas('card_invoices', [
                'id' => $current->id,
                'period_start' => '2026-11-21',
                'period_end' => '2026-12-20',
                'due_date' => '2027-01-10',
            ]);
            $this->assertDatabaseHas('card_invoices', [
                'id' => $future->id,
                'period_start' => '2026-12-21',
                'period_end' => '2027-01-25',
                'due_date' => '2027-02-10',
            ]);
            self::assertSame($futureEntryIds, $future->fresh()->entries()->pluck('id')->all());
        } finally {
            \Carbon\CarbonImmutable::setTestNow();
        }
    }

    #[Test]
    public function closing_day_change_keeps_the_active_cycle_when_no_future_cycle_exists(): void
    {
        \Carbon\CarbonImmutable::setTestNow('2026-12-09 12:00:00');
        try {
            $user = User::factory()->create();
            Sanctum::actingAs($user);

            $created = $this->postJson('/api/cards', [
                'name' => 'Cartão sem atividade',
                'credit_limit' => '1000.00',
                'closing_day' => 20,
                'due_day' => 5,
                'opening_balance' => '0.00',
                'distributions' => [],
            ])->assertCreated();

            $cardId = (int) $created->json('data.id');
            $this->patchJson('/api/cards/'.$cardId, [
                'name' => 'Cartão sem atividade',
                'credit_limit' => '1000.00',
                'closing_day' => 25,
                'due_day' => 10,
            ])->assertOk()->assertJsonPath('data.closing_day', 25);

            $this->assertDatabaseHas('card_invoices', [
                'card_id' => $cardId,
                'period_start' => '2026-11-21',
                'period_end' => '2026-12-20',
                'due_date' => '2027-01-10',
            ]);

            $this->assertDatabaseHas('card_invoices', [
                'card_id' => $cardId,
                'period_start' => '2026-12-21',
                'period_end' => '2027-01-25',
                'due_date' => '2027-02-10',
                'cycle_state' => 'PLANNED',
            ]);
        } finally {
            \Carbon\CarbonImmutable::setTestNow();
        }
    }


    #[Test]
    public function user_can_register_an_opening_balance_after_creating_a_card_without_debt(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $created = $this->postJson('/api/cards', [
            'name' => 'Cartão sem saldo inicial',
            'credit_limit' => '1000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '0.00',
            'distributions' => [],
        ])->assertCreated();

        $cardId = (int) $created->json('data.id');
        $invoice = CardInvoice::query()->where('card_id', $cardId)->firstOrFail();

        $this->postJson('/api/cards/'.$cardId.'/opening-balance', [
            'declared_amount' => '100.00',
            'distributions' => [['invoice_id' => $invoice->id, 'amount' => '100.00']],
        ])->assertCreated();

        $this->getJson('/api/cards')
            ->assertOk()
            ->assertJsonFragment([
                'declared_amount' => '100.0000',
                'current_amount' => '100.0000',
            ]);
    }


    #[Test]
    public function invoice_unidentified_opening_balance_matches_the_installments_rendered_in_invoice_activity(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $created = $this->postJson('/api/cards', [
            'name' => 'Cartão com saldo parcialmente identificado',
            'credit_limit' => '1000.00',
            'closing_day' => 20,
            'due_day' => 5,
            'opening_balance' => '100.00',
            'distributions' => [['invoice_month' => '2026-12', 'amount' => '100.00']],
            'reconstructions' => [[
                'invoice_month' => '2026-12',
                'items' => [
                    [
                        'description' => 'Zara',
                        'purchase_amount' => '60.00',
                        'installments_count' => 2,
                        'current_installment_number' => 2,
                        'current_amount' => '30.00',
                        'schedule' => [
                            ['number' => 1, 'amount' => '30.00'],
                            ['number' => 2, 'amount' => '30.00'],
                        ],
                    ],
                    [
                        'description' => 'Telemóvel',
                        'purchase_amount' => '150.00',
                        'installments_count' => 3,
                        'current_installment_number' => 3,
                        'current_amount' => '50.00',
                        'schedule' => [
                            ['number' => 1, 'amount' => '50.00'],
                            ['number' => 2, 'amount' => '50.00'],
                            ['number' => 3, 'amount' => '50.00'],
                        ],
                    ],
                ],
            ]],
        ])->assertCreated();

        $cardId = (int) $created->json('data.id');
        $this->getJson('/api/cards')
            ->assertOk()
            ->assertJsonFragment([
                'distributed_amount' => '100.0000',
                'identified_amount' => '80.0000',
                'unidentified_amount' => '20.0000',
            ])
            ->assertJsonFragment(['description' => 'Zara', 'current_amount' => '30.0000'])
            ->assertJsonFragment(['description' => 'Telemóvel', 'current_amount' => '50.0000']);

        $this->getJson('/api/invoices')
            ->assertOk()
            ->assertJsonFragment([
                'distributed_amount' => '100.0000',
                'identified_amount' => '80.0000',
                'unidentified_amount' => '20.0000',
            ]);
    }

}
