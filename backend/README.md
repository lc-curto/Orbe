# Orbe — Backend

API do Orbe construída com Laravel 13, PHP e Sanctum. O backend centraliza autenticação, autorização, regras financeiras, persistência e efeitos de operações.

## Stack e requisitos

- PHP `^8.3`
- Laravel `^13.17`
- Composer
- SQLite para configuração local por omissão ou MySQL 8.4 conforme o ambiente

## Configuração local (PowerShell)

Executa na raiz do repositório:

```powershell
cd backend
composer install

if (-not (Test-Path .env)) {
    Copy-Item .env.example .env
}

if (-not (Select-String -Path .env -Pattern '^APP_KEY=base64:.+' -Quiet)) {
    php artisan key:generate
}

if (-not (Test-Path database/database.sqlite)) {
    New-Item -ItemType File database/database.sqlite | Out-Null
}

php artisan migrate
php artisan serve
```

A API fica normalmente disponível em `http://127.0.0.1:8000/api`.

O `.env.example` usa SQLite. Para MySQL, configura em `.env` `DB_CONNECTION=mysql`, `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME` e `DB_PASSWORD` antes de executar as migrations. Gera a chave da aplicação apenas na configuração inicial ou quando `APP_KEY` estiver vazio.

## Dados de QA para Movimentos

Para testar os formulários de Movimentos antes da implementação dos formulários de gestão de Contas/Categorias, prepara dados locais com o seeder:

```powershell
php artisan db:seed --class=QaFinancialDataSeeder
```

O seeder é idempotente e cria/atualiza dados associados ao utilizador local `test@example.com` (utilizador de desenvolvimento criado por `DatabaseSeeder`; palavra-passe local padrão `password`):
- 2 contas ativas (BANK e CASH) e 1 conta encerrada;
- 4 categorias ativas de despesa e 3 de receita;
- 1 categoria de despesa arquivada, para validar filtros de categorias ativas;
- saldo inicial e lançamentos realizados de exemplo;
- uma despesa pendente vencida de 100 € (`Supermercado`), uma despesa futura e um rendimento futuro;
- nove movimentos pendentes distribuídos por janeiro, fevereiro e março de 2027, para validar a visão de 3 meses e os cabeçalhos mensais.

O `DatabaseSeeder` também chama este seeder, por isso `php artisan db:seed` prepara o conjunto QA completo. Os registos têm prefixo `QA —`, exceto o movimento `Supermercado`, que reproduz o exemplo visível na interface.

O seeder usa chaves de idempotência e atualiza os registos QA existentes; pode ser executado repetidamente sem duplicar os exemplos. Usa apenas em base de dados local/de desenvolvimento.

## Dados de QA para Cartões e compra parcelada

A criação/gestão de cartões ainda não está disponível na interface. Para validar localmente o fluxo de compra por cartão implementado na PR #22, executa o seeder específico:

```powershell
php artisan db:seed --class=QaCardDataSeeder
```

O seeder cria ou atualiza, sem apagar histórico:
- cartão ativo `QA — Cartão Crédito`, limite 2.000 €, fecho dia 30 e vencimento dia 10;
- uma fatura aberta para o ciclo atual, com período e vencimento calculados a partir do calendário do cartão.

É idempotente. Se existir uma fatura QA aberta de ciclo antigo com compras associadas, interrompe em vez de deslocar ou apagar essa história. Executa apenas em base de dados local/de desenvolvimento. Este fixture não implementa endpoint nem formulário de gestão de cartões; apenas prepara dados para QA.

## Liquidação de faturas de cartão

O fluxo de pagamento de fatura usa as contas ativas existentes e não cria uma despesa duplicada. A compra do cartão continua a ser a despesa original; o pagamento regista saída de caixa e alocação da obrigação.

Endpoints autenticados:
- `GET /api/invoices/{invoice}/payments` — histórico de pagamentos/alocações e valores reversíveis.
- `POST /api/invoices/{invoice}/payments` — pagamento total ou parcial. Body: `account_id`, `amount`, `paid_at` (`Y-m-d`) e `idempotency_key` opcional.
- `POST /api/invoices/{invoice}/payments/{payment}/reversal` — reversão integral do saldo ainda reversível do pagamento na fatura; exige `idempotency_key`.

