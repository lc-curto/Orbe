# Reset QA financeiro do Orbe

## Objetivo e escopo

Ainda não existem utilizadores reais neste ambiente. O reset QA deve, por isso, eliminar **todos os utilizadores e todos os dados de aplicação** da base local/de teste e recriar apenas o utilizador de QA e os fixtures controlados.

Este reset é global na base selecionada. Não o execute numa base partilhada nem em qualquer ambiente com dados que devam ser preservados.

## Segurança

- O comando só funciona com `APP_ENV=local` ou `APP_ENV=testing`; outros ambientes são recusados.
- A execução efetiva exige `--force` e confirmação interativa.
- `--dry-run` não escreve nem apaga dados; lista as tabelas que seriam limpas.
- O reset preserva a estrutura e a tabela `migrations`; não executa migrations nem `migrate:fresh`.
- As verificações de foreign keys são desativadas temporariamente durante a limpeza e reativadas em seguida.
- O comando suporta MySQL e SQLite. Outros drivers são recusados.
- Depois do seed, valida que existe exatamente um utilizador: `test@example.com`.
- O reset deve ser executado apenas numa base local descartável.

## Comandos

Na pasta `backend`:

```bash
php artisan qa:reset --dry-run
php artisan qa:reset --force
```

O segundo comando pede confirmação. A password criada pelos seeders QA é `password` (somente para ambiente local/teste).

## Dados recriados pelos seeders QA existentes

Utilizador:
- Nome: Orbe QA
- E-mail: test@example.com

Contas:
- QA — Conta Banco: saldo inicial de 1.200,00 €
- QA — Conta Dinheiro: sem saldo inicial definido pelo seeder atual
- QA — Conta Encerrada: conta CLOSED, sem saldo inicial definido pelo seeder atual

Categorias:
- QA — Alimentação, Transportes, Habitação, Lazer
- QA — Salário, Investimentos, Outros rendimentos
- QA — Categoria arquivada

Movimentos realizados criados pelo seeder financeiro:
- Saldo inicial banco: +1.200,00 €
- Salário recebido: +1.800,00 € (data: 15 dias antes da execução)
- Combustível pago: −45,00 € (data: 3 dias antes da execução)

Saldo esperado da conta banco após o seed financeiro: **2.955,00 €**.

Movimentos pendentes:
- Despesa para confirmar: 25,00 € (planeada para hoje)
- Rendimento para confirmar: 75,00 € (planeado para hoje)
- Supermercado vencido: 100,00 € (planeado para ontem)
- Renda futura: 850,00 € (planeada para daqui a 5 dias)
- Salário previsto: 2.200,00 € (planeado para daqui a 10 dias)

Projeções fixas:
- Janeiro 2027: salário 2.200 €, renda 850 €, supermercado 120 €
- Fevereiro 2027: salário 2.200 €, renda 850 €, supermercado 145 €
- Março 2027: salário 2.200 €, renda 850 €, supermercado 160 €

Cartões e faturas:
- QA — Cartão Crédito: limite 2.000 €, fecho dia 30, vencimento dia 10; cria a fatura aberta do ciclo atual.
- QA — Cartão Fatura Outubro: fatura fechada de outubro de 2026 com compra de 100,00 € e vencimento em 10/11/2026, para testar pagamento.
- Os seeders atuais não definem uma compra de cartão na fatura aberta nem um cartão secundário.

## Oráculo inicial por página

Estes valores correspondem aos seeders QA atuais. Datas relativas são recalculadas na execução.

### Dashboard
- Saldo total das contas: 2.955,00 € (antes de qualquer ação manual de QA).
- Movimentos realizados recentes: saldo inicial + salário + combustível, sujeitos ao intervalo de datas e ordenação da interface.
- Pendências: 25,00 € de despesa, 75,00 € de rendimento, 100,00 € vencidos, 850,00 € de renda futura e 2.200,00 € de salário futuro.

### Movimentos
- 3 operações financeiras realizadas no seeder financeiro (saldo inicial, salário, combustível).
- 5 operações pendentes de curto prazo e mais 9 operações pendentes fixas de janeiro a março de 2027.
- A compra de 100,00 € do cartão está associada à fatura fechada de outubro e não reduz o saldo da conta banco.
- Confirmação de despesa/rendimento pendente deve criar o efeito uma única vez; execute novamente o reset para restaurar o estado inicial.

### Contas
- QA — Conta Banco: 2.955,00 €.
- QA — Conta Dinheiro: 0,00 €.
- QA — Conta Encerrada: 0,00 € e estado CLOSED.

