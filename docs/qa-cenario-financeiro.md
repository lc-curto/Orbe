> **Padrão de execução:** este cenário deve seguir o [Padrão de QA guiado do Orbe](./qa-padrao.md), aplicável a todas as funcionalidades e PRs. Apresentar um cenário de cada vez e só avançar após validação.

# Cenário financeiro mensal de QA

O cenário de QA usa o utilizador `test@example.com` (password local: `password`) e dados em euros, com datas relativas ao mês de execução.

## Reset completo

**Atenção:** o comando elimina todas as tabelas da base de dados configurada e volta a executar as migrations. Só funciona em `local` ou `testing` e exige confirmação explícita.

Na pasta `backend`, confirma primeiro o ficheiro `.env` e a ligação de base de dados. Depois executa:

```bash
php artisan qa:reset --dry-run
php artisan qa:reset --force
```

Não executar contra uma base partilhada, staging ou produção.

## Dados incluídos

- Contas: conta à ordem, dinheiro, poupança e uma conta encerrada.
- Saldos iniciais de 1.450 €, 80 € e 2.000 €.
- Categorias correntes: habitação, serviços, telecomunicações, supermercado, restauração, transportes, saúde, lazer, compras, salário e trabalho extra.
- Rendimentos e despesas realizados distribuídos ao longo do mês.
- Operações pendentes, vencidas e futuras, sem lançamentos financeiros prematuros.
- Transferência realizada entre conta à ordem e poupança.
- Cartão com limite de 2.000 €, compras a pronto e compras parceladas em 3 e 6 prestações.
- Compra de ciclo anterior e pagamento da respetiva fatura.
- Devolução parcial de compra creditada numa conta.

As compras, transferências, devoluções e pagamentos de faturas são criados através dos serviços de domínio do Orbe. O cenário é reconstruído do zero para evitar acumulação de fixtures.

## Credenciais

- Email: `test@example.com`
- Password: `password`

Estas credenciais destinam-se exclusivamente ao ambiente local de QA.


## Anulação de devolução (PR #28)

- Registar uma devolução efetiva numa compra com cartão.
- No movimento da devolução, abrir o menu de ações e escolher **Anular devolução**.
- Confirmar que o crédito é desfeito, a compra original permanece e a devolução deixa de aparecer na listagem financeira.
- Confirmar que a fatura ou conta recupera o valor anterior.
- Confirmar que uma devolução aplicada à fatura não pode ser anulada depois de o crédito ter sido utilizado num pagamento posterior.
- Para REDUCED/CANCELLED, confirmar que as prestações ajustadas continuam por liquidar; se alguma já tiver sido paga, a anulação deve ser recusada.
- A anulação mantém o registo técnico e não apaga fisicamente a operação original.


## Devolução com ajuste automático de prestações — PR #28

### Cancelamento automático com redução parcial
- Criar uma compra de 300,00 € em 3 prestações de 100,00 €.
- Registar uma devolução efetiva de 250,00 € e selecionar «Foram canceladas».
- Confirmar que o Orbe não pede a quantidade de prestações.
- Confirmar na simulação: primeira prestação cancelada (100,00 €), segunda cancelada (100,00 €) e terceira reduzida de 100,00 € para 50,00 €.
- Confirmar a operação e verificar que a soma dos ajustes é exatamente 250,00 €.
- Confirmar que as prestações originais e o histórico permanecem preservados.

### Redução equilibrada
- Criar uma compra de 90,00 € em 3 prestações de 30,00 €.
- Registar uma devolução de 10,01 € e selecionar «Foram reduzidas».
- Confirmar distribuição automática de 3,34 €, 3,34 € e 3,33 €.
- Confirmar que os novos valores são 26,66 €, 26,66 € e 26,67 €.
- Confirmar que a soma das reduções é exatamente 10,01 €.

### Elegibilidade e proteção de histórico
- Repetir com uma prestação futura parcialmente paga: essa prestação não pode ser alterada.
- Repetir com devoluções anteriores: o novo ajuste considera apenas o saldo ainda ajustável.
- Tentar devolver valor superior ao total das prestações elegíveis: a operação deve ser bloqueada sem criar devolução ou lançamentos.
- Repetir o mesmo pedido idempotente: não pode duplicar operação nem ajuste.
- Confirmar valores atualizados em Faturas, Movimentos e detalhes da compra.

## Saldo inicial de cartão e compras reconstruídas — PR #31

### Distribuição financeira sem reconstrução

