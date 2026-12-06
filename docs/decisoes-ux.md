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
