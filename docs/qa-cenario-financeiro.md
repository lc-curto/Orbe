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
