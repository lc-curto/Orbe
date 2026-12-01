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
- Saldo inicial banco: +1.200,00 € (data: 01/10/2026, antes dos movimentos históricos QA)
- Salário recebido: +1.800,00 € (data: 15 dias antes da execução)
- Combustível pago: −45,00 € (data: 3 dias antes da execução)
- Trabalho extra outubro: +300,00 € (07/10/2026)
- Restaurante outubro: −65,00 € (12/10/2026)
- Supermercado novembro: −110,00 € (04/11/2026)
- Lazer novembro: −40,00 € (21/11/2026)

Saldo esperado da conta banco após o seed financeiro: **3.040,00 €**. Os movimentos adicionais de volume são pares de receita/despesa com o mesmo valor, pelo que não alteram o saldo líquido.

Movimentos pendentes:
- Despesa para confirmar: 25,00 € (planeada para hoje)
- Rendimento para confirmar: 75,00 € (planeado para hoje)
- Supermercado vencido: 100,00 € (planeado para ontem)
- Renda futura: 850,00 € (planeada para daqui a 5 dias)
- Salário previsto: 2.200,00 € (planeado para daqui a 10 dias)

Movimentos pendentes fixos entre outubro de 2026 e janeiro de 2027:
- Outubro: renda 820 € e compras 95 € (pendências vencidas no reset atual)
- Novembro: salário previsto 1.900 € e contas 135 € (pendências vencidas no reset atual)
- Dezembro: renda 850 €, salário 2.200 € e supermercado 175 €, além de rendimento extra 450 €
- Janeiro: renda 850 €, salário 2.200 € e supermercado 120 €, além de contas 135 €, rendimento extra 450 € e lazer 70 €

Projeções fixas adicionais:
- Fevereiro 2027: salário 2.200 €, renda 850 €, supermercado 145 €
- Março 2027: salário 2.200 €, renda 850 €, supermercado 160 €

Volume determinístico para paginação (operações):
- Outubro 2026: 30 operações realizadas de baixo valor (15 pares receita/despesa).
- Novembro 2026: 30 operações realizadas de baixo valor (15 pares receita/despesa).
- Dezembro 2026: 30 operações realizadas de baixo valor (15 pares receita/despesa) e 30 pendentes.
- Janeiro 2027: 30 operações pendentes.
- Os valores unitários do volume ficam entre 1 € e 9 €; os pares realizados têm impacto líquido zero no saldo.
- Total de volume adicionado: 150 operações, distribuídas por meses e estados.

Cartões e faturas:
- QA — Cartão Crédito: limite 2.000 €, fecho dia 30, vencimento dia 10; cria a fatura aberta do ciclo atual.
- A fatura aberta recebe 60 compras únicas de 1,50 € cada, totalizando 90 € e 60 alocações para testar paginação.
- O seeder também cria uma compra parcelada de 90,00 € em 3 prestações de 30,00 €, alocadas à fatura atual e às duas faturas mensais seguintes.
- A compra parcelada deve aparecer nos Movimentos como uma operação, com o valor da prestação do ciclo selecionado e a indicação 1/3, 2/3 ou 3/3.
- Com 25 itens por página, as 60 compras únicas ocupam 3 páginas (25 + 25 + 10), navegáveis por “Anterior” e “Próxima” com indicador de página. A compra parcelada é fixture adicional e não deve alterar a contagem de 60 itens.
- QA — Cartão Fatura Outubro: fatura fechada de outubro de 2026 com compra de 100,00 € e vencimento em 10/11/2026, para testar pagamento.

## Oráculo inicial por página

Estes valores correspondem aos seeders QA atuais. O conjunto contém movimentos fixos de outubro de 2026 a janeiro de 2027; as datas do saldo inicial, salário, combustível e pendências de confirmação são relativas à execução.

### Dashboard
- Saldo total das contas: 3.040,00 € (antes de qualquer ação manual de QA).
- Últimos movimentos: apenas operações realizadas com data não futura; compras no cartão são identificadas por “Cartão”, sem badge de estado. O Dashboard não permite ações de lançamento/confirmar.
- Pendências: 25,00 € de despesa, 75,00 € de rendimento, 100,00 € vencidos, 850,00 € de renda futura e 2.200,00 € de salário futuro.

