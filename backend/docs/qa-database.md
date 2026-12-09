# QA database

## Reset and seed (local QA only)

The QA dataset is destructive to the database because it starts from an empty schema/data state. Run it only when the configured database is the disposable local QA database.

From `backend/`:

```bash
php artisan migrate:fresh --seed
```

This drops all tables, reruns migrations and invokes `DatabaseSeeder`, which loads `QaMonthlyScenarioSeeder`.

Do not run this command against production, staging, a shared development database, or any database containing data that must be retained.

## QA user

- Email: `test@example.com`
- Password: `password`

## Seed scenario

### Accounts and opening balances

| Account | Opening balance |
|---|---:|
| Conta à ordem | 2,450.00 EUR |
| Dinheiro | 120.00 EUR |
| Poupança | 3,000.00 EUR |
| **Total** | **5,570.00 EUR** |

The scenario also creates a closed historical bank account without a balance.

### Income and expenses

The scenario creates realistic Portuguese household examples: salary, extra work, rent, utilities, internet/mobile, groceries, public transport, pharmacy, restaurant, leisure and purchases. It also includes pending overdue and future operations.

### Credit card and opening debt

The card is registered through `CardRegistrationService`, using the same domain flow as the application:

- Card: Cartão principal
- Credit limit: 2,500.00 EUR
- Closing day: 30
- Due day: 10
- Declared opening debt: 1,200.00 EUR

Opening debt distributions:

| Invoice period | Distributed obligation |
|---|---:|
| November 2026 (closed) | 400.00 EUR |
| December 2026 (open) | 400.00 EUR |
| January 2027 (forecast) | 400.00 EUR |
| **Total** | **1,200.00 EUR** |

Reconstructions:

- November: one single purchase of 300.00 EUR.
- December: a three-installment purchase of 300.00 EUR, with installment 2 (100.00 EUR) current and installment 3 (100.00 EUR) assigned to January.
- Remaining distributed amounts are intentionally unidentified, so the QA flow can test partial reconstruction.

The opening debt is represented by card obligations and invoice distributions. It must not reduce bank/cash account balances or appear as a normal paid movement.

## Guided QA

Run the guided QA only after all required CI checks are green and the local reset/seed has completed successfully.

Proceed one checkpoint at a time. At each checkpoint, show:
1. What the seed already created.
2. The single action the tester must perform.
3. The expected result, including amounts and state.
4. The tester's observed result and evidence.

Do not proceed to the next checkpoint until the current one is reviewed and approved.