### Cartões
- Cartão Crédito: limite 2.000,00 €, fatura aberta sem compra QA predefinida.
- Cartão Fatura Outubro: fatura fechada com 100,00 € em aberto antes do pagamento.
- O pagamento da fatura deve reduzir a conta selecionada e liquidar a obrigação, sem contabilizar novamente a compra como despesa.

### Rota Financeira
- Projeção inicial parte do saldo agregado das contas: 2.955,00 €.
- Deve incluir as operações pendentes nas datas planeadas e não incluir novamente as operações realizadas.
- Janeiro, fevereiro e março de 2027 têm os valores de entradas/saídas indicados acima.

### Relatórios
- Outubro de 2026: a compra QA de cartão de 100,00 € deve aparecer como despesa em 15/10, na categoria `QA — Fatura cartão` (a categoria escolhida no registo da compra).
- A compra de cartão é contabilizada pelo valor total uma única vez na data da compra, mesmo quando parcelada; as prestações não devem voltar a somar o valor no relatório.
- O pagamento da fatura (`INVOICE_PAYMENT`) liquida a obrigação e não deve gerar uma segunda despesa no relatório.
- No mês em que ocorre o salário: receita realizada de 1.800,00 €.
- No mês em que ocorre o combustível: despesa realizada de 45,00 €.
- Saldo inicial de 1.200,00 € é operação de abertura, não receita operacional.
- Os relatórios permitem selecionar meses até ao mês atual. Meses posteriores ficam bloqueados e devem apresentar explicação ao utilizador.

## Limitações conhecidas do cenário atual

Os seeders existentes ainda não cobrem todos os cenários listados no roadmap (transferências, parcelamentos, pagamento parcial, múltiplas faturas e volume de paginação). Não considerar esses mecanismos validados apenas por este reset. A expansão dos fixtures deve ser feita em etapas, com resultados esperados próprios.

## Checklist de execução e QA

- [ ] Confirmar que a base é local/teste e descartável.
- [ ] Executar `php artisan qa:reset --dry-run` e conferir as tabelas listadas.
- [ ] Executar `php artisan qa:reset --force` e confirmar a operação.
- [ ] Verificar que existe apenas `test@example.com`.
- [ ] Login com `test@example.com` / `password`.
- [ ] Conferir saldo banco de 2.955,00 € antes de ações manuais.
- [ ] Conferir Dashboard, Movimentos, Contas, Cartões, Rota Financeira e Relatórios.
- [ ] Executar reset uma segunda vez e confirmar que não duplica fixtures.

## Ajuda contextual nas páginas

A ajuda contextual segue a referência da Rota Financeira: explica o propósito, como interpretar os indicadores e os estados, e as regras que podem causar dúvidas, em secções curtas.

### Dashboard

- **Saldo disponível:** soma dos saldos atuais das contas ativas; cartões de crédito não são saldo de conta.
- **Ganhos / Gastos:** valores do mês selecionado.
- **Gastos por categoria:** distribuição das despesas do mês.
- **Cartões:** valor em aberto da fatura em destaque.
- **Últimos movimentos:** atividade recente para consulta rápida; a lista completa e os filtros estão em Movimentos.
- **Estados:** pendente aguarda confirmação; pago/realizado já foi registado.

### Movimentos

- **Ganhos / Gastos:** totais do mês selecionado.
- **Resultado:** ganhos menos gastos; não é o saldo da conta.
- **Pesquisa e filtros:** descrição, estado, tipo, conta e categoria.
- **Paginação:** 25 movimentos por página.
- **Programações:** consulta de recorrências e ocorrências.
- **Estados dos movimentos:** pendente (por confirmar), realizado (registado) e cancelado (anulado).
- **Estados das programações:** ativa (gera ocorrências), pausada (suspensa) e terminada (não gera novas ocorrências).
- **Cartões:** compras são apresentadas no contexto da fatura/mês correspondente; pagar a fatura liquida a obrigação e não é uma nova compra.

### Relatórios

- **Evolução do mês:** receitas e despesas realizadas por dia, na data efetiva; inclui consulta dos valores diários.
- **Despesas por categoria:** até cinco categorias com maior despesa e respetiva percentagem do total.
- **Resumo do mês:** receitas realizadas menos despesas realizadas; é o resultado do período, não o saldo da conta.
- **Incluído:** rendimentos realizados, despesas realizadas e compras no cartão.
- **Compras no cartão:** usam a categoria escolhida no registo e são contabilizadas uma vez pelo valor total na data da compra.
- **Excluído:** pendentes, transferências, saldo inicial de conta e pagamento da fatura (para não duplicar a compra).
- **Período:** meses anteriores e mês atual; meses futuros ficam bloqueados até começarem.

A janela usa o controlo i já existente no PageHeader. É acessível por teclado, fecha com Escape, pelo botão ou ao clicar fora; o foco regressa ao controlo que a abriu.