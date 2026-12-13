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


## QA — compromissos vencidos, substituição por data efetiva e pagamentos parciais

**Regra vigente:** previsões vencidas ainda pendentes continuam a afetar a Rota na data original. A realização posterior substitui apenas o montante pago pela saída/entrada efetiva na data real. O remanescente de um pagamento parcial continua na data original. Os testes antigos F-01 que esperavam excluir vencidos dos fluxos estão obsoletos.

## Preparação

Usar uma base local de QA e criar saldo efetivo inicial conhecido, uma despesa pendente vencida, uma receita pendente vencida, uma despesa pendente para hoje, uma despesa pendente futura e uma fatura de cartão com saldo em aberto e vencimento passado.

## Verificações obrigatórias

- [ ] Criar saldo inicial de 2.000,00 € e despesa pendente de 800,00 € com vencimento no dia 10. Enquanto não paga, confirmar que a saída aparece no dia 10 e que o saldo acumulado passa a 1.200,00 € nesse dia e nos seguintes.
- [ ] Confirmar que o item continua identificado como vencido, sem ser marcado como realizado nem reagendado automaticamente; o resumo de vencidos não duplica a saída nem o saldo.
- [ ] Confirmar pagamento integral de 800,00 € no dia 13: a saída deixa de afetar o dia 10; dias 10, 11 e 12 são recalculados para 2.000,00 €; o débito realizado de 800,00 € aparece no dia 13 e o saldo passa a 1.200,00 €.
- [ ] Confirmar pagamento parcial de 300,00 € no dia 13: 500,00 € permanecem projetados no dia 10; dias 10–12 apresentam 1.500,00 €; a saída realizada de 300,00 € aparece no dia 13 e o saldo passa a 1.200,00 €.
- [ ] Confirmar que totais diários/mensais incluem os valores vencidos na data original e os pagamentos realizados na data efetiva, sem contar duas vezes a parcela paga.
- [ ] Confirmar que previsões futuras continuam a afetar os respetivos dias e o saldo projetado acumulado.
- [ ] Repetir os casos para prestações de planos por conta e faturas de cartão: cada obrigação deve ser projetada uma única vez; pagamento total/parcial substitui apenas o valor efetivamente liquidado.
- [ ] Confirmar que operações e recorrências vencidas aparecem com indicação explícita no detalhe da data original; dias com vencidos têm indicador acessível na tabela.
- [ ] Confirmar que faturas vencidas aparecem identificadas como vencidas e continuam a ser geridas em Cartões/Faturas.
- [ ] Editar uma previsão vencida para outra data através de ação explícita e confirmar que o impacto deixa a data original e passa apenas para a nova data.
- [ ] Confirmar uma operação pendente como realizada; verificar exatamente um lançamento na data efetiva, sem duplicação com a previsão.
- [ ] Cancelar uma previsão pendente comum; verificar estado `CANCELLED`, preservação da data e dos dados originais e ausência de efeito em saldos.
- [ ] Tentar cancelar uma operação realizada, uma prestação, uma operação com lançamento e uma operação de outro utilizador; todas devem ser rejeitadas sem alterações.
- [ ] Atualizar a Rota e confirmar que operações canceladas deixam de aparecer no fluxo projetado e no resumo de vencidos.
- [ ] Repetir em desktop/mobile e nos temas claro/escuro.

## Critério de aprovação

Uma previsão vencida nunca pode ser tratada como pagamento/recebimento ocorrido nem alterar o saldo efetivo da conta. Enquanto pendente, mantém impacto na data original da linha temporal da Rota. Confirmação total/parcial, edição ou cancelamento recalcula o read model sem duplicação nem perda de rastreabilidade.

---

# QA guiado — recorrências e projeção na Rota (PR #33)

**Âmbito:** validar a projeção e a materialização de uma ocorrência recorrente na Rota Financeira. Não testar uma página de Programações. Movimentos deve apresentar apenas operações consolidadas/realizadas.

## Cenário 1 — criar recorrência e validar a previsão na Rota

**Objetivo:** confirmar que a recorrência criada no fluxo de gasto/rendimento é projetada na Rota sem criar operações, lançamentos ou alterar saldos efetivos.

### Valores a inserir

- Descrição: QA · Despesa recorrente
- Valor: 40,00 €
- Natureza: Gasto
- Categoria: uma categoria ativa de despesa
- Periodicidade: Mensal
- Primeira ocorrência: data de hoje + 7 dias
- Data de fim: data da primeira ocorrência + 2 meses
- Conta: não selecionar; o destino só é pedido na confirmação da realização.

### Checklist

- [ ] Criar um Novo gasto e ativar a opção de recorrência no próprio formulário.
- [ ] Introduzir descrição, valor, categoria, periodicidade, primeira ocorrência e data de fim.
- [ ] Guardar a recorrência.
- [ ] Abrir a Rota Financeira e consultar as três datas previstas.
- [ ] Confirmar que cada ocorrência aparece como previsão, com valor de 40,00 €.
- [ ] Consultar Movimentos e confirmar que nenhuma das ocorrências pendentes aparece na lista.
- [ ] Consultar Dashboard, Relatórios e saldo das Contas; confirmar que a previsão não foi tratada como realizado.
- [ ] Atualizar a Rota e confirmar que a leitura não cria operações, lançamentos nem ocorrências persistidas adicionais.

### Resultado esperado

| Verificação | Esperado |
|---|---|
| Ocorrências previstas | 3 |
| Valor por ocorrência | 40,00 € |
| Total projetado | 120,00 € |
| Operações realizadas criadas | 0 |
| Lançamentos financeiros criados | 0 |
| Alteração do saldo efetivo | 0,00 € |
| Ocorrências em Movimentos | 0 |

## Cenário 2 — confirmar uma ocorrência diretamente na Rota Financeira

**Objetivo:** confirmar que a ação disponível no detalhe diário da Rota materializa uma ocorrência e substitui a previsão por um único movimento efetivo.

### Checklist

- [ ] Na Rota Financeira, abrir o detalhe do dia de uma ocorrência pendente.
- [ ] Selecionar **Confirmar realização**.
- [ ] Escolher uma conta ativa e uma data efetiva igual ou anterior a hoje.
- [ ] Confirmar a realização.
- [ ] Confirmar que a ocorrência desaparece da previsão na data original.
- [ ] Confirmar que surge uma única operação realizada em Movimentos na data efetiva.
- [ ] Confirmar que o saldo da conta reflete exatamente um lançamento.
- [ ] Atualizar a Rota e confirmar que não existe duplicação.
- [ ] Verificar que a data efetiva futura é rejeitada pela API.

### Resultado esperado

| Verificação | Esperado |
|---|---|
| Operações realizadas criadas | 1 |
| Lançamentos de conta criados | 1 |
| Ocorrência pendente na Rota | Removida |
| Movimento consolidado | 1, na data efetiva |
| Saldo efetivo | Atualizado uma única vez |
| Repetição da confirmação | Sem duplicação |
| Data efetiva futura | Rejeitada |

**Gate:** aprovar após validar os dois cenários na Rota, em desktop e mobile, nos temas claro e escuro. Não executar QA de uma página de Programações.