- Criar um cartão com saldo inicial positivo e distribuir o total por duas ou mais faturas, incluindo ciclos futuros.
- Confirmar que a soma das distribuições é exatamente igual ao saldo declarado.
- Tentar distribuir um cêntimo a menos e um cêntimo a mais; ambos os casos devem ser rejeitados sem persistência parcial.
- Confirmar que faturas intermédias necessárias são criadas mesmo quando não recebem distribuição.

### Reconstrução de compra parcelada

- Na criação/edição do cartão, reconstruir uma compra parcelada cuja prestação atual esteja numa fatura distribuída e existam prestações futuras.
- Confirmar que o plano é único e que cada prestação atual/futura fica associada ao ciclo correto.
- Confirmar que prestações anteriores à posição atual permanecem apenas históricas: não aparecem como movimentos operacionais e não provocam criação de faturas históricas.
- Reconstruir mais de uma compra na mesma fatura e confirmar que a soma dos valores em dívida identificados não ultrapassa a distribuição dessa fatura.
- Tentar ultrapassar o limite por fatura; a operação deve ser rejeitada integralmente, sem alterar cartão, distribuição ou reconstruções existentes.
- Confirmar valores e associações depois de editar os dados do cartão, preservando pagamentos e mínimos protegidos.

### Movimentos e não duplicação financeira

- Consultar GET /api/operations/page e confirmar que a operação de abertura devolve reconstructed_items quando aplicável e coleção vazia quando não existem itens.
- Confirmar que os itens são apresentados como proveniência da dívida inicial, sem ações de CRUD ou pagamento de compra normal.
- Confirmar que os itens internos não aumentam a contagem/paginação de operações.
- Comparar antes/depois os KPIs de Movimentos, Dashboard, Relatórios e saldo das contas: a reconstrução, por si só, não altera nenhum total financeiro.
- Consultar a Rota Financeira e confirmar que a obrigação da fatura é considerada uma única vez; as prestações reconstruídas não são adicionadas novamente.
- Confirmar que os valores agregados de dívida continuam a derivar das distribuições/lançamentos financeiros, não da soma dos itens reconstruídos.

### Integridade e regressão

- Repetir a submissão idempotente e confirmar ausência de planos, associações ou obrigações duplicadas.
- Confirmar isolamento entre utilizadores e rejeição de IDs de cartões/faturas de outro utilizador.
- Confirmar atomicidade: falha numa prestação ou associação não deixa reconstrução parcial.
- Executar testes backend, Web CI e PR Quality Gate aplicáveis; QA manual funcional deve cobrir desktop e mobile. Registar separadamente resultados de CI e aprovação manual.


# QA — previsões vencidas e integridade de saldos (F-01)

## Preparação

Usar uma base local de QA e criar saldo efetivo inicial conhecido, uma despesa pendente vencida, uma receita pendente vencida, uma despesa pendente para hoje, uma despesa pendente futura e uma fatura de cartão com saldo em aberto e vencimento passado.

## Verificações obrigatórias

- [ ] Consultar a Rota em datas anteriores e confirmar que os saldos históricos consideram apenas lançamentos realizados; pendências vencidas não alteram nenhum dia passado.
- [ ] Confirmar que os totais diários/mensais de entradas e saídas não incluem previsões vencidas.
- [ ] Confirmar que o saldo projetado de hoje parte do saldo efetivo e inclui apenas previsões com data de hoje; vencidos são apresentados separadamente.
- [ ] Confirmar que previsões futuras continuam a afetar os respetivos dias e o saldo projetado acumulado.
- [ ] Confirmar que operações e recorrências vencidas aparecem com indicação explícita no detalhe da data original; dias com vencidos têm indicador acessível na tabela.
- [ ] Confirmar que faturas vencidas aparecem identificadas como vencidas e continuam a ser geridas em Cartões/Faturas.
- [ ] Editar uma previsão vencida para uma data futura e confirmar que desaparece da data anterior e só afeta a nova data.
- [ ] Confirmar uma operação pendente como realizada; verificar exatamente um lançamento na data efetiva, sem duplicação com a previsão.
- [ ] Cancelar uma previsão pendente comum; verificar estado `CANCELLED`, preservação da data e dos dados originais e ausência de efeito em saldos.
- [ ] Tentar cancelar uma operação realizada, uma prestação, uma operação com lançamento e uma operação de outro utilizador; todas devem ser rejeitadas sem alterações.
- [ ] Atualizar a Rota e confirmar que operações canceladas deixam de aparecer no fluxo projetado e no resumo de vencidos.
- [ ] Repetir em desktop/mobile e nos temas claro/escuro.

