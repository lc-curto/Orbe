# QA local — base de dados

Os seeders de QA oferecem dois estados distintos para validar a interface do Orbe. Execute os comandos a partir da pasta `backend` e apenas numa base de dados local de desenvolvimento: ambos os comandos `migrate:fresh` apagam todas as tabelas e os respetivos dados.

## 1. Workspace vazio, com utilizador de acesso

Use este cenário para confirmar o comportamento inicial do sistema sem contas, categorias, movimentos, cartões ou faturas:

```powershell
php artisan migrate:fresh --seed --seeder=QaEmptyStateSeeder
```

Apenas cria o utilizador de QA:

- Email: `test@example.com`
- Password: `password`

## 2. Cenário financeiro completo

Use este cenário para testar os módulos com dados de exemplo:

```powershell
php artisan migrate:fresh --seed
```

O `DatabaseSeeder` chama `QaMonthlyScenarioSeeder`, que prepara o cenário financeiro de QA.

## 3. Cenário controlado de devoluções — PR #28

Depois de preparar o workspace vazio com `QaEmptyStateSeeder`, execute:

```powershell
php artisan db:seed --class=QaRefundScenarioSeeder
```

O seeder cria quatro compras independentes no cartão **Cartão QA — Devoluções**:

| Cenário | Compra | Plano inicial |
|---|---:|---|
| KEEP | 600,00 € | 6 × 100,00 €, todas por pagar |
| REDUCED | 600,00 € | 6 × 100,00 €, todas por pagar |
| CANCELLED | 600,00 € | 6 × 100,00 €, todas por pagar |
| Prestações pagas | 600,00 € | 6 × 100,00 €, duas pagas e quatro por pagar |

As compras dos três primeiros cenários são datadas no dia da execução. A compra com prestações pagas é datada no mês anterior: as prestações 1/6 e 2/6 pertencem a ciclos já iniciados e as prestações 3/6 a 6/6 ficam em ciclos futuros. Este cenário usa um segundo cartão exclusivo para impedir que os pagamentos sejam alocados às compras dos outros cenários. As duas prestações são liquidadas através de `CardInvoicePaymentService`. O seeder cria também a conta bancária e a categoria necessárias.

Para voltar ao estado limpo e reconstruir o cenário:

```powershell
php artisan migrate:fresh --seed --seeder=QaEmptyStateSeeder
php artisan db:seed --class=QaRefundScenarioSeeder
```

O primeiro comando apaga todos os dados da base selecionada. Use apenas em desenvolvimento/QA.

## Notas

- Não execute `cd backend` se o terminal já estiver dentro da pasta `backend`.
- Não execute `QaCardDataSeeder` nem `QaFinancialDataSeeder` separadamente como parte do fluxo padrão; são seeders legados.
- O cenário vazio não é uma base sem utilizador: mantém o login de QA para permitir entrar na aplicação e validar os estados vazios.
- Faça backup antes de executar qualquer `migrate:fresh` se a base contiver dados que pretende preservar.
