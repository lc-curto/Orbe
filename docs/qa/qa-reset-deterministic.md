# QA financeiro determinístico — contrato de implementação

## Objetivo

Disponibilizar uma base de QA reproduzível para validar os módulos financeiros do Orbe com valores conhecidos e resultados esperados por página.

Esta especificação não autoriza apagar dados de utilizadores reais. O reset deve atuar exclusivamente sobre o utilizador dedicado `test@example.com` e fixtures identificadas por chave `qa:`.

## Regras de segurança obrigatórias

- O comando de reset deve recusar execução em produção, incluindo quando `--force` for informado.
- `--dry-run` deve ser o comportamento padrão: listar o utilizador e as entidades QA que serão afetadas, sem alterar dados.
- Exigir `--force` para efetivar a limpeza.
- Nunca usar `migrate:fresh`, truncar tabelas, apagar utilizadores em lote ou apagar dados sem filtro de utilizador/fixture.
- Efetuar a operação numa transação.
- Preservar dados de outros utilizadores e estrutura da base.
- Apagar/recriar dependências financeiras na ordem correta, respeitando foreign keys e integridade de pagamentos.
- Se o utilizador QA tiver relações não reconhecidas ou dados sem marcador de fixture, abortar e explicar; não tentar limpeza heurística.
- Não reutilizar fixtures com pagamentos já realizados de modo a alterar o histórico. O reset completo deve recriar o cenário QA em base local dedicada, com confirmação explícita.
- O seeder deve ser idempotente: executar duas vezes resulta no mesmo conjunto de fixtures e nos mesmos valores.

## Interface esperada

Comandos de desenvolvimento:

```bash
php artisan qa:reset --dry-run
php artisan qa:reset --force
```

O comando deve mostrar o ambiente, o utilizador QA, contagens por entidade e uma mensagem de conclusão. Deve disponibilizar também uma opção de validação sem escrita, se apropriado.

## Dados-base do cenário

Utilizador QA:
- Nome: Orbe QA
- E-mail: test@example.com
- Moeda: EUR

Contas:
- QA — Conta Banco: saldo inicial de 1.200,00 €
- QA — Conta Dinheiro: saldo inicial de 300,00 €
- QA — Conta Encerrada: saldo inicial de 500,00 €, estado CLOSED

Categorias:
- Alimentação, Transportes, Habitação, Lazer
- Salário, Investimentos, Outros rendimentos
- Categoria arquivada para validar filtros

Cartões:
- QA — Cartão Crédito: limite 2.000 €, fecho dia 30, vencimento dia 10
- QA — Cartão Secundário: limite 1.000 €, fecho dia 15, vencimento dia 25

## Cenários financeiros a cobrir

- Receita realizada e receita pendente
- Despesa realizada, pendente e vencida
- Transferência realizada entre contas
- Compra de cartão a pronto
- Compra parcelada, com prestações em diferentes faturas
- Fatura aberta, fechada, futura e vencida
- Pagamento parcial e pagamento total de fatura
- Confirmação de movimento pendente
- Operação cancelada/revertida, conforme suportado pelo domínio
- Datas no limite de fecho do cartão e primeiro dia após fecho
- Paginação com mais registos do que o tamanho de página
- Períodos anteriores, mês atual e meses futuros
- Centavos e arredondamento de prestações sem perda ou criação de valor

Usar datas relativas à data de execução para os cenários atuais, e datas fixas somente para fixtures históricas explicitamente nomeadas. Evitar misturar um calendário fixo de 2026/2027 com cenários correntes sem documentação.

## Oráculo de resultados esperados

Criar uma fonte versionada de resultados esperados, separada dos serviços de leitura que estão sendo testados. Não calcular o esperado chamando os mesmos serviços de produção.

Validar pelo menos:

### Dashboard
- Saldo disponível consolidado
- Totais realizados de receitas e despesas do período
- Últimos movimentos, ordenação e paginação

### Movimentos
- Totais por estado e natureza
- Inclusão das compras e prestações conforme regra aprovada
- Confirmação altera estado e saldo uma única vez
- Filtros de mês, ano, categoria e estado

### Contas
- Saldo inicial + entradas realizadas − saídas realizadas
- Transferência reduz a origem e aumenta o destino pelo mesmo valor
- Conta encerrada não recebe novos lançamentos

### Cartões e faturas
- Compras alocadas à fatura correta pelo dia de fecho
- Total da fatura, valor pago e saldo em aberto
- Limite disponível coerente com compras e pagamentos
- Pagamento reduz a conta bancária e a obrigação, sem duplicar despesa

### Rota Financeira
- Saldo projetado = saldo projetado anterior + entradas planeadas − saídas planeadas
- Considerar saldos das contas elegíveis, excluindo cartões de crédito
- Operações realizadas não permanecem como projeções pendentes
- Paginação/visualização não altera o saldo acumulado
- Projeção de até 24 meses e navegação de volta a hoje

### Relatórios
- Totais de receitas/despesas realizados por período e categoria
- Transferências não classificadas como receita ou despesa
- Consistência com Movimentos e com as regras de competência das compras parceladas

## Testes obrigatórios

- Teste de segurança: bloqueio em produção.
- Teste de dry-run: nenhuma escrita.
- Teste de isolamento: dados de outro utilizador permanecem intactos.
- Teste de idempotência: segunda execução não duplica fixtures.
- Teste de integridade: sem entradas órfãs, allocations duplicadas ou saldo inconsistente.
- Testes de API/read models para cada módulo.
- Teste de reconciliação entre Dashboard, Contas, Cartões, Rota e Relatórios.

## Checklist de QA manual

- [ ] Executar dry-run e conferir escopo.
- [ ] Executar reset somente em banco local/QA.
- [ ] Login com test@example.com.
- [ ] Conferir Dashboard.
- [ ] Conferir Movimentos e filtros de períodos.
- [ ] Conferir Contas e transferências.
- [ ] Conferir Cartões, faturas e pagamentos.
- [ ] Conferir Rota Financeira em desktop e mobile.
- [ ] Conferir Relatórios.
- [ ] Confirmar que os valores esperados coincidem.
- [ ] Executar reset novamente e verificar ausência de duplicados.