A implementação está em `CardInvoicePaymentService`, `CardInvoicePaymentReversalService` e `CardInvoicePaymentController`; o último mantém-se fino e delega invariantes/transações nos serviços de domínio. Operação, lançamento da conta e alocações são gravados numa transação. Valores monetários usam BCMath; pagamentos não podem exceder o saldo em aberto, usar conta inativa ou data futura. Reversões são compensatórias e não eliminam o histórico.

### Fixture de QA: fatura fechada de outubro de 2026

Para o QA manual de pagamento parcial, usa uma fatura fechada de 100 € com saldo inicial em aberto de 100 €. Prepara primeiro as contas/categorias QA e depois a fatura:

```powershell
php artisan db:seed --class=QaFinancialDataSeeder
php artisan db:seed --class=QaClosedOctoberInvoiceSeeder
```

O fixture cria o cartão `QA — Cartão Fatura Outubro`, fatura de 01/10/2026 a 31/10/2026, vencimento em 10/11/2026 e compra original de 100 € em 15/10/2026. A conta de pagamento é `QA — Conta Banco`; utilizador local `test@example.com` (password `password`).

O seeder pode ser repetido antes de efetuar pagamentos. Se já houver pagamentos alocados à fatura, recusa repor o saldo; para repetir do zero, usa uma base de dados QA limpa. Executa apenas em ambiente local/de desenvolvimento.

Executar testes do domínio:
```powershell
php artisan test --filter=CardInvoicePaymentApiTest
php artisan test --filter=FinancialApiTest
./vendor/bin/pint --test app/Services/CardInvoicePaymentService.php app/Http/Controllers/Api/CardInvoicePaymentController.php tests/Feature/CardInvoicePaymentApiTest.php
```

## Refatoração e boas práticas — obrigatórias

Aplicar os Gates A/B/C de [AGENTS.md](../AGENTS.md) em toda alteração backend. Antes de editar, inspecionar o padrão do módulo e os contratos existentes; durante a implementação, corrigir problemas locais seguros em vez de perpetuá-los; antes de concluir, rever diff, testes e findings adiados.

Padrões Laravel/PHP:
- Usar Form Requests ou validação apropriada para entrada; Policies/Gates para autorização.
- Controllers coordenam HTTP; regras de domínio e efeitos financeiros ficam nos serviços/camadas de domínio existentes, sem duplicação.
- Respeitar transações, idempotência, FKs, constraints e invariantes financeiras aprovadas.
- Usar Eloquent evitando N+1; consultas e índices devem responder a necessidades reais.
- Tipos/retornos claros, convenções Laravel 13 e APIs da versão instalada; não introduzir dependências ou abstrações genéricas sem justificação.
- Refatoração local segura é obrigatória; mudanças de comportamento, contratos ou arquitetura exigem plano/decisão próprios.

## Testes e estilo

```powershell
php artisan test
./vendor/bin/pint --test
```

Para evitar alterações de estilo fora do escopo, o Pint pode ser limitado aos ficheiros PHP modificados:

```powershell
./vendor/bin/pint --test app/Services/BasicOperationService.php
```

## Limites atuais

O backend tem contratos implementados para autenticação, leitura financeira, operações comuns, transferências e recorrências, além dos fluxos financeiros de cartões/faturas cobertos pela API. As recorrências suportam criação, geração idempotente, edição de ocorrência, edição da selecionada e seguintes, cancelamento individual e materialização; a Rota projeta eventos recorrentes sem escrita durante a leitura. Outros contratos de gestão contextual continuam dependentes do estado descrito em docs/05. Não assumir que uma entidade do modelo já dispõe de todos os endpoints de gestão.

## Documentação

- [README principal](../README.md) — visão geral e execução do monorepo.
- [AGENTS.md](../AGENTS.md) — regras de trabalho do projeto.
- [Contratos da API](../docs/06-contratos-api.md)
- [Regras financeiras](../docs/02-regras-financeiras.md)
- [Estado e plano](../docs/05-estado-e-plano.md)
