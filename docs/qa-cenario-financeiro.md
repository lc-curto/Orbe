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