### Movimentos
- Mais de 25 operações por mês entre outubro de 2026 e janeiro de 2027, para exercitar paginação com filtro mensal.
- 30 operações realizadas em outubro, 30 em novembro e 30 em dezembro; os 15 pares por mês têm receita e despesa de igual valor.
- 30 operações pendentes de volume em dezembro e 30 em janeiro, além das pendências fixas de confirmação e projeção.
- O seed QA completo cria aproximadamente 240 operações, incluindo compras de cartão; a quantidade exata também inclui fixtures relativas e compras da fatura fechada de outubro.
- A compra de 100,00 € do cartão está associada à fatura fechada de outubro e não reduz o saldo da conta banco.
- Confirmação de despesa/rendimento pendente deve criar o efeito uma única vez; execute novamente o reset para restaurar o estado inicial.

### Contas
- QA — Conta Banco: 3.040,00 €.
- QA — Conta Dinheiro: 0,00 €.
- QA — Conta Encerrada: 0,00 € e estado CLOSED.

### Cartões
- Cartão Crédito: limite 2.000,00 €, fatura aberta com 60 compras únicas de 1,50 € (total 90,00 €) e uma compra parcelada de 90,00 € (3 × 30,00 €) que atravessa três ciclos. Validar 3 páginas para os 60 itens de paginação e a compra parcelada como `Parcela 1/3` no ciclo atual, `2/3` no próximo e `3/3` no seguinte.
- Cartão Fatura Outubro: fatura fechada com 100,00 € em aberto antes do pagamento.
- O pagamento da fatura deve reduzir a conta selecionada e liquidar a obrigação, sem contabilizar novamente a compra como despesa.

### Rota Financeira
- Projeção inicial parte do saldo agregado das contas: 3.040,00 €.
- Deve incluir as operações pendentes nas datas planeadas e não incluir novamente as operações realizadas.
- Janeiro, fevereiro e março de 2027 têm os valores de entradas/saídas indicados acima.

### Relatórios
- Outubro de 2026: a compra QA de cartão de 100,00 € deve aparecer como despesa em 15/10, na categoria `QA — Fatura cartão` (a categoria escolhida no registo da compra).
- A compra de cartão é contabilizada pelo valor total uma única vez na data da compra, mesmo quando parcelada; as prestações não devem voltar a somar o valor no relatório.
- O pagamento da fatura (`INVOICE_PAYMENT`) liquida a obrigação e não deve gerar uma segunda despesa no relatório.
- Outubro de 2026: receita realizada adicional de 300,00 € e despesa realizada de 65,00 €, além da compra de cartão de 100,00 €.
- Novembro de 2026: salário realizado de 1.800,00 €, despesas realizadas de 45,00 € de combustível, 110,00 € de supermercado e 40,00 € de lazer.
- O salário e o combustível relativos à execução mudam de data conforme o dia em que o reset é executado.
- Saldo inicial de 1.200,00 € é operação de abertura, não receita operacional; o seeder coloca-a em 01/10/2026, antes do período de movimentos históricos para evitar um salto artificial entre meses.
- Os relatórios permitem selecionar meses até ao mês atual. Meses posteriores ficam bloqueados e devem apresentar explicação ao utilizador.

## Limitações conhecidas do cenário atual

Este seed cobre volume de paginação para Movimentos/Relatórios, 60 compras únicas na fatura aberta (3 páginas a 25 itens) e uma compra parcelada em 3 ciclos. Ainda não substitui QA específico de transferências, pagamento parcial, reversão, múltiplas compras parceladas, última página vazia/inválida ou volumes extremos. A paginação deve ser validada também com filtros e ordenação.

## Checklist de execução e QA

## Regressões de Movimentos e compras parceladas

- [ ] Ao avançar/retroceder o mês estando na página 2+, Movimentos reinicia na página 1.
- [ ] Ao trocar filtros (estado, tipo, conta, categoria ou pesquisa) estando em página 2+, a lista volta à página 1; retornar a um mês/filtro anterior não restaura a página antiga.
- [ ] Combinar estado + tipo + conta + categoria retorna somente operações que satisfazem todos os critérios.
- [ ] Filtrar "Compras no cartão" no mês de uma fatura mostra a compra parcelada de QA e o valor da prestação daquele ciclo (30,00 €), não o valor total (90,00 €).
- [ ] A compra parcelada mostra 1/3 no ciclo atual, 2/3 no mês seguinte e 3/3 no terceiro ciclo, agrupada no mês da fatura.
- [ ] Avançar os meses mostra cada alocação uma vez; Todos e filtros específicos não duplicam compra nem pagamento de fatura.
- [ ] O Dashboard identifica a prestação do mês usando as mesmas alocações e mantém apenas os 4 movimentos recentes definidos.


