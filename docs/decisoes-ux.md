# Decisões de UX do Orbe

## Diálogos e confirmações

- Não utilizar diálogos nativos do navegador (`window.alert`, `window.confirm` ou `window.prompt`) na interface do Orbe.
- Confirmações, avisos e erros devem usar componentes visuais próprios do Orbe, consistentes com o Design System e responsivos a desktop e mobile.
- A confirmação deve apresentar o contexto e a consequência financeira da ação, com ações explícitas para confirmar ou cancelar.
- Não bloquear a interface com alertas genéricos do navegador.

## Atualização após operações

- Depois de uma mutação confirmada pelo backend, a interface deve refletir o novo estado imediatamente, sem exigir recarregamento manual da página.
- Atualizar os dados locais afetados (listagens, totais, saldos e resumos) após sucesso.
- Não remover nem alterar dados visualmente antes de o backend confirmar a operação, salvo quando existir rollback otimista explícito e seguro.
- Em caso de falha, manter os dados apresentados e comunicar o erro através dos componentes de feedback do Orbe.

## Ordenação das atividades de fatura

- A atividade da fatura (compras/prestações e devoluções) é apresentada numa única sequência cronológica, da mais recente para a mais antiga.
- Não agrupar devoluções no fim da lista apenas por serem de outro tipo de operação.

## Devoluções e distribuição de prestações

- Ao escolher reduzir prestações futuras, o utilizador não deve ter de calcular manualmente o novo valor de cada prestação.
- O Orbe distribui automaticamente o valor efetivamente devolvido pelas prestações futuras elegíveis, de forma equilibrada e em cêntimos exatos.
- Antes da confirmação, apresentar o valor original, o desconto aplicado e o novo valor de cada prestação, além do total distribuído.
- O total dos descontos deve corresponder exatamente ao valor da devolução; o backend valida novamente as prestações elegíveis e os valores antes de persistir o ajuste.
- Se não existir distribuição válida, explicar o motivo em linguagem financeira simples e impedir a confirmação.

## Descontos cumulativos e planos extensos

- Cada nova devolução que reduz prestações deve considerar o saldo ajustável de cada prestação depois de todos os ajustes anteriores ainda ativos.
- O saldo ajustável é o valor original da prestação menos a soma dos descontos associados a devoluções efetivadas.
- Ajustes de devoluções anuladas deixam de contar para o saldo acumulado; prestações anteriormente canceladas ou sem saldo ajustável não podem receber novos descontos.
- A soma dos descontos anteriores e do desconto atual nunca pode exceder o valor original da prestação.
- O backend recalcula os saldos sob transação e bloqueio das alocações; não confia nos valores calculados pela interface.
- A chave de idempotência inclui a distribuição por prestação, para impedir que o mesmo pedido seja reutilizado com uma distribuição diferente.
- Para planos longos, o formulário apresenta um resumo com o número de prestações elegíveis, descontos anteriores e valor da devolução atual.
- A distribuição detalhada é progressiva: apresenta uma pequena amostra e permite consultar o restante em páginas de 20 prestações.
- A revisão final permanece compacta e mostra apenas uma amostra, o total distribuído e a validação financeira.
- Os descontos são calculados em cêntimos inteiros, com distribuição determinística dos cêntimos residuais.

## Apresentação dos ajustes nas faturas

- O valor apresentado numa linha de prestação deve ser o valor efetivo após todos os ajustes ativos, sem alterar a alocação original da compra.
- Cada prestação ajustada deve identificar o valor original, a redução acumulada e o valor atual. Prestações canceladas apresentam valor efetivo zero e estado próprio.
- O estado do plano apresentado na compra deve refletir os ajustes efetivamente registados: mantido, reduzido ou cancelado. Não inferir que o plano foi mantido apenas porque existe uma devolução parcial.
- Devoluções cujo efeito foi distribuído pelas prestações (REDUCED ou CANCELLED) não são apresentadas como um crédito integral numa única fatura. O impacto é mostrado em cada fatura através da respetiva prestação ajustada.
- Na página Movimentos, a devolução continua a ser apresentada uma única vez pelo seu valor total. Na página de cada fatura, apresentar apenas o impacto financeiro correspondente àquela fatura.
- Devoluções com plano mantido (KEEP) continuam a aparecer como crédito na fatura de destino.
- A soma dos impactos apresentados nas faturas deve corresponder ao valor total da devolução, sem duplicação.


### Listagem de movimentos nas faturas — modalidades de devolução

- **KEEP com crédito na fatura:** apresentar a devolução pelo valor total como crédito na fatura, identificando a compra original e o plano mantido. A prestação original permanece visível sem alteração.
- **KEEP com reembolso numa conta:** não apresentar crédito na fatura; manter apenas as prestações originais. A entrada integral é apresentada em Movimentos.
- **REDUCED:** não apresentar uma linha de crédito integral. Apresentar cada prestação pelo valor efetivo e, como contexto, a transição do valor original para o valor atual, além do valor total da compra e número da prestação.
- **CANCELLED:** não apresentar valor a pagar para a prestação cancelada. Mantê-la identificada como cancelada, com o valor original apenas como referência histórica.
- **REDUCED/CANCELLED com reembolso numa conta:** apresentar somente os efeitos nas prestações; a entrada integral permanece apenas em Movimentos.
- O valor total da compra deve permanecer visível no contexto da prestação. O valor da redução em separado é redundante quando a transição original → atual já é apresentada.
- Na atividade da fatura, não repetir o nome do cartão nem o mês da fatura em cada linha: o contexto da própria página já os identifica.