## Critério de aprovação

Não pode existir diferença entre saldo efetivo, histórico realizado e projeção causada pela simples passagem do tempo. Uma previsão vencida nunca pode ser tratada como pagamento/recebimento ocorrido. Confirmação, edição ou cancelamento atualiza o read model sem duplicação nem perda de histórico.

---

# QA guiado — recorrências e projeção na Rota (PR #33)

**Fase 1 de 3**

## Cenário 1 — criar programação e confirmar projeção sem efeitos efetivos

**Objetivo:** confirmar que a criação de uma programação gera a primeira ocorrência pendente e que a Rota projeta a série sem criar operações, lançamentos ou alterar o saldo efetivo.

### Valores a inserir

- Descrição: QA · Despesa recorrente
- Valor: 40,00 €
- Natureza: Gasto
- Categoria: uma categoria ativa de despesa
- Periodicidade: Mensal
- Primeira ocorrência: data de hoje + 7 dias
- Data de fim: data da primeira ocorrência + 2 meses
- Conta: não selecionar; o destino só é pedido na materialização.

### Dados do cenário

| Campo | Valor |
|---|---|
| Utilizador | test@example.com |
| Programação | Nova, estado ACTIVE |
| Valor por ocorrência | 40,00 € |
| Número esperado de ocorrências | 3 |
| Estado inicial das ocorrências | PENDING |

### Checklist de execução

**Execução — 0/8**

- [ ] Abrir Movimentos → Programações e iniciar Novo gasto.
- [ ] Ativar Programar recorrência.
- [ ] Introduzir descrição, valor, categoria, periodicidade mensal, primeira ocorrência e data de fim.
- [ ] Confirmar que não é apresentado campo de conta/cartão para a programação pendente.
- [ ] Guardar a programação.
- [ ] Confirmar que a programação aparece uma única vez com estado Ativa.
- [ ] Abrir Rota Financeira e consultar os três dias de ocorrência na janela apresentada.
- [ ] Consultar novamente a Rota e confirmar que a leitura não cria novas ocorrências persistidas, operações ou lançamentos.

### Resultado esperado

| Verificação | Esperado |
|---|---|
| Programações criadas | 1 |
| Ocorrências pendentes no calendário | 3 |
| Valor em cada ocorrência | 40,00 € |
| Total projetado | 120,00 € |
| Operações criadas pela programação | 0 |
| Lançamentos financeiros criados | 0 |
| Alteração do saldo efetivo | 0,00 € |

**Atenção:** as ocorrências afetam apenas a Rota Financeira. Não podem aparecer como despesas realizadas em Movimentos, Dashboard ou Relatórios, nem alterar o saldo das Contas.

### Critérios de aprovação

- [ ] A programação é criada uma única vez.
- [ ] A Rota apresenta as três ocorrências nas datas corretas e soma 120,00 €.
- [ ] A leitura da Rota não persiste ocorrências nem cria operações/lançamentos.
- [ ] O saldo efetivo das contas permanece inalterado.

### Evidências para validação

Captura da programação criada, captura dos três dias na Rota e consulta do estado/contagens de recurrence_schedules, recurrence_occurrences, operations e financial_entries antes/depois da leitura da Rota.

**Gate:** aguardar aprovação deste cenário antes de avançar.

---

**Fase 2 de 3**

## Cenário 2 — editar uma ocorrência, editar esta e as seguintes e cancelar uma ocorrência

**Objetivo:** confirmar que as alterações respeitam o âmbito escolhido, preservam o histórico e não terminam a programação.

### Valores a inserir

- Valor inicial da programação: 40,00 €
- Edição individual: 50,00 €
- Edição da selecionada e seguintes: 60,00 €
- Descrição: manter QA · Despesa recorrente
- Categoria: selecionar outra categoria ativa de despesa na edição em sequência.

### Dados do cenário

| Campo | Valor |
|---|---|
| Programação | Criada no Cenário 1 |
| Ocorrências | 3, todas pendentes e futuras |
| Ocorrência 1 | 40,00 € |
| Ocorrência 2 | 40,00 € |
| Ocorrência 3 | 40,00 € |

### Checklist de execução

**Execução — 0/8**