- [ ] Confirmar que a base é local/teste e descartável.
- [ ] Executar `php artisan qa:reset --dry-run` e conferir as tabelas listadas.
- [ ] Executar `php artisan qa:reset --force` e confirmar a operação.
- [ ] Verificar que existe apenas `test@example.com`.
- [ ] Login com `test@example.com` / `password`.
- [ ] Conferir saldo banco de 3.040,00 € antes de ações manuais.
- [ ] Em Movimentos, validar outubro, novembro, dezembro e janeiro; cada mês deve ter mais de 25 registos e permitir avançar/voltar entre páginas sem duplicados ou omissões.
- [ ] Em Relatórios, conferir outubro, novembro e dezembro; validar totais com todas as páginas carregadas.
- [ ] Em Cartões/Faturas, conferir 60 itens na fatura QA aberta, total de 90,00 €, 3 páginas (25 + 25 + 10), navegação Anterior/Próxima, última página com 10 itens e sem duplicados/omissões.
- [ ] No Dashboard, confirmar que “Últimos movimentos” mostra apenas operações realizadas com data não futura; compras no cartão exibem “Cartão” sem badge de estado.
- [ ] No Dashboard, confirmar que não há botão flutuante de criação nem ações de confirmar/editar nos movimentos.
- [ ] Conferir Dashboard, Movimentos, Contas, Cartões, Rota Financeira e Relatórios.
- [ ] Executar reset uma segunda vez e confirmar que não duplica fixtures.

## Ajuda contextual nas páginas

A ajuda é curta, visual e organizada com símbolos coloridos. Explica apenas os principais números e ações de cada página.

- **Dashboard:** mostra sempre o mês atual. Saldo disponível = saldo atual das contas ativas; ganhos = entradas realizadas no mês atual; gastos = saídas realizadas no mês atual, incluindo compras no cartão. Categorias mostram onde gastou; cartões mostram o valor em aberto da fatura.
- **Movimentos:** ganhos e gastos do mês escolhido; resultado = ganhos menos gastos (não é saldo). Pesquisa e filtros ajudam a localizar registos. Pendente aguarda confirmação; realizado foi registado; cancelado foi anulado. Programações podem estar ativas, pausadas ou terminadas.
- **Cartões:** a compra é um gasto na categoria escolhida; pagar a fatura liquida a dívida e não cria uma nova despesa.
- **Relatórios:** evolução diária, até cinco categorias principais e resultado do período. Inclui receitas, despesas e compras no cartão na data e categoria da compra; exclui pendentes, transferências, saldo inicial e pagamento da fatura. Só permite meses anteriores e o mês atual.

O diálogo reutiliza o i de PageHeader, com foco acessível, fecho por Escape, botão ou clique fora.

## Rota Financeira — detalhe diário (adicionado em 2026-12-01)

- [ ] No mesmo dia, Todos mostra as operações que também aparecem em Receitas e inclui despesas/transferências aplicáveis; não pode mostrar vazio se um filtro específico contém operações desse dia.
- [ ] Ajustes mostra o saldo inicial de conta, sem badge de receita/despesa e sem alterar os totais de ganhos/gastos. Ajuste manual de saldo continua fora desta PR até existir endpoint rastreável.
- [ ] Criar conta com saldo inicial na data de hoje: saldo projetado de hoje reflete o saldo inicial; detalhe do dia explica a alteração.
- [ ] Confirmar continuidade: saldo final de ontem é a base de hoje; entradas/saídas planeadas de hoje são aplicadas uma vez.
- [ ] Fatura com 60 prestações/itens: navegação Anterior/Próxima, 25 + 25 + 10, total de 90 €, sem duplicados nem itens em falta.
- [ ] Nenhuma operação REALIZED dos seeders tem data efetiva futura.
- [ ] Filtros em 320 px, 375 px, tablet e desktop; claro/escuro; sem overflow horizontal nem sobreposição com a bottom bar.