- [ ] Abrir a programação e carregar as ocorrências.
- [ ] Na ocorrência 2, escolher Editar esta, alterar o valor para 50,00 € e guardar.
- [ ] Confirmar que a ocorrência 1 continua em 40,00 € e a ocorrência 3 continua em 40,00 €.
- [ ] Na ocorrência 2, escolher Esta e seguintes, alterar o valor para 60,00 € e selecionar outra categoria ativa.
- [ ] Confirmar que a ocorrência 1 permanece em 40,00 € e as ocorrências 2 e 3 passam a 60,00 €.
- [ ] Cancelar apenas a ocorrência 3.
- [ ] Confirmar que a programação permanece Ativa e que as ocorrências 1 e 2 permanecem pendentes.
- [ ] Consultar a Rota e confirmar que a ocorrência cancelada deixou de ser projetada e as restantes refletem os valores atualizados.

### Resultado esperado

| Ocorrência | Após edição individual | Após edição em sequência | Após cancelamento |
|---|---:|---:|---|
| 1 | 40,00 € | 40,00 € | 40,00 € pendente |
| 2 | 50,00 € | 60,00 € | 60,00 € pendente |
| 3 | 40,00 € | 60,00 € | Cancelada; não projetada |

**Atenção:** nenhuma edição pode alterar ocorrências realizadas, canceladas ou anteriores à data atual. Cancelar uma ocorrência não pode cancelar a programação inteira.

### Critérios de aprovação

- [ ] A edição individual afeta apenas a ocorrência selecionada.
- [ ] A edição em sequência atualiza a programação e apenas ocorrências futuras pendentes.
- [ ] O cancelamento afeta apenas a ocorrência escolhida.
- [ ] A Rota reflete os novos valores sem duplicação.

### Evidências para validação

Capturas dos valores antes/depois na aba Programações, estado da programação após cancelamento e dias correspondentes na Rota.

**Gate:** aguardar aprovação deste cenário antes de avançar.

---

**Fase 3 de 3**

## Cenário 3 — materializar ocorrência e confirmar substituição da projeção

**Objetivo:** confirmar que a materialização cria uma única operação realizada e um único lançamento na conta, substituindo a projeção pela data efetiva real.

### Valores a inserir

- Selecionar a ocorrência 2 pendente de 60,00 €.
- Conta: conta bancária ativa do utilizador.
- Data efetiva: hoje.
- Tentar também uma data efetiva futura numa chamada negativa de API.

### Dados do cenário

| Campo | Valor |
|---|---|
| Ocorrência selecionada | 2 |
| Valor | 60,00 € |
| Estado antes | PENDING |
| Conta | Ativa e pertencente ao utilizador |
| Data efetiva | Hoje |

### Checklist de execução

**Execução — 0/8**

- [ ] Na ocorrência 2, escolher Confirmar como realizado.
- [ ] Selecionar a conta ativa e manter a data efetiva de hoje.
- [ ] Confirmar a materialização.
- [ ] Consultar Movimentos e localizar a operação realizada de 60,00 €.
- [ ] Consultar Contas e confirmar a redução de 60,00 € no saldo efetivo.
- [ ] Consultar Rota e confirmar que a ocorrência pendente desapareceu da data prevista e a operação aparece na data efetiva.
- [ ] Repetir a chamada de materialização para a mesma ocorrência e confirmar que não cria outro movimento nem lançamento.
- [ ] Tentar materializar com conta de outro utilizador e com data futura; ambas as chamadas devem ser rejeitadas.

### Resultado esperado

| Verificação | Esperado |
|---|---|
| Operações realizadas criadas | 1 |
| Lançamentos de conta criados | 1 |
| Valor do lançamento | 60,00 € |
| Saldo efetivo da conta | Reduzido em 60,00 € |
| Projeção na data prevista | Removida |
| Movimento na data efetiva | 1 |
| Repetição | Sem duplicação |
| Conta de outro utilizador | Rejeitada |
| Data efetiva futura | Rejeitada |

**Atenção:** não criar uma segunda despesa para a ocorrência. A operação realizada é o próprio evento materializado; a projeção virtual deve desaparecer.

### Critérios de aprovação

- [ ] Materialização atómica, idempotente e isolada por utilizador.
- [ ] Exatamente uma operação e um lançamento.
- [ ] Saldo de conta, Movimentos e Rota consistentes.
- [ ] Repetição e payload inválido não duplicam efeitos.

### Evidências para validação

Capturas da ocorrência antes/depois, movimento realizado, saldo da conta e dia da Rota. Para os casos negativos, guardar resposta HTTP e confirmar que não houve persistência.

**Gate:** aprovar apenas após validação dos três cenários e regressão desktop/mobile, light/dark mode.

