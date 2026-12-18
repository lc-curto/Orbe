# 05 — Estado e plano

> Documento único de acompanhamento. O estado atual, pendências, sequência de execução e validações ficam juntos; não manter cronogramas paralelos.

## Posição atual do desenvolvimento (2026-12-08)

### Estado confirmado
- PR #25 — integração dos read models financeiros: integrada na `main` em 2026-12-01; CI e QA visual/funcional aprovados.
- PR #27 — cancelamento integral de compra no cartão (API + UI): integrada na `main` em 2026-12-02; correção de cancelamento após reversão integral do pagamento testada e QA manual aprovado pelo utilizador.
- PR #28 — devoluções efetivas totais e parciais de compras com cartão: integrada na `main` em 2026-12-06 após CI e QA aprovados.
- PR #30 — prestações por conta: integrada na `main`; inclui criação, pagamento, reversão, alteração de prestações futuras e integração com Movimentos, Contas, Dashboard e Rota Financeira.
- A Fase 2 permanece **aberta**. A integração dos read models não é pendência; foi concluída pela PR #25.

### Etapas concluídas da Fase 2
PR #16 — escrita de Movimentos; PR #17 — read models por ecrã; PR #19 — detalhe partilhado; PR #20 — paginação/rodapé; PR #22 — compra por cartão e prestações; PR #23 — liquidação de faturas; PR #25 — integração dos read models; PR #27 — cancelamento integral de compra elegível; PR #28 — devoluções e reembolsos avançados; PR #30 — prestações por conta.

### Pendências para fechar a Fase 2
1. Registo de cartões com saldo inicial distribuído por faturas.
2. Recorrências e respetivos fluxos de escrita/projeção.
3. QA final de consistência entre Movimentos, Cartões/Faturas, Contas, Dashboard, Rota Financeira e Relatórios.

### Regras de implementação da PR #28
- A compra original e os pagamentos históricos permanecem imutáveis. A devolução é uma operação compensatória `PURCHASE_REFUND` ligada à compra por `source_operation_id`.
- O total acumulado de devoluções não pode exceder o valor original da compra.
- O destino deve ser o efetivamente recebido/aplicado: uma fatura do mesmo cartão ou uma conta ativa onde o dinheiro já foi recebido.
- Crédito de cartão é lançado **na fatura exata indicada**, sem distribuição automática por prestações nem transferência automática para outra fatura. O crédito excedente permanece como saldo credor nessa fatura (saldo em aberto negativo), visível como crédito disponível; não é apagado nem transportado silenciosamente.
- Reembolso em conta cria lançamento `INCREASE` na conta e só afeta o saldo a partir da data efetiva de recebimento.
- Não cancelar automaticamente prestações futuras; só cancelar quando houver confirmação real do comerciante/emissor.
- Uma compra com devolução registada não pode ser posteriormente cancelada como cancelamento operacional integral.
- Idempotência, isolamento por utilizador, transação atómica, locks, aritmética decimal exata e atualização dos read models são obrigatórios.

### Sequência após PR #28
Depois da integração e QA aprovado da PR #30: registo de cartões com saldo inicial → recorrências → validação final da consistência financeira. A implementação do registo de cartões é antecipada para completar o fluxo de criação já previsto no domínio, sem iniciar uma gestão ampla de cartões.

**Regra de processo:** manter uma PR aberta de cada vez. Atualizar este documento e os contratos API em cada PR.
 

## Registo de cartões com dívida preexistente — implementação em curso

- O registo do cartão recolhe nome, limite de crédito, dia de fecho e dia de vencimento.
- O utilizador declara o saldo total em dívida e distribui-o pelos meses de fatura em que as obrigações já existem.
- A soma das distribuições é obrigatoriamente igual ao saldo declarado, ao cêntimo. Saldo inicial zero não gera operação nem distribuições.
- O backend cria o cartão, os ciclos mensais necessários e as obrigações de saldo inicial numa transação única. O frontend informa o mês e o valor; não escolhe IDs de fatura nem calcula períodos/vencimentos.
- O saldo inicial é uma operação patrimonial específica, não uma despesa nem uma saída de conta. As obrigações devem integrar os totais das faturas e a Rota sem duplicação.
- QA obrigatório: saldo zero; distribuição por uma e várias faturas; meses intermédios sem valor; igualdade exata; distribuição inferior/superior; meses curtos e fecho nos dias 29–31; duplicação de mês; isolamento por utilizador; rollback integral; leitura em Cartões/Faturas e Rota.
- A reconstrução da origem das compras é opcional: zero, uma ou várias faturas; várias compras podem ser identificadas dentro de cada fatura. O modal dedicado não bloqueia o cadastro.
- A reconstrução persiste descrição, valor original, número da prestação atual, total de prestações, valor ainda em dívida na fatura e calendário integral.
- Só são associadas a faturas a prestação atual ainda em dívida e as prestações futuras. Prestações anteriores à atual não são reconstruídas, não geram movimentos nem justificam a criação de faturas históricas.
- O âmbito do saldo inicial limita-se a faturas fechadas ainda não pagas, à fatura aberta e às faturas futuras. Faturas fechadas totalmente pagas ficam fora da distribuição e da reconstrução.
- As prestações atuais e futuras são associadas às faturas correspondentes como metadados da obrigação agregada já distribuída. Não criam lançamentos financeiros adicionais nem duplicam o valor da fatura.
- QA adicional: cadastro sem reconstrução; reconstrução em uma e várias faturas; várias compras numa fatura; compra única; compra parcelada; prestação atual parcial; soma do calendário igual ao valor original; detalhe acima do saldo da fatura rejeitado; leitura do detalhe em GET /api/invoices; rollback de cadastro se uma reconstrução for inválida.


## Decisão de domínio aprovada — cancelamento vs devolução/reembolso (2026-12-02)

- **Cancelar compra** é a anulação operacional integral antes da liquidação, no escopo restrito da PR #27. Reverte a obrigação elegível nas faturas e não cria movimento bancário.
- **Devolução/reembolso** é um evento compensatório após a compra, total ou parcial, associado à compra original. Não apaga nem altera a compra original e não é rendimento comum.
- O reembolso deve refletir o destino real do crédito: crédito no cartão/fatura reduz a obrigação do cartão; dinheiro recebido numa conta cria entrada compensatória nessa conta. Não criar entrada bancária antes de o dinheiro ser recebido nem transferir crédito de cartão para conta por suposição.
- Pagamentos históricos permanecem intactos. Se a compra ou parte dela já foi paga, registar o crédito/reembolso correspondente sem reescrever a liquidação anterior.
- Em compras parceladas, não presumir que o comerciante/emissor cancelou prestações futuras. Registar o que foi efetivamente cancelado/devolvido; definir tratamento do crédito aplicado a prestações futuras e crédito excedente antes de implementar.
- Devoluções parciais compensam somente o montante devolvido. Repetição/idempotência não pode duplicar efeitos.
- A próxima PR funcional de devoluções só começa após QA e merge da PR #27; manter uma PR aberta de cada vez. A API e o modelo detalhados serão especificados e documentados antes de codificar.

## QA — seed financeiro compacto e paginação (2026-12-02)

- Reduzido o seed financeiro: removido o stress de 30 operações por mês e a coleção de movimentos únicos mensais. Mantidos saldo inicial, movimentos realizados mínimos, cenários pendente/atrasado/futuro e 3 meses de projeção com salário/renda.
- O seed de cartão substitui 60 compras únicas por **25 compras parceladas** (2 ou 3 prestações) mais a compra de 3 prestações já usada no QA.
- A fatura atual tem **26 alocações**: 25 + 1, exatamente uma página de 25 mais um item. A lista de Movimentos do mês de QA também é validada com 26 compras.
- Testes automatizados cobrem página 1 (25 itens), página 2 (1 item) para Movimentos e para prestações da fatura.
- Para evitar acumular os fixtures antigos, os seeders recusam bases com o dataset anterior. Recriar apenas a base local de QA:
  `php artisan migrate:fresh --seed`
  `php artisan db:seed --class=QaCardDataSeeder`
  Opcional para QA de pagamento de fatura fechada:
  `php artisan db:seed --class=QaClosedOctoberInvoiceSeeder`
  **Atenção:** `migrate:fresh` apaga todas as tabelas da base configurada. Executar somente numa base local/teste dedicada, nunca em produção ou numa base com dados reais.
- Teste de regressão: `php artisan test --filter=QaCardDataSeederTest`.
- Head de implementação `59c699b9eb816f27e51e05b38e418278538802f8`: Backend CI, Web CI e PR Quality Gate passaram.

## PR #27 — cancelamento integral de compra no cartão (API + UI)

### Fluxo de produto
- Em Movimentos, o menu de três pontos de uma compra de cartão realizada apresenta «Cancelar compra» apenas enquanto o read model indica que ainda não existe reversão integral.
- A confirmação informa que o cancelamento é integral, preserva a compra original e aplica créditos às faturas; não realiza reembolso para a conta bancária.
- A API valida a elegibilidade. A UI não replica as regras financeiras e apresenta erro de domínio quando a compra não pode ser cancelada.
- Após sucesso, atualizar Movimentos, Dashboard, Cartões/Faturas e Rota Financeira através dos mecanismos/read models existentes.
- A chamada usa chave de idempotência; bloquear envio duplicado, indicar carregamento e manter a chave em retry após erro.

### Responsividade, acessibilidade e temas
- Reutilizar ResponsiveFormContainer, o menu contextual existente e tokens do Design System; não criar modal ou sistema de estilos paralelo.
- Validar mobile, tablet, desktop e larguras intermédias; sem overflow horizontal, menu/modal cortados ou botões inacessíveis.
- O modal deve usar scroll interno quando necessário, botões com área de toque adequada, foco visível e fechamento por Escape/fechar/fora do modal quando não está a submeter.
- Validar light/dark mode com tokens sem cores hardcoded, incluindo erro, disabled, hover, focus e loading.
- Os três pontos permanecem na posição fixa da linha; não podem deslocar ao expandir detalhes.

### Read model e consistência
- GET /api/operations/page inclui has_purchase_reversal (boolean) para compras, calculado no backend com withExists; evitar consultas N+1 e não alterar/apagar a compra original.
- A ação não é exibida após uma reversão integral já registada, inclusive ao consultar outro mês de prestação.
- Reversão reduz obrigação da fatura, não cria receita nem efeito de caixa. Nenhuma compra, prestação, crédito ou pagamento pode ser duplicado.

### QA da PR #27

**Estado: integrada na `main` em 2026-12-02; QA manual aprovado pelo utilizador.**

- [x] Compra elegível cancelada e crédito verificado nas faturas/alocações.
- [x] Compra original preservada no backend; ação deixa de aparecer após sucesso.
- [x] Retry/idempotência não duplica reversão nem créditos.
- [x] Fatura fechada/vencida ou compra com pagamento alocado: API bloqueia e UI apresenta mensagem clara.
- [x] Isolamento por utilizador e respostas 403/404/422.
- [x] Atualização consistente de Movimentos, Dashboard, Cartões/Faturas e Rota Financeira.
- [x] QA visual/funcional desktop, tablet, mobile, larguras intermédias e light/dark mode aprovado.
- [x] Lint, build, testes backend, CI e PR Quality Gate aprovados no head final.

## PR #28 — devoluções e reembolsos avançados (integrada na main)

### Implementação
- Endpoint `POST /api/purchases/{purchase}/refunds` e serviço de domínio `PurchaseRefundService`.
- Devolução total/parcial cria operação compensatória `PURCHASE_REFUND` ligada à compra original; compra e pagamentos não são apagados nem alterados.
- Destino: fatura do mesmo cartão onde o emissor aplicou o crédito, ou conta ativa onde o reembolso foi efetivamente recebido.
- Total acumulado devolvido limitado ao valor original; idempotência e serialização transacional por utilizador.
- Crédito excedente permanece como saldo credor da fatura selecionada. Sem distribuição artificial pelas prestações ou transporte automático para outra fatura.
- Devolução em conta altera saldo de caixa pela data efetiva, mas não é rendimento operacional.
- Cancelamento operacional integral bloqueado após devolução registada; prestações futuras não são canceladas automaticamente.
- Interface no menu contextual da compra em Movimentos e Cartões/Faturas. Atualiza read models após sucesso.
- Menu contextual exclusivo por estado: cancelamento simples apenas enquanto todas as prestações estão em faturas abertas/previstas dentro do prazo; devolução quando a janela termina ou já existe devolução parcial. A API continua a impor as invariantes.
- Formulário pré-preenche data efetiva com hoje, sugere a fatura pelo período e permite alterar para o destino real do extrato; pré-seleciona a única conta ativa disponível.

### Validação automatizada
- Web CI: 88 testes Node, teste de projeção financeira, ESLint e build de produção aprovados no head `459f12a`.
- Backend CI: Pint aprovado; 113 testes Laravel e 738 assertions aprovados no head `459f12a`.
- PR Quality Gate aprovado no head `459f12a`.
- QA manual mobile/tablet/desktop, larguras intermédias e light/dark mode aprovado; PR #28 integrada na main.

### QA manual antes de integrar
- [x] Devolução parcial em compra não paga.
- [x] Devolução total em compra parcelada.
- [x] Devolução após liquidação de fatura.
- [x] Crédito na fatura correta, incluindo fatura fechada/paga.
- [x] Reembolso em conta: saldo correto e sem aumento de receitas.
- [x] Crédito excedente apresentado como crédito disponível.
- [x] Repetição/idempotência e limite acumulado.
- [x] Não permitir cancelar compra após devolução.
- [x] Movimentos, Cartões/Faturas, Contas, Dashboard e Rota consistentes.
- [x] Responsividade e light/dark mode.

## PR #23 — liquidação de faturas (integrada na main)
- Endpoints de pagamento, histórico e reversão documentados em `docs/06-contratos-api.md`.
- Serviço de domínio dedicado `CardInvoicePaymentService`: valida utilizador, fatura, conta ativa, saldo em aberto e data; serializa por utilizador/fatura, calcula valores com BCMath e grava operação, saída de conta e alocações numa transação.
- Operação `INVOICE_PAYMENT` e lançamento `DECREASE` na conta representam a saída de caixa. Alocações reduzem a obrigação da fatura. Não criar uma despesa `EXPENSE` adicional.
- Pagamentos parciais são permitidos; não podem exceder o saldo em aberto. Chave de idempotência reutilizada com payload diferente é rejeitada.
- Reversão integral do pagamento ainda reversível é atómica: cria efeitos compensatórios na conta e na fatura; não apaga histórico. Repetir a chave não duplica reversões.
- Interface aprovada: carrossel horizontal de faturas; estado financeiro único e claro («Por pagar», «Parcialmente paga», «Paga», «Futura» ou «Cancelada»); histórico discreto junto ao saldo em aberto, recolhido por padrão; «Pagar fatura»/«Adiantar pagamento» acima dos movimentos; lista única compacta, sem abas por tipo ou agrupamento por dia, em ordem decrescente de data; compras parceladas identificadas pelo índice (ex.: `1/12`); pagamento total/parcial, conta, data, revisão e reversão secundária. O histórico de reversão mostra valor original e montante revertido separadamente. Atualizar os read models após sucesso.
- Sem migration prevista: reutiliza `operations`, `financial_entries`, `payment_allocations` e `payment_reversal_allocations`. Confirmar esta premissa no CI e nos testes.
- Gate de entrega: testes backend, Pint, lint/build frontend, CI verde e QA visual mobile/desktop antes de marcar PR pronta.

##
Registo central do que falta decidir ou especificar. Uma decisão só passa a aprovada após confirmação explícita.

## Estado das etapas
| Etapa | Estado |
|---|---|
| 1. Fundamentos do produto | Aprovada |
| 2. Modelo financeiro e regras | Aprovada |
| 3. Comportamento das operações | Aprovada |
| 4. Páginas principais | Aprovada |
| 5. Stack principal | Aprovada |
| 6. Organização do repositório | Aprovada |
| 7. Decisão ARC-001 — destino dos lançamentos | Aprovada |
| 8. Modelo ER conceptual (ARC-002) | Aprovada como especificação de domínio |
| 9. UML complementar e modelo físico do núcleo financeiro | Aprovados; extensões futuras permanecem delimitadas |
| 10. Validação final e plano de implementação | Por fazer |

## Stack tecnológica e organização aprovadas
- Backend: Laravel 13 + PHP.
- Base de dados: MySQL 8.4 LTS.
- Web: React + TypeScript + Vite.
- Mobile: React Native + Expo + TypeScript (Android e iOS).
- Comunicação: API REST/JSON comum.
- Organização: monorepo único com `backend/`, `web/`, `mobile/` e `docs/`, além de `README.md` e `AGENTS.md` na raiz.
- Cada aplicação mantém dependências, configuração e execução próprias.
- Não adotar ferramenta de orquestração de monorepo nesta fase.

## Decisões técnicas pendentes
| ID | Decisão | Estado |
|---|---|---|
| ARC-002 | Modelo ER conceptual consolidado | Aprovado como especificação de domínio |
| ARC-003 | Representação monetária, escala e arredondamento | Aprovado para o núcleo financeiro: `DECIMAL(19,4)`, aritmética decimal exata e apresentação half-up a duas casas |
| ARC-004 | Autenticação e sessões | Pendente |
| ARC-006 | Alojamento, deploy e ambientes | Pendente |
| ARC-007 | Scheduler, filas e processamento assíncrono | Em análise |
| ARC-008 | Testes, CI/CD, backup e recuperação | Pendente |

## ARC-001 — decisão aprovada
**Alternativa A: referências específicas.** Cada lançamento terá exatamente um destino, referenciado por uma FK específica para conta, fatura ou dívida/obrigação. A regra de destino único deverá ser protegida por `CHECK` constraint e testes. A decisão não fecha ainda todos os detalhes do modelo físico.

A comparação e a fundamentação estão documentadas em [05 — Arquitetura e UML](04-arquitetura-modelo-e-auditoria.md), secção ARC-001.

## ARC-002 — proposta de modelo ER
Foi criado [07 — Modelo ER](04-arquitetura-modelo-e-auditoria.md), que contém:
- Diagrama ER conceptual.
- Entidades e responsabilidades.
- Relações de operações, lançamentos, contas, cartões/faturas, dívidas/prestações, transferências, recorrências e conferências.
- Regras de integridade propostas.
- Contratos de leitura das páginas, com foco na diferença entre Dashboard, Movimentos e Rota Financeira.
- Pontos que ainda precisam de decisão antes do modelo físico.

**Estado: APROVADO.** O modelo ER conceptual foi aprovado como especificação de domínio, incluindo saldo inicial integralmente distribuído por faturas, distribuições históricas, correções, rastreabilidade de reversões e pagamentos multi-fatura. Esta aprovação não aprova o modelo físico nem autoriza migrations.

## Decisões de produto ainda pendentes
Estas decisões não reabrem o núcleo financeiro; devem ser aprovadas antes de especificar os comportamentos finais correspondentes.

| Tema | Estado / decisão |
|---|---|
| Classificação fixa/variável das categorias | Regras funcionais aprovadas: classificação pertence à categoria, aplica-se a receitas e despesas e é usada apenas para organizar os fluxos conhecidos na Rota. Implementação em conclusão na PR #37: metadados/API, catálogo padrão de despesas e receitas, gestão de categorias por utilização e filtros FIXED/VARIABLE nos detalhes da Rota. |
| Moeda | Se a moeda principal pode mudar depois de existirem movimentos. A precisão e o arredondamento do núcleo estão aprovados em ARC-003 (`DECIMAL(19,4)`, aritmética decimal exata e apresentação half-up a duas casas). |

### Rota Financeira — princípio consolidado e decisões (2026-11-27)

**Regra fundamental aprovada:** saldo projetado do dia = saldo projetado do dia anterior + entradas planeadas − saídas planeadas. A Rota simula a evolução acumulada do cenário financeiro a partir do saldo efetivo de referência, incorporando todos os efeitos elegíveis nas respetivas datas, incluindo operações planeadas ainda não realizadas.

A Rota não cria regras de negócio, entidades, operações, motor ou base de dados próprios. Usa exclusivamente os dados e as regras financeiras comuns do Orbe, consultados/calculados a partir da mesma base de dados que alimenta o restante sistema. Operação realizada substitui o efeito projetado correspondente sem duplicação; alterações e cancelamentos recalculam a projeção.

**Decisões consolidadas:**
- Movimentos e Rota usam a mesma base de operações/efeitos válidos; Movimentos apresenta operações individualmente e a Rota agrega os efeitos por data.
- O saldo de referência é a soma dos saldos atuais de contas bancárias e dinheiro; cartões de crédito ficam excluídos.
- Gastos/ganhos pendentes entram na projeção mesmo sem conta associada. Efeitos realizados já refletidos no saldo atual não podem ser reaplicados.
- Movimentos apresenta compras de cartão individualmente. A Rota projeta cada fatura uma única vez pelo total ainda por pagar, na data prevista, sem projetar também as compras que a compõem.
- Plano vencido sem confirmação permanece vencido; não recebe nova data automática.
- Faturas de ciclos anteriores com saldo em dívida são agrupadas como vencidas no resumo, mantendo cada fatura consultável.
- Plano parcial projeta parcelas nas datas planeadas e apenas o residual não reservado no vencimento da fatura.
- Não existe débito automático nem reagendamento automático; o utilizador regista o pagamento quando ocorre e a obrigação permanece vencida até confirmação.
- Compra no dia do fecho segue a configuração/ciclo do cartão e a fatura efetivamente atribuída pelo sistema.
- Crédito/estorno segue o extrato e as regras reais do emissor: o Orbe regista o crédito na fatura/ciclo ou conta em que o emissor efetivamente o liquidou, sem abatimento automático à fatura mais antiga nem transferência fictícia para conta.
- Pagamento realizado só pode ter data de hoje ou passada. A Rota considera a data efetiva real; efeitos anteriores à data de referência já estão incluídos no saldo atual e não são reaplicados na projeção.

**Resolvido nesta revisão:** definição do saldo inicial, fórmula acumulada diária, continuidade entre dias/períodos e read model comum. A implementação integrada do PR #13 acrescenta o endpoint Laravel `/api/financial-route`, calculado em transação de leitura a partir de lançamentos de conta realizados, operações pendentes e saldos em aberto das faturas. O read model é derivado do núcleo financeiro; não é uma fonte financeira paralela.

**Contrato de saldo inicial de cartão definido:** saldo inicial positivo é integralmente distribuído por faturas; não existe parcela por distribuir, obrigação especial em dívidas ou novo destino financeiro. A operação original é única por cartão. Distribuições históricas são imutáveis; correções e reversões são rastreáveis. A obrigação em aberto deriva exclusivamente de `financial_entries`.

**Contrato de saldo inicial de conta definido:** ao criar uma conta, informar o saldo existente no início da utilização no Orbe. O valor é reconhecido por operação `ACCOUNT_OPENING_BALANCE` e lançamento realizado dirigido à conta; não é receita/despesa. Saldo zero não gera lançamento; saldo negativo só é permitido quando compatível com o tipo de conta. Existe uma única abertura original por conta, não editável diretamente; correções preservam a origem e são rastreáveis. O saldo atual deriva dos lançamentos válidos.

## PR #16 — edição de movimentos (2026-11-29)

**Estado: integrada na main.** A PR concluiu os fluxos de edição de operações comuns e transferências, correções transacionais rastreáveis por `source_operation_id`, edição compartilhada em Movimentos/Rota e paginação da lista/detalhe diário. Notas continuam sem persistência. QA manual foi aprovado pelo utilizador e todos os checks CI passaram no head final. Merge commit: `eb62aa458c493812076797e54f517b6fbb597e60`.

## Trabalho funcional pendente
- Read model de saldo/projeção da Rota implementado nesta PR; testes de integração e CI passaram no estado validado do PR. A definição funcional da classificação fixa/variável foi aprovada posteriormente; a implementação foi concluída na PR #37; o catálogo padrão de receitas continua por definir. Não existe estimativa de valores por médias ou histórico.
- Formulários de escrita — estado verificado em 2026-11-28: gasto por conta imediato e rendimento pendente/recebido usam `POST /expenses`/`POST /incomes`, com validação, transação e testes API. Nesta branch, gasto por conta com data futura também foi integrado: `planned_account_id` referencia a conta ativa prevista, `transaction_at` separa a data do gasto de `planned_at` (vencimento) e `effective_at` (pagamento), e a conta efetiva permanece nula até confirmação. Migration, read model, frontend e testes foram acrescentados; aguardar CI. Prestações, compra de cartão e notas continuam explicitamente bloqueadas até os contratos correspondentes serem implementados.
- Dívidas/obrigações: não existe página principal autónoma. O código da página foi removido pelo PR #7, integrado na `main` (squash commit `5058a9351deba9291a1d73f9699673cead00d6d5`). Obrigações associadas a gastos permanecem no modelo financeiro e são consultadas/liquidadas a partir dos movimentos/faturas relacionados. Financiamentos ou obrigações preexistentes exigem fluxo específico ainda por definir; isso não autoriza reintroduzir uma página autónoma. Nenhum valor é simulado.
- Definir subpáginas e modais das páginas primárias, sem inventar campos ou regras funcionais.
- Auditar/refatorar gradualmente páginas existentes com problemas de arquitetura React, começando por Movimentos e responsabilidades excessivas em `App.tsx`; não fazer refatoração global.
- Definir validações e ações por estado/dependência quando os contratos forem tratados.

## Estado da implementação frontend — 2026-11-27

### Implementação da projeção acumulada da Rota — PR #13

- O cálculo financeiro foi colocado no backend Laravel (`FinancialRouteReadService`), não no React, para manter regras e aritmética monetária no domínio/API.
- O read model usa uma transação de leitura, soma lançamentos realizados em contas BANK/CASH/WALLET (carteiras como equivalentes de caixa; cartões de crédito excluídos) e utiliza aritmética BCMath na escala `DECIMAL(19,4)`.
- O saldo histórico é reconstruído a partir do saldo de referência e dos efeitos realizados posteriores; o saldo atual/futuro acumula apenas operações pendentes e faturas ainda por pagar, evitando reaplicar efeitos já realizados.
- Faturas são agregadas em lote pelo serviço comum `CardInvoiceSummaryService`, reutilizado pelos endpoints de cartões/faturas, evitando cálculos duplicados e consultas por fatura.
- Faturas e operações pendentes vencidas permanecem no resumo de vencidos; não são reagendadas automaticamente nem descontadas como nova saída futura.
- O frontend apenas apresenta o read model e resolve IDs para detalhes existentes; não recalcula saldos nem introduz uma fonte financeira local.
- Testes de integração cobrem transição de mês, não duplicação de realizados, fatura única no vencimento, vencidos, neutralidade de transferências e saldo indisponível quando os efeitos têm dados inválidos. Backend CI passou com 59 testes/250 assertions e Pint; Web CI passou com 3 testes, lint e build de produção. QA visual manual foi aprovado pelo utilizador após a integração da PR #14 (2026-11-28).
- Pendências delimitadas: contratos de planos de pagamento parcelados e projeção de recorrências ainda não materializadas não fazem parte do read model atual; classificação fixa/variável foi implementada na PR #37.

- PR #3: página Contas em modo de leitura publicada na `main`.
- PR #4: página Cartões e detalhe de faturas em modo de leitura publicados na `main`.
- PR #5: navegação responsiva, painel Mais e FAB global contextual publicados na `main` (merge commit `6b6efea51122de0d648ece393d7cc2e6a82e0f73`).
- Movimentos/Programações: leitura implementada; formulários de programação continuam indisponíveis.
- Rota Financeira: nesta PR, a interface desktop apresenta a janela móvel de 24 meses (mês atual + 23 seguintes por defeito) em grelha de três colunas; mobile apresenta um mês de cada vez dentro da janela. Enquanto acompanha o mês atual, a janela avança automaticamente ao mudar o mês, inclusive com a aplicação aberta; a navegação manual para outro período é preservada até regressar ao mês atual. A navegação mensal permite consultar meses anteriores sem apagar o histórico. O backend Laravel fornece o read model e recalcula a projeção com os dados financeiros atualizados, incluindo alterações a operações passadas, sem duplicar efeitos incorporados no saldo de referência. A página posiciona inicialmente o dia atual no ecrã e aplica-lhe um destaque subtil. O QA visual manual continua necessário em 320 px, tablet e desktop, em temas claro/escuro. A classificação fixa/variável foi implementada posteriormente na PR #37. A Rota não estima valores com base em médias, tendências ou histórico.
- PR #7 foi integrado na `main` (squash commit `5058a9351deba9291a1d73f9699673cead00d6d5`): remove Dívidas da navegação e o placeholder, usa o FAB fixo **Novo gasto**, **Novo rendimento**, **Nova transferência** em Dashboard/Movimentos/Rota e mantém as mesmas ações na aba Programações. O título dos formulários comuns também usa a terminologia aprovada.
- Backend da branch: gasto/rendimento pendente sem destino financeiro; realizado exige conta ativa; confirmação recolhe conta e cria lançamento; recorrências pendentes não guardam destino até à materialização.
- Validação local reportada pelo utilizador: **52 testes backend passaram (217 assertions)** e Pint `--test` passou nos 7 ficheiros PHP alterados. O Pint global reporta 63 problemas de estilo em 98 ficheiros preexistentes/abrangidos; não foi aplicada formatação global.
- Após o PR #7, a workflow `Web CI` passou lint, TypeScript e build de produção na branch `feature/reports-settings-ui-clean` (PR #9, run 45975451168, commit `71cff376`). A QA visual/responsiva em desktop/tablet/mobile continua pendente. O rate limit da Vercel é um limite de deploy e não invalida o CI concluído.
- Formulários de escrita, consulta/liquidação contextual de obrigações e projeções reais permanecem por implementar/validar. A ausência de página autónoma de Dívidas é uma decisão aprovada, não uma funcionalidade em falta.

## Estado da PR #14 — QA financeiro e ajustes da Rota (2026-11-28)

Implementado na branch `fix/route-overdue-qa-seed-data`:
- Corrigida a leitura de saldo por conta e saldo disponível no Dashboard com reutilização de `AccountBalanceService`; valor agregado fica indisponível se houver saldo de conta ativa inválido, sem apresentar soma parcial.
- Saldo de referência da Rota usa as mesmas contas ativas elegíveis do Dashboard (BANK/CASH/WALLET); operações pendentes afetam projeção, não saldo efetivo.
- Rota: tratamento visual/consulta de operações vencidas, janela e dados QA para jan–mar/2027, atalho “Hoje” e ajustes de interação/layout.
- Sidebar desktop sticky durante a rolagem, com altura da viewport dinâmica; navegação mantém scroll interno e rodapé fixo no viewport.
- Documentação do seeder QA e comportamento foi atualizada; dados de QA são exclusivamente locais/desenvolvimento.

PR #14 integrada na `main` por squash em 2026-11-28, commit `66fba7c31b8b6a84c9a37e83a2194570c14e2e90`. Web CI, Backend CI e PR Quality Gate passaram no head final `9df107bb47164a4e19d12e67b74d9149d9d72ac6`. **QA visual manual aprovado pelo utilizador após a integração**: Dashboard, Contas, Rota e sidebar validados em desktop/tablet/mobile, incluindo scroll da sidebar, filtros, vencidos e equivalência de saldos. Não foram reportados defeitos bloqueantes.

## PR #15 — confirmação de movimentos pendentes (2026-11-29)

**Estado: integrada na main**, merge commit `3db8add402b38d3a5947584eb73b31b0c0da5558`. QA manual aprovado pelo utilizador.

- O frontend usa `POST /api/operations/{operation}/confirm` para operações comuns de gasto/receita pendentes.
- A confirmação solicita conta ativa e data efetiva; bloqueia submissão repetida, apresenta erros e atualiza o read model após sucesso.
- A data efetiva aceita hoje ou passado; data futura é rejeitada pela interface, API e serviço de domínio.
- Transferências e operações com destinos de cartão/fatura não usam este fluxo genérico.
- Testes de regressão cobrem confirmação idempotente, saldo da conta, presença na Rota e rejeição de data futura sem efeitos.
- QA manual do utilizador: confirmação de despesa pendente, bloqueio de data futura, confirmação de receita pendente e confirmação em conta diferente — todos aprovados.
- Ajustes visuais do `MovementRow` compartilhado foram validados pelo utilizador: linha compacta sem quebra, check abaixo do valor e ações iguais em Movimentos e detalhe diário da Rota.
- Documentação da interface, regras financeiras e contrato API foi revista; a revisão identificou e corrigiu uma especificação antiga da linha de Movimentos que ainda indicava categoria no cartão e não descrevia a posição do check.
- Atualização de encerramento: PR #15 integrada na main, merge commit 3db8add402b38d3a5947584eb73b31b0c0da5558. QA manual aprovado pelo utilizador e CI no head final passou.

## Próxima sequência recomendada — posição atual (2026-11-30)

As PRs #19 (modal de detalhe) e #20 (paginação/rodapé) estão integradas na `main`. Não há PR aberta. O modal de detalhes já não é o próximo item.

1. **PR #22 — domínio/API de compra de cartão única/parcelada:** input, geração atómica das prestações, atribuição às faturas, vencimentos, validações, idempotência, proteção de concorrência e paginação server-side. Contrato consolidado em `docs/06-contratos-api.md`; regra do dia de fecho aprovada (inclusiva).
2. **PR seguinte — liquidação de faturas:** pagamentos parciais, saldo em aberto, estados e reversão idempotente.
3. **PR seguinte — integração dos read models:** consistência entre Movimentos, Cartões/Faturas, Contas e Rota Financeira, sem duplicação da obrigação.
4. **PR seguinte — devoluções/cancelamentos avançados:** créditos associados à compra original, reversões e compras já liquidadas.
5. Concluir gastos por conta em prestações e recorrências (edição/cancelamento/materialização/projeção) conforme contratos de domínio/API e dependências verificadas antes de cada PR.
6. Classificação fixa/variável implementada na PR #37: categorias padrão de despesas protegidas, categorias personalizadas geridas em Configurações → Categorias e filtros nos detalhes da Rota. O catálogo padrão de receitas permanece pendente de aprovação. Não implementar médias históricas, estimativas ou valores inferidos na Rota.
7. **Relatórios e Configurações ficam para a fase final**, seguidos pela auditoria de consistência entre documentação, API, frontend e modelo ER.

Fase 3 (gestão de Contas e Cartões, incluindo detalhes/criação/edição) só deve avançar após fechar os fluxos de escrita de Movimentos da Fase 2, salvo correção técnica bloqueante.
## Critério para novas alterações estruturais
A implementação estrutural do frontend e do núcleo já está em curso e tem entregas publicadas na `main`. Para novas alterações estruturais, continuam obrigatórios: arquitetura/UML aprovada, precisão monetária e integridade transacional definidas, fluxos críticos especificados e critérios de aceitação/testes identificados. Não interpretar uma entrega parcial como aprovação de contratos ou funcionalidades ainda pendentes.

Protótipos ou experiências técnicas isoladas só devem avançar com autorização explícita e não constituem arquitetura aprovada.

## Atualização de decisões
Ao fechar uma decisão, atualizar o documento de origem, o estado nesta lista e os requisitos/diagramas afetados. Registar motivo e impacto quando substituir uma decisão. Não criar atas separadas por conversa.

---

 > Documento de controlo do projeto. Atualizado em 2026-11-29.
>
> Este documento regista o estado conhecido no repositório e orienta a sequência de trabalho. Um item marcado como concluído significa que existe implementação ou decisão versionada; não significa que todos os fluxos relacionados estejam completos ou que a auditoria final tenha sido concluída.

## Legenda

- `[x]` concluído ou implementado no estado atual.
- `[ ]` por fazer.
- `[!]` bloqueado ou condicionado por contrato, decisão ou validação ainda em falta.

## 1. Fundamentos e arquitetura

- [x] Fechar os fundamentos do produto e as regras financeiras principais.
- [x] Consolidar regras de cartões, faturas, pagamentos, reversões, saldo inicial de cartão e saldo inicial de conta.
- [x] Aprovar o modelo ER conceptual e a decisão ARC-001.
- [x] Produzir e aprovar UML complementar de domínio, sequências e máquinas de estado do núcleo financeiro.
- [x] Aprovar o modelo físico do núcleo financeiro, precisão monetária e arredondamento (`DECIMAL(19,4)`); extensões conceptuais ainda sem migrations permanecem delimitadas.
- [x] Organizar a documentação na pasta `docs/`.

## 2. Backend e núcleo financeiro

- [x] Criar a estrutura Laravel do backend.
- [x] Criar as migrations principais do núcleo financeiro.
- [x] Criar contas financeiras, cartões, dívidas e faturas.
- [x] Criar operações e lançamentos financeiros.
- [x] Criar alocações de compras.
- [x] Criar saldo inicial de cartão e distribuições.
- [x] Criar correções de saldo inicial.
- [x] Criar alocações de pagamentos.
- [x] Criar rastreabilidade de reversões de pagamentos.
- [x] Adicionar constraints e validações de integridade financeira.
- [x] Implementar serviços financeiros transacionais.
- [x] Implementar idempotência nos fluxos financeiros implementados.
- [x] Executar testes negativos de integridade.
- [x] Executar testes positivos de compras, pagamentos e reversões.
- [x] Completar a validação do modelo físico contra o núcleo financeiro implementado; cobertura e lacunas estão em [09 — Auditoria do backend e do núcleo](04-arquitetura-modelo-e-auditoria.md).
- [x] Definir e implementar o contrato mínimo de contas, categorias, despesas comuns e receitas — Fase 1.
- [x] Definir e implementar o contrato mínimo de transferências com duas pernas — Fase 2.
- [x] Implementar recorrências — Fase 3, conforme [12 — Contrato de recorrências](06-contratos-api.md).
- [x] Regra de destino pendente/realizado aplicada no backend da branch `feature/debts-primary-page`: gasto/rendimento `PENDING` é criado sem `account_id` e sem lançamento; criação `REALIZED` exige conta ativa; confirmação recebe a conta e cria o lançamento na mesma transação; programações/ocorrências de recorrência são criadas sem conta e recolhem destino na materialização. O utilizador executou localmente a suite completa: **52 testes passaram (217 assertions)**. O Pint `--test` nos 7 ficheiros PHP alterados também passou.
- [!] Especificar e implementar fluxos próprios para financiamento ou obrigações preexistentes, quando aprovados. Esta pendência não reabre nem implica uma página autónoma de Dívidas; obrigações associadas a gastos continuam a ser consultadas/liquidadas no contexto dos movimentos/faturas relacionados.

## 3. Autenticação e API

- [x] Implementar autenticação com Laravel Sanctum.
- [x] Implementar registo de utilizador e emissão de token.
- [x] Implementar login.
- [x] Implementar logout e revogação de token.
- [x] Implementar consulta do utilizador autenticado.
- [x] Implementar pedido de recuperação e redefinição de palavra-passe.
- [x] Implementar autorização e isolamento por utilizador nos endpoints existentes.
- [x] Implementar leitura de cartões.
- [x] Implementar leitura de detalhe de cartão.
- [x] Implementar leitura de faturas.
- [x] Implementar leitura de operações.
- [x] Implementar endpoint de saldo inicial de cartão.
- [x] Implementar endpoint de compras parceladas.
- [x] Implementar endpoint de alocação de pagamentos.
- [x] Implementar endpoint de reversão de pagamentos.
- [x] Implementar endpoints mínimos de contas.
- [x] Implementar endpoints mínimos de categorias.
- [x] Implementar endpoints mínimos de despesas comuns.
- [x] Implementar endpoints mínimos de receitas.
- [x] Implementar endpoint mínimo de transferências com confirmação de pernas pendentes.
- [x] Implementar endpoints de recorrências, geração idempotente, materialização e alterações de ocorrências.
- [ ] Implementar endpoints de edição, cancelamento, eliminação e reversão contextual.
- [x] Integrar frontend com API e autenticação para leitura e criação básica de Movimentos; ações contextuais e restantes formulários continuam pendentes.

## 4. Dashboard e Design System

- [x] Escolher React + TypeScript + Vite.
- [x] Escolher desenvolvimento local puro.
- [x] Implementar o Dashboard aprovado.
- [x] Implementar as variantes desktop e mobile do Dashboard.
- [x] Implementar sidebar recolhível no desktop.
- [x] Implementar navegação inferior fixa em todas as páginas mobile/tablet (Dashboard e subpáginas).
- [x] Implementar seletor mensal.
- [x] Implementar saldo, receitas, despesas e resultado.
- [x] Centralizar criação no botão flutuante global (+), fixo no viewport, com opções fixas **Novo gasto**, **Novo rendimento** e **Nova transferência**, na mesma ordem nas páginas Dashboard, Movimentos e Rota Financeira.
- [x] Corrigir contenção e overflow da sidebar; apresentar apenas o nome do utilizador no perfil.
- [x] Implementar despesas por categoria em desktop e mobile.
- [x] Preservar o Dashboard durante a implementação dos formulários.
- [x] Criar tokens e componentes base reutilizáveis do Design System.
- [ ] Auditar completamente a substituição de estilos hardcoded e regressões entre breakpoints.

## Dados de QA locais — Movimentos

- [x] Criar `QaFinancialDataSeeder` idempotente para preparar contas e categorias de QA antes de existirem formulários de gestão.
- [x] Associar os registos ao utilizador local `test@example.com`, sem semear dados para todos os utilizadores.
- [x] Incluir contas ativas BANK/CASH, uma conta encerrada, categorias ativas EXPENSE/INCOME e uma categoria arquivada.
- [x] Integrar o seeder no `DatabaseSeeder` e documentar execução isolada.
- [x] Não criar saldos, operações ou lançamentos artificiais; respeitar o motor financeiro para abertura de saldo.

Execução local: `php artisan db:seed --class=QaFinancialDataSeeder` (na pasta `backend`). Os registos são identificados pelo prefixo `QA —`; a execução repetida atualiza os mesmos registos em vez de duplicá-los.

## 5. Especificação dos formulários

- [x] Definir e aprovar a especificação visual e de interação dos formulários.
- [x] Aprovar modal centralizado para desktop/tablet.
- [x] Aprovar bottom sheet para mobile.
- [x] Aprovar full screen para formulários extensos.
- [x] Aprovar campos, valor monetário, listas, datas, confirmação e rodapé fixo.
- [x] Aprovar proteção contra alterações não guardadas.
- [x] Aprovar loading, erros, estados vazios e navegação multi-step.
- [x] Confrontar a especificação visual com as regras funcionais.
- [x] Identificar campos e fluxos que não podem ser inventados.

## 6. Infraestrutura visual dos formulários — Fase A

- [x] Criar `FormModal`, `FormSheet` e `ResponsiveFormContainer`.
- [x] Criar `FullScreenForm` e infraestrutura multi-step.
- [x] Criar campos reutilizáveis, incluindo `MoneyInput` e `DateInput`.
- [x] Criar listas reutilizáveis para categorias, contas e cartões.
- [x] Criar estados de loading, erro e vazio.
- [x] Criar confirmação adaptativa e proteção contra alterações não guardadas.
- [x] Bloquear o scroll do `body` durante modais e diálogos.
- [x] Corrigir a duplicação de modal no desktop.
- [x] Garantir um único formulário e um único overlay.
- [x] Adicionar safe areas mobile e identificador visual do bottom sheet.
- [x] Adicionar atalhos de data e diferenciação visual da transferência.
- [x] Remover categorias e contas fictícias.
- [x] Usar estados vazios quando não existem dados funcionais.
- [x] Validar com `npm run lint`, `npm run build` e `git diff --check`.
- [x] Publicar a Fase A na `origin/main` no commit `b2cf768`.

## 7. Cliente API e autenticação do frontend — Fase 4

- [x] Criar cliente HTTP centralizado.
- [x] Criar tipos TypeScript para respostas e erros da API.
- [x] Implementar login, logout e consulta `/auth/me` no frontend.
- [x] Implementar interfaces de entrada, criação de conta, recuperação e redefinição de palavra-passe.
- [x] Apresentar logout funcional no Dashboard desktop e mobile.
- [x] Armazenar e enviar o token Sanctum segundo a arquitetura aprovada.
- [x] Tratar respostas `401`, `422` e erros gerais.
- [x] Criar provider comum de loading e erro de sessão.
- [ ] Testar expiração e revogação de sessão no frontend com interação real.

## 8. Leitura de dados reais

- [x] Ligar o frontend às listagens de cartões, faturas e operações.
- [x] Disponibilizar leitura tipada do detalhe de cartão.
- [x] Remover dados estáticos de fatura e últimos movimentos onde existe fonte API disponível.
- [x] Mostrar loading, erro e vazio baseados nos dados do utilizador.
- [x] Implementar a leitura frontend das páginas Movimentos e Programações, incluindo KPIs mensais de operações realizadas, filtros de estado e consulta de ocorrências.
- [ ] Validar o isolamento entre utilizadores no consumo da API com interação real.

## 9. Formulários concretos suportados pelos contratos atuais

Estes são os únicos fluxos de escrita que têm contratos backend confirmados neste momento.

- [x] Formulário de saldo inicial de cartão com distribuição dinâmica por fatura.
- [x] Distribuição integral do saldo inicial por faturas fechadas não pagas e fatura atualmente aberta.
- [x] Confirmação bloqueante para valores atribuídos a faturas fechadas; valores já pagos são removidos da distribuição.
- [x] Validação da soma das distribuições e teto da reconstrução por fatura.
- [x] Reconstrução opcional e compacta de compras únicas/parceladas, apresentando apenas a prestação atual (`n/total`).
- [ ] Formulário de compra parcelada.
- [ ] Distribuição da compra pelos ciclos.
- [ ] Resumo e confirmação da compra.
- [ ] Idempotência e tratamento de erros do envio da compra.
- [ ] Formulário de alocação de pagamento.
- [ ] Seleção de obrigações da mesma fatura.
- [ ] Validação de pagamento parcial.
- [ ] Formulário de reversão parcial ou total.
- [ ] Apresentação da operação original antes da reversão.
- [ ] Mapeamento de erros financeiros para mensagens contextuais.
- [ ] Garantia de que nenhum efeito financeiro é criado antes da confirmação.

## 10. Contratos ainda necessários

- [x] Definir campos e endpoints de contas (GET/POST implementados).
- [x] Definir campos e endpoints de categorias (GET/POST implementados).
- [x] Definir campos e endpoints de despesas (POST implementado).
- [x] Definir campos e endpoints de receitas (POST implementado).
- [x] Definir campos e endpoints de transferências (POST e confirmação de perna implementados).
- [ ] Definir permissões e ações por estado.
- [ ] Definir edição, cancelamento, eliminação e reversão contextual.
- [ ] Definir pagamento completo de faturas.
- [ ] Fechar políticas de faturas vencidas, ciclos anteriores e crédito negativo.
- [x] Fechar precisão monetária e arredondamento para o núcleo financeiro: `DECIMAL(19,4)`, aritmética decimal exata e apresentação half-up a duas casas (ARC-003).

Os contratos de criação de contas, categorias, despesas, receitas e transferências estão definidos e implementados no backend. Ações por estado, edição, cancelamento, eliminação e reversão contextual continuam condicionadas aos contratos e endpoints específicos; o frontend não deve inventá-los.

## Implementação frontend — Movimentos (Fase 2, branch `feature/movements-write-flows`)

- Os formulários de gasto, rendimento e transferência passaram a usar o read model real de contas/categorias ativas; foram removidas listas vazias fixas.
- Gasto/rendimento permitem estado `REALIZED` ou `PENDING`. Realizado envia conta + `effective_at`; pendente não envia conta e envia `planned_at`.
- Transferência envia uma operação única com pernas `OUT` e `IN`, cada uma com conta, estado e data própria, respeitando o contrato existente.
- Submissão usa os endpoints existentes, chave de idempotência, bloqueio de submissão duplicada, validação local e mapeamento de erros API para o formulário.
- Gasto/rendimento também permitem configurar uma programação recorrente dentro do mesmo formulário, com periodicidade e data de fim opcional; a criação da programação não cria operação efetiva nem lançamento.
- Após sucesso, o read model financeiro é atualizado e o utilizador recebe feedback contextual.
- Validação CI no commit `fc27911e5a69f29d8882a826f64f22d7ddada605`: Web CI passou `npm ci`, ESLint e TypeScript/Vite build ([run 45991947575](https://github.com/lc-curto/Orbe/actions/runs/45991947575)); PR Quality Gate passou ([run 45991947579](https://github.com/lc-curto/Orbe/actions/runs/45991947579)). QA manual do formulário permanece pendente.
- Edição, confirmação de movimentos pendentes na listagem, cancelamento, eliminação, reversão e menus contextuais continuam pendentes por dependerem de fluxos/endpoints adicionais. Não foram simulados.

## 11. Formulários comuns após os contratos

- [x] Implementar criação de gasto (realizado ou pendente) no formulário de Movimentos.
- [x] Implementar criação de rendimento (realizado ou pendente) no formulário de Movimentos.
- [x] Implementar criação de transferência com estado e data independentes para cada perna.
- [ ] Implementar criação e edição de conta.
- [ ] Implementar criação e edição de cartão.
- [ ] Integrar o saldo inicial à criação do cartão.
- [ ] Implementar pagamento de fatura.
- [ ] Implementar edição, cancelamento, eliminação e reversão conforme o estado.
- [ ] Implementar menus contextuais adaptativos.

## Decisão de execução — 2026-11-25

Antes de implementar os formulários concretos, o produto deve completar as subpáginas principais em modo de leitura. Esta ordem reduz retrabalho, permite validar a navegação e o `AppShell` em todos os tamanhos de ecrã e garante que cada página é ligada apenas aos dados e contratos já existentes.

A sequência de páginas/subpáginas é: Movimentos/Programações, Contas, Cartões e faturas, Rota Financeira, Relatórios e Configurações. Não existe página autónoma de Dívidas; os detalhes de obrigações são acessados a partir dos movimentos/faturas relacionados. Os formulários de escrita avançam respeitando os contratos backend confirmados.

**Estado anterior, supersedido pela implementação do PR #13 e pelas decisões funcionais posteriores:** nesta etapa de 25/11, a Rota ainda não tinha read model diário e não deveria usar projeções fictícias. O PR #13 implementou o read model diário real e a janela de 24 meses. A classificação fixa/variável foi implementada posteriormente na PR #37; a antiga proposta de classificação `EXCLUDED` e estimativa variável foi abandonada. A Rota utiliza apenas dados disponibilizados pelo utilizador.

## 12. Subpáginas

- [x] Implementar Movimentos e a aba Programações em modo de leitura.
- [x] Implementar a interface da Rota Financeira no PR #13 (integrado na `main`): desktop com 24 meses em grelha de três colunas e mobile com mês selecionado. Saldo diário/final e projeção são fornecidos pelo read model. A classificação fixa/variável foi implementada posteriormente na PR #37; não há estimativas baseadas em histórico.
- [x] Implementar e validar localmente a página Contas em modo de leitura (hierarquia do saldo total, secção As minhas contas e menu contextual por conta). Os saldos apresentados continuam condicionados aos dados/read model disponíveis.
- [x] Implementar Cartões e detalhe de faturas em modo de leitura (lista reutiliza hierarquia de Contas; faturas consultadas dentro do cartão selecionado; detalhe da fatura lista os movimentos associados, agrupados por dia e reutilizando a linha de Movimentos, sem filtros de estado).
- [x] Decisão de produto: descontinuar a página autónoma de Dívidas.
- [ ] Implementar consulta e liquidação de obrigações nos detalhes de movimentos/faturas, conforme os contratos aprovados.
- [x] Implementar Relatórios na branch `feature/reports-settings-ui-clean`: gráfico diário como bloco principal, ranking das cinco principais despesas por categoria e resumo mensal (receitas, despesas e resultado); sem KPIs, atividade por conta ou painéis de faturas/obrigações nesta iteração. Dados realizados, sem transferências nem projeções. QA visual/responsiva pendente.
- [x] Implementar Configurações na branch `feature/reports-settings-ui-clean`: layout de Perfil responsivo, 10 opções de moeda incluindo BRL (símbolo apenas) e preferência global de tema claro/escuro persistida localmente. QA visual/responsiva pendente.
- [ ] Garantir que operações com vários lançamentos aparecem uma única vez.

## 13. Testes e auditoria final

- [x] Testar invariantes financeiras básicas.
- [x] Testar compras parceladas sem duplicar despesas.
- [x] Testar pagamentos parciais.
- [x] Testar reversões parciais.
- [x] Testar autenticação e revogação de tokens no backend.
- [x] Testar isolamento de dados no backend.
- [ ] Testar o cliente API e os formulários no frontend.
- [ ] Testar desktop, tablet e mobile.
- [ ] Testar teclado, safe areas e rodapé fixo.
- [ ] Testar loading, erro, vazio e alterações não guardadas.
- [ ] Testar ações permitidas por estado.
- [ ] Testar fluxos completos de pagamentos e reversões pela UI.
- [ ] Auditar que nenhuma regra financeira foi duplicada no frontend.
- [ ] Auditar que o Dashboard não foi alterado.
- [ ] Auditar consistência entre documentação, API, frontend e modelo ER.
- [ ] Fazer commit final e publicar a versão aprovada.

## Próxima sequência de execução

1. Concluir CI da branch atual (lint + TypeScript/Vite build) e corrigir todos os erros antes de abrir PR.
2. Fazer QA visual/responsivo de Relatórios e Configurações em desktop, tablet e mobile; verificar loading, erro e vazio, navegação, seletor mensal e persistência local do símbolo.
3. Validar a regra pendente→realizado no frontend: sem destino no pendente; conta obrigatória na confirmação.
4. Implementar detalhes/ações de Movimentos e Cartões/faturas apenas depois de os contratos/read models associados estarem fechados, incluindo consulta/liquidação de obrigações.
5. Fechar contratos/read models financeiros pendentes (incluindo projeções) e implementar os formulários suportados.
6. Executar auditoria final e publicar a versão validada.

## Ordem de refatoração incremental das páginas

A refatoração é oportunista e acompanha a implementação de cada funcionalidade; não fazer uma refatoração transversal de todas as páginas de uma vez. Quando uma página for tocada por uma feature, aproveitar para melhorar a sua separação interna sem alterar comportamento, contratos API ou regras financeiras. Ordem de prioridade:

1. **Movimentos** — separar a orquestração da página, filtros/Programações e lógica de apresentação; manter `MovementRow` como componente partilhado e extrair lógica pura para `utils`/hooks quando houver ganho claro.
2. **Cartões** — separar lista de cartões, consulta/detalhe de faturas e seletores derivados; reutilizar `MovementRow` e não importar componentes diretamente de páginas de Movimentos.
3. **Contas** — separar lista, detalhe e conferência por conta quando os fluxos forem implementados; manter saldo e movimentos derivados dos read models/API, sem duplicar cálculos financeiros.
4. **Rota Financeira** — preservar os componentes/tipos/hooks/utilities já extraídos; ao implementar novos dados, isolar consultas e cálculo de projeção num serviço/read model testável, conforme contratos aprovados.
5. **Dashboard** — desktop e mobile já estão separados; ao ligar dados reais, retirar valores de apresentação hardcoded e dividir secções apenas quando houver responsabilidade independente, mantendo Dashboard como fotografia atual e sem projeções.

Em cada refatoração: confirmar comportamento atual, definir ficheiros afetados, fazer alteração pequena, reutilizar componentes existentes, executar lint/build e testes disponíveis, e comparar desktop/mobile. Não introduzir abstrações genéricas ou dependências sem necessidade demonstrável.

## Publicação e validação — 2026-11-26

- PR #5 foi integrado na `main` no merge commit `6b6efea51122de0d648ece393d7cc2e6a82e0f73`.
- O PR #7 (`feature/debts-primary-page`) atualiza o backend para destinos financeiros pendentes/realizados e corrige a UI: remove Dívidas como página/destino, elimina o placeholder, e fixa o FAB em **Novo gasto**, **Novo rendimento**, **Nova transferência** também na aba Programações.
- Validação backend local reportada pelo utilizador: **52 testes passaram, 217 assertions**; Pint `--test` nos 7 ficheiros PHP alterados passou.
- O Pint global continua a reportar **63 problemas de estilo em 98 ficheiros**; não foi aplicado formatting global para evitar alterações fora do escopo.
- Pós-merge: a referência global `RuntimeException` da migration foi corrigida e foi aplicada formatação nos controllers em commits `68ed3ea`, `eb2ecb3`, `9f67bb0` e `efe8df3`. Estes ajustes não alteram as regras de domínio; a suite não foi reexecutada após os commits remotos.
- CI após as alterações do PR #7 passou lint e build de produção na branch feature/reports-settings-ui-clean (PR #9, run 45880748947, commit `960c156`). A QA visual/responsiva continua pendente. O status Vercel anterior falhou por rate limit de deploy, não por falha de build.

## Regra de controlo

Este documento é um mapa de execução, não substitui as especificações funcionais, financeiras ou de arquitetura. Quando houver conflito, prevalecem `AGENTS.md`, as regras financeiras, a especificação funcional e as decisões aprovadas nos documentos de origem. Cada alteração relevante deve atualizar este estado no mesmo conjunto de alterações, sem marcar como concluído algo que apenas foi proposto.

## Navegação responsiva e entrada de criação — complemento 2026-11-26

- A ação **Mais** existe exclusivamente na bottom bar; não aparece na sidebar.
- A bottom bar é consistente em todas as páginas mobile/tablet e apresenta Início, Movimentos, Rota, Contas e Mais.
- **Mais** abre sempre o mesmo painel inferior integrado, com as três opções fixas e na mesma ordem: Cartões, Relatórios e Configurações.
- O painel Mais não apresenta perfil, notificações, logout ou opções dependentes da página atual. Ao selecionar uma página, navega e fecha; ao tocar novamente em Mais ou fora do painel, fecha.
- A sidebar apresenta todas as páginas, agrupadas em Principal, Gestão financeira e Ferramentas.
- Dashboard, Movimentos e Rota Financeira: FAB global (+) com as mesmas três opções, sempre na mesma ordem: **Novo gasto**, **Novo rendimento**, **Nova transferência**. Não varia conforme a página nem apresenta ações adicionais de dívida, programação ou projeção.
- **Gasto** é o termo de interface; a natureza técnica/financeira mantém `EXPENSE`/despesa. O meio de pagamento define se a operação gera efeito numa conta, fatura/cartão ou obrigação em aberto, conforme os contratos financeiros.
- Recorrência é uma configuração do fluxo de gasto/rendimento; não é uma quarta opção independente no FAB.
- Contas e Cartões mantêm ações de criação de entidade no contexto das respetivas páginas. Os formulários ainda indisponíveis devem comunicar isso sem criar dados fictícios.
- Não existe ação genérica **Nova dívida** no FAB nem página autónoma de Dívidas. Financiamento recebido ou registo de obrigação preexistente exige fluxo próprio ainda por especificar; obrigações ligadas a gastos são consultadas/liquidadas no contexto dos movimentos/faturas associados.
- Não existe ação **Nova projeção** no FAB: a projeção é calculada na Rota Financeira.
- Relatórios e Configurações não apresentam FAB quando não há ação de criação aprovada.
- O menu contextual `⋮` dos movimentos tem composição aprovada em `docs/03-interface-e-formularios.md`; a implementação e as ações por estado dependem dos contratos API pendentes.
- A linha de uma compra parcelada apresenta o valor da prestação do período; o valor total da compra só é mostrado ao abrir o detalhe. A indicação de prestações pagas é secundária/discreta.
- O menu contextual `⋮` dos movimentos tem hierarquia aprovada: Editar, Duplicar, ação de estado, ações específicas do tipo, separador e ação destrutiva final (Eliminar se elegível; Estornar para operação realizada). A composição está aprovada; contratos de permissões, transições, endpoints e fluxos de pagamento/estorno continuam pendentes.
- Ações sem formulário/contrato não são executáveis nem criam registos fictícios. Relatórios e Configurações têm interface implementada na branch feature/reports-settings-ui-clean; lint, TypeScript e build de produção passaram no CI atualizado (run 45975362442, commit 1e8a55b), enquanto QA visual no browser continua pendente. A página autónoma de Dívidas está descontinuada.


## Implementação frontend — Relatórios e Configurações (branch `feature/reports-settings-ui-clean`, PR #9, atualização 2026-11-27)
- Criadas páginas React/TypeScript dedicadas e integradas nas variantes desktop e mobile do shell existente.
- Relatórios usa o componente MonthSelector existente; a agregação de operações realizadas foi isolada em `features/reports/utils.ts`. Apresenta apenas dimensões suportadas pelos dados atuais. A análise de obrigações sem read model disponível é explicitamente indisponível; não há valores fictícios.
- Configurações apresenta os grupos aprovados. A preferência de símbolo é funcional e guardada no navegador; as opções sem contratos/painéis próprios são informativas, não ações simuladas.
- Regra aprovada: a alteração de símbolo não converte nem altera valores, dados, saldos, cálculos, escala ou precisão.
- Lint, TypeScript e build de produção passaram no CI da branch (run 45975451168, commit `71cff376`). A QA visual/responsiva em browser e a revisão final continuam pendentes antes de integrar na main.


## Organização frontend — branch `feature/reports-settings-ui-clean` (PR #9, 2026-11-26)
- Mantida a funcionalidade de Relatórios, Configurações e preferência de símbolo; a reorganização é estrutural, sem alterar contratos financeiros.
- `app/`: composição da aplicação, shell e estado/navegação global.
- `features/dashboard/`: Dashboard desktop (`pages/DashboardPage.tsx`), Dashboard mobile (`components/MobileDashboard.tsx`) e especificação visual (`specs/`).
- `features/`: páginas e componentes por domínio (auth, dashboard, movements, accounts, cards, financial-route, reports, settings, currency).
- `shared/components/`: seletor mensal reutilizável e componentes comuns.
- `features/movements/components/`: formulário de movimentos e linha de movimento partilhada com Cartões.
- `styles/` e `features/*/styles/`: CSS transversal e estilos separados por área; `index.css` apenas agrega os imports ordenados.
- `MobileDashboardSpec.tsx` foi movido para `features/dashboard/specs/` para separar a especificação visual da interface executada.
- Lint e build passaram no CI da branch (run 45880748947, commit `960c156`); QA visual/responsiva continua pendente. Não integrar na `main` antes da QA e revisão.


### Stack web — decisão (26/11/2026)

Tamagui foi removido da stack web. A interface utiliza React, TypeScript, HTML semântico, CSS e primitives próprias do design system em `web/src/design-system/primitives.tsx`. O tema global permanece baseado em `data-theme` e tokens CSS. Foram removidos Tamagui Provider/configuração/plugin, alias React Native Web e dependências Tamagui/react-native-web. A página de Configurações foi restaurada ao commit anterior à migração Tamagui; os restantes componentes que dependiam da biblioteca foram desacoplados de forma explícita.

**Validação CI:** `npm ci`, ESLint e build TypeScript/Vite passaram no run [45886977125](https://github.com/lc-curto/Orbe/actions/runs/45886977125). **QA visual desktop/mobile permanece pendente**.


### Correção responsiva da navegação (27/11/2026)

A primeira correção CSS não eliminou o problema observado em QA: as páginas eram montadas nas variantes desktop e mobile ao mesmo tempo, e os wrappers `Row` aplicavam `display:flex` inline. Em determinados breakpoints, isso permitia coexistência da sidebar, bottom bar e conteúdo repetido.

Correção estrutural:
- Desktop **> 1024 px**: variante desktop e sidebar; bottom bar e shells mobile ocultos.
- Tablet/mobile **≤ 1024 px**: variante mobile e bottom bar; layout desktop/sidebar ocultos.
- Wrappers responsivos usam elementos sem `display:flex` inline; CSS controla a visibilidade e o layout.
- A bottom bar usa as variáveis de superfície e borda do tema ativo.
- Os breakpoints das páginas e componentes foram alinhados ao limite de 1024 px.

**Validação:** ESLint e build TypeScript/Vite passaram no [CI run 45972363992](https://github.com/lc-curto/Orbe/actions/runs/45972363992), commit `80a308a`. QA visual em larguras 1440, 1280, 1024, 768, 390 e 320 px permanece necessária antes de integrar na `main`.


## Fase 1 — estabilização frontend e QA (iniciada em 2026-11-27)

A fase de estabilização parte do commit atual da `main` após os PRs #9 e #10. Não alterar regras de produto ou financeiras durante a QA visual; qualquer problema funcional descoberto deve ser registado e corrigido apenas dentro de um escopo explícito.

### Auditoria estática inicial

- A navegação global está configurada com sidebar apenas em desktop (>1024 px) e bottom bar em tablet/mobile (≤1024 px). O CSS e os wrappers responsivos usam este limite; a validação renderizada em browser continua pendente.
- **Dashboard — correção implementada na branch da Fase 1:** ganhos, gastos e despesas por categoria derivam agora das operações `REALIZED` com `effective_at` no mês selecionado. As categorias são agrupadas por categoria real (ou “Sem categoria”) e limitadas às cinco maiores. Não há valores de demonstração.
- O saldo disponível não é fornecido pelo read model atual; desktop e mobile mostram explicitamente **Indisponível**, sem estimativa frontend. O acesso às despesas por categoria encaminha para Movimentos; não promete filtro por categoria que ainda não existe.
- Os seletores do Dashboard e a Rota Financeira deixam de estar limitados a novembro/dezembro de 2026. A Rota inicia no mês corrente, sem alterar a regra de projeção nem inventar saldo final.
- A paridade desktop/mobile continua a exigir validação visual e interação em browser.

### Consistência de espaçamento — requisito da Fase 1

As capturas de Cartões, Rota Financeira e Relatórios mostram diferenças de margens externas, padding dos conteúdos e alinhamento dos blocos. Tratar como finding transversal de UI, não como correções isoladas por página.

- Definir/confirmar uma escala central de spacing tokens no Design System e reutilizá-la em todas as páginas.
- Padronizar o container de página: largura, alinhamento, gutter horizontal e espaçamento vertical entre título, descrição, filtros, conteúdo e navegação.
- Padronizar o padding interno de cards, painéis, tabelas e estados vazios; elementos equivalentes devem ter os mesmos valores.
- Remover valores arbitrários e overrides locais de `margin`/`padding` quando duplicam ou contradizem os tokens existentes.
- Permitir diferenças por breakpoint apenas quando justificadas pela responsividade, usando os mesmos tokens e regras previsíveis.
- Auditar Cartões, Rota Financeira, Relatórios e restantes páginas primárias lado a lado; verificar alinhamento das bordas dos conteúdos e consistência entre desktop/tablet/mobile.
- Não ajustar espaçamentos apenas para uma captura: corrigir a regra compartilhada ou documentar a exceção funcional.

**Implementação CSS na branch da Fase 1:** tokens centrais para gutters (32 px desktop, 24 px tablet, 16 px mobile), largura de conteúdo (1200 px), gap vertical (24 px) e padding de painéis (20 px desktop / 16 px mobile). Cartões, Contas, Relatórios e Rota usam containers e gutters comuns; exceções de densidade em linhas/tabelas mantêm-se intencionais.

**Continuação da estabilização:** `DashboardSections` partilha categorias, cartões e movimentos entre desktop/mobile; os movimentos do Dashboard passaram a usar `operation.id` como chave React estável. Os overrides redundantes de `!important` foram removidos do seletor mensal, dos filtros de pesquisa e de hover de Rota/Configurações/menu mobile. O alinhamento do cabeçalho de Movimentos foi consolidado no shell responsivo.

Critério de aceitação visual: confirmar no browser que as páginas seguem esta geometria sem overflow nem margens/paddings locais contraditórios nos viewports definidos.

### Política de refatoração oportuna e controlo de omissões — obrigatória

A política foi formalizada nos pontos de controlo do repositório:
- `AGENTS.md`: regra global, Gates A/B/C antes/durante/depois de cada alteração, práticas por stack e bloqueio de conclusão.
- `docs/04-arquitetura-modelo-e-auditoria.md`: padrões técnicos e refatoração incremental para React/TypeScript.
- `docs/03-interface-e-formularios.md`: regras de reutilização do design system, spacing e exceções de layout.
- `README.md`, `web/README.md` e `backend/README.md`: resumo operacional por aplicação.
- `.github/pull_request_template.md`: checklist obrigatória a preencher em cada PR, incluindo findings adiados e validações não executadas.

Para reduzir esquecimentos, o workflow `.github/workflows/pr-quality-gate.yml` valida automaticamente a descrição da PR: exige as secções obrigatórias e falha se houver checkbox por concluir. A checklist preenchida continua a ser uma declaração de revisão, não prova de execução; lint/build/testes e QA visual são barreiras distintas. A pessoa responsável deve assinalar e explicar pendências/N/A sem alegar execução. Nenhuma tarefa pode ser marcada como concluída se os gates forem ignorados ou se findings relevantes ficarem sem registo.

**Findings específicos da Fase 1:**
- A consolidação de spacing em `web/src/styles/app-shell.css` é uma primeira harmonização, não a auditoria final. Ainda é necessário reconciliar as regras antigas das features com os tokens e eliminar duplicação/contradições sem regressão visual.
- A revisão estática atual encontrou 60 declarações `!important` em `web/src/styles/theme.css` e quatro declarações de acessibilidade de movimento reduzido em `web/src/styles/base.css`. As declarações de tema são legado de compatibilidade entre estilos de tema e estilos de apresentação inline; não devem ser ampliadas. Migrar progressivamente os estilos inline para tokens/classes semânticos e remover cada override que deixe de ser necessário. A regra obrigatória está em `AGENTS.md` e `docs/03-interface-e-formularios.md`: `!important` é último recurso e cada nova ocorrência exige justificação explícita.
- A composição do Dashboard foi parcialmente unificada com `PageHeader` e `DashboardSections`; manter QA de paridade desktop/mobile e consolidar os KPIs quando a validação visual justificar.
- O `App.tsx` continua a concentrar navegação, estados e composição de páginas; a decomposição deve ser incremental, sem reescrita nem alteração de comportamento.

### Fase 1 — estabilização frontend: concluída e integrada

**Estado: QA visual aprovado e PR #11 integrado na `main`.**

- PR #11 foi merged em 27/11/2026. Merge commit: `d987e7ff1204328f775df3abd662db0da69244c6`.
- Commit final da branch de estabilização: `03b9b47e7777b7b21a9bdb6f3516bfde718790fc`.
- Web CI (ESLint, TypeScript e build Vite) e PR Quality Gate passaram no commit final.
- QA visual responsiva foi aprovado pelo utilizador após correções, incluindo o breakpoint de 320 px e a correção de visibilidade da página Movimentos acima de 1024 px.

#### Padrões e comportamentos aprovados

- Todas as páginas autenticadas usam os frames comuns `DesktopPageFrame` e `MobilePageFrame`.
- Todas as páginas usam o componente `PageHeader` para a estrutura comum de título/descrição/ações.
- Largura, gutters, alinhamento, ritmo vertical e safe area são centralizados no shell e nos tokens do design system; estilos de feature devem limitar-se às necessidades específicas do módulo.
- Seletor mensal no canto superior direito, na mesma linha do título, nas páginas que o apresentam.
- Rota Financeira: **um mês visível até 1024 px; janela de 24 meses (grelha de três colunas) acima de 1024 px**.
- Movimentos permanece visível no layout desktop acima de 1024 px, dentro do `DesktopPageFrame`.

A regra de reutilização dos frames, cabeçalho e tokens está formalizada em `docs/03-interface-e-formularios.md` e aplica-se também a páginas futuras.

#### Trabalho técnico que permanece como evolução, não bloqueio do QA aprovado

- Migrar progressivamente estilos inline/legados para tokens e classes semânticas, removendo overrides de tema que deixem de ser necessários. A política de `!important` mantém-se: último recurso, nunca como solução estrutural, com justificação explícita para novas ocorrências.
- Continuar a decomposição incremental de `App.tsx`, sem reescrita nem alteração de comportamento.
- Continuar a reconciliação de CSS legado com tokens quando houver alterações nas respetivas features, evitando regressões visuais.

Estas melhorias não alteram o estado de QA aprovado da Fase 1; devem ser tratadas como trabalho técnico incremental e registadas nas tarefas/PRs correspondentes.



## Acessibilidade global — sessão e tema

- Logout desktop acessível diretamente no rodapé da sidebar, inclusive recolhida.
- Logout em viewport mobile/tablet acessível pelo painel **Mais** da bottom bar.
- O controlo de tema é fornecido pelo `PageHeader` partilhado em todos os breakpoints; o botão duplicado do shell foi removido. Não existe implementação exclusiva do Dashboard.
- O painel **Mais** mantém o controlo de tema como alternativa, incluindo vistas de Configurações que ocultam o cabeçalho durante a navegação interna.
- A preferência continua a ser aplicada e persistida pelo `ThemeProvider` existente.
- QA visual em browser desktop/tablet/mobile ainda necessário após atualização da branch.

## Ajuste de composição do cabeçalho mobile/tablet

- O breakpoint mobile/tablet do Orbe é `max-width: 1024px`.
- No Dashboard, o cumprimento e o primeiro nome permanecem numa linha; nomes extensos são truncados de forma controlada.
- Não apresentar subtítulo ou texto auxiliar debaixo do título da página; a data não é renderizada como descrição do cabeçalho.
- O controlo de tema usa o `PageHeader` partilhado e fica alinhado à direita; não deve ser implementado isoladamente por página.
- O período do Dashboard fica numa segunda linha, com rótulo `Período` e seletor alinhado à direita.
- Cabeçalhos com ações de página (por exemplo, seletor mensal) mantêm essas ações e apresentam o controlo de tema de forma empilhada no lado direito em mobile/tablet, evitando sobreposição.
- A validação final em browser nos breakpoints (incluindo 320 px, 768 px, 1024 px e 1025 px) é necessária antes de aprovar o PR.

## Refinamento visual transversal — implementação inicial (27/11/2026)

- Iniciada na branch `feature/movements-write-flows`, PR #12, sem alterações na `main`.
- Adicionada `web/src/styles/visual-polish.css`, importada após os estilos existentes, para consolidar tipografia sans-serif, paleta verde-azulada, cartões/superfícies, controlos, navegação e FAB.
- Removidos estilos inline de fundo da moldura mobile da Dashboard e do cartão de saldo para permitir que o tema/tokens partilhados controlem a apresentação.
- A camada visual é uma primeira harmonização; ainda requer revisão de regressões, QA em browser e eventual ajuste de componentes com estilos inline legados.
- Não foram alteradas regras financeiras nem contratos API.
- Web CI (ESLint, TypeScript e build Vite) e PR Quality Gate passaram no commit de implementação c4483165. QA visual manual do utilizador permanece pendente.


### Refinamento transversal de interface — 27/11/2026

- Cabeçalho principal sem descrição ou texto auxiliar imediatamente abaixo do título, aplicado pelo componente `PageHeader`.
- Seletor de mês partilhado no padrão opção 2: mês abreviado + ano completo (`Nov 2026`), setas discretas nos dois lados, sem superfície/borda; removida a etiqueta redundante “Período” na Dashboard.
- Na Rota Financeira mobile, o resumo mensal fica antes dos filtros de visualização.
- Regras transversais de ordem de KPIs/cards, pesquisa e filtros, além dos critérios de light/dark mode, registadas em `docs/03-interface-e-formularios.md`.
- A correção de dark mode cobre também o shell mobile (`mobile-page-shell`), onde cards/KPIs e estados vazios não eram abrangidos por seletores anteriores.
- Estado desta revisão: implementada na branch do PR para QA visual manual; não integrada na main. A aprovação visual em diferentes larguras e temas continua pendente.


### Composição A do cabeçalho mobile — 27/11/2026

- Saudação/título à esquerda e botão de tema à direita na primeira linha.
- Mês abreviado + ano na linha seguinte, alinhado à esquerda; setas mínimas alinhadas à direita.
- Composição aplicada no PageHeader e MonthSelector partilhados para Dashboard, Movimentos e Relatórios.
- Rota Financeira mantém comportamento diferenciado: janela de 24 meses no desktop e mês único no mobile, sem duplicação.
- CI passou (Web CI e PR Quality Gate); validação visual manual do utilizador ainda pendente. Implementado na branch do PR #12, sem integração na main.


### Menu Mais mobile — refinamento transversal

- Corrigido estado selecionado simultâneo: quando Mais abre, a página subjacente não permanece destacada na bottom navigation.
- Reforçada a distinção do bottom sheet Mais com pega, borda superior teal, sombra e overlay/blur do conteúdo atrás.
- Cores de seleção da navegação passam a respeitar tokens de light/dark mode.
- Alteração na branch do PR #12; não integrada na main, pendente de QA visual manual.


### Padrão de cards financeiros e ícone Configurações

- Reutilizado o destaque verde do Dashboard nos resumos de saldo final da Rota Financeira (mobile), saldo total de Contas, total em dívida de Cartões e resumo da fatura selecionada.
- O padrão é aplicado por uma classe partilhada, com gradiente e cores explícitos que não mudam em dark mode. Não afeta cards secundários, listas ou tabelas.
- Ícone da página Configurações alterado de símbolo tipo sol para engrenagem, distinguindo-o do controlo de tema.
- Web CI e PR Quality Gate passaram no commit de implementação c4483165; QA visual manual pendente. Não integrada na main.

## Desktop visual consistency — PR #12

- Aprovada a proposta de desktop: sidebar alinhada à esquerda, cabeçalho e conteúdo mais compactos, melhor aproveitamento entre 1025 e 1199px.
- Implementação na branch feature/movements-write-flows: alinhamento da sidebar através de props dos primitives; geometria desktop por tokens partilhados; controlo de tema no PageHeader em todos os breakpoints; removido o botão duplicado do shell.
- Criada a variante partilhada orbe-financial-highlight-card no design system, aplicada ao saldo do Dashboard desktop/mobile e aos resumos financeiros aprovados. O tema escuro exclui esta variante das regras genéricas de superfície.
- Corrigidos os overrides important introduzidos na camada de polimento dos cards e removido o override duplicado do seletor de período da Rota Financeira.
- Finding legado: theme.css mantém 111 ocorrências `!important` preexistentes para superfícies, formulários e componentes mobile; navigation.css mantém 5 ocorrências de estados da navegação mobile. Impacto: a cascata é mais difícil de manter e estilos semânticos podem exigir exceções. Os seletores afetados pela sidebar desktop e pelo card de destaque foram corrigidos estruturalmente. Critério de remoção dos restantes: migrar cada componente afetado de estilos inline/hardcoded para tokens/classes semânticas e eliminar o override no mesmo PR de migração. base.css mantém 4 declarações no bloco prefers-reduced-motion, usadas como override de acessibilidade para respeitar a preferência do sistema. Não expandido para mobile nesta alteração desktop.
- Web CI (run 46012020608) e PR Quality Gate (run 46012020106) passaram no commit c4483165. QA visual manual em desktop e nos dois temas continua pendente; não integrado na main.

### QA visual — correção do painel de movimentos do dia

- Finding reportado durante QA: em dark mode, o bottom sheet mobile da Rota Financeira mantinha fundo claro enquanto textos e estados herdavam tokens escuros, causando baixo contraste.
- Causa: regra dark anterior estava condicionada ao ancestral `.main-content`; o modal mobile não garante esse ancestral.
- Corrigido em `theme.css` com superfície/foregrounds explícitos e estados de filtro/bordas theme-aware, sem alterar lógica ou markup funcional.
- Aguardar reteste visual do utilizador em dark mode; alteração na branch do PR #12, não integrada na main.

### QA visual — sidebar/menus dark mode

- Finding complementar: aplicar a mesma correção de contraste ao painel mobile “Mais” e ao popover de conta da sidebar desktop; não depender de herança do container principal porque o popover é renderizado em portal.
- Corrigido em `theme.css`: superfície opaca por token, foregrounds para textos/ícones, divisores, hover/focus e logout semânticos. Não altera navegação ou ações.
- QA visual manual em mobile e desktop, light/dark, pendente.

### QA visual — card de resumo em Movimentos

- Substituído o trio de KPIs independentes por um resumo financeiro no padrão de destaque partilhado: Resultado em primeiro plano e Ganhos/Gastos na linha inferior.
- A composição usa `orbe-financial-highlight-card` e estilos no design-system `financial-highlight.css`; removidos estilos antigos de KPI da página. Sem alteração no cálculo (operações realizadas, excluindo transferências) ou nos filtros.
- Pesquisa e filtros continuam depois do card. Testar responsividade e legibilidade nos dois temas antes do merge.

### Auditoria sistémica de dark mode — 27/11/2026

- Finding confirmado pelas capturas: formulário de Movimentos apresentava modal claro com input escuro em dark mode. Causa: portal + tokens de formulário estáticos inline + override global de input.
- Corrigido na camada partilhada: tokens do formulário ligados ao tema ativo; .orbe-input excluído do override global de input; superfícies, selected/hover/focus, botões, footer, backdrop e scrollbar harmonizados.
- Revisão de estilos em Dashboard, Movimentos, Rota, Contas, Cartões/Faturas, Relatórios, Configurações, navegação mobile/Mais e menus de conta; substituídos vários hardcodes de superfície por tokens semânticos e adicionados estados dark de contraste.
- Referência estética para menus/overlays: painel Mais — superfície opaca escura, borda/acento teal, texto claro, muted e tint de interação discreto. Dashboard balance highlight mantém gradiente verde aprovado.
- QA visual manual global ainda pendente. Critério: nenhuma superfície clara involuntária em dark; texto/ícones/placeholder/valores/estados legíveis; selected/hover/focus coerentes; modal/sheet/portal e scrollbar consistentes em light/dark e 320/768/1024/1025+ px.
- Não alterar lógica, dados, API ou navegação nesta auditoria.
### Formulários compactos — progressive disclosure e defaults negativos

- Criados no design system os componentes reutilizáveis OrbeDisclosure (secção recolhida por defeito, semântica nativa details/summary) e OrbeFormToggle (checkbox opt-in com label/descrição).
- Formulário de Movimentos simplificado: descrição, valor, categoria, conta (quando necessária) e data permanecem no fluxo principal; recorrência, estado pendente e detalhes da transferência ficam em disclosure.
- Princípio global registado: para decisões com impacto material, usar o estado mais seguro, reversível e de menor compromisso; não assumir consentimento/execução e exigir intenção explícita para avançar. Se faltar informação, não inferir nem executar.
- Movimentos de gasto/rendimento começam PENDENTES. O utilizador tem de ativar “Registar como realizado” para declarar que a operação já aconteceu; a conta só é exigida no estado realizado. Transferências começam com saída e entrada pendentes, cada uma com ação explícita “Registar ... como realizada”.
- Recorrência começa desligada. Data de fim e descrição opcional começam vazias. Ao ativar recorrência, o formulário mantém o estado conservador e não marca a operação como realizada.
- Seletores de categoria/conta/frequência passam a usar select nativo e acessível, evitando listas verticais extensas de opções. Estado vazio e seleção de destino dependente da origem têm mensagens explícitas.
- Datas e estados da transferência ficam recolhidos com resumo do valor predefinido; validações de data abrem automaticamente os detalhes. Erros de fim de recorrência abrem “Mais opções”.
- DateInput mantém apenas atalhos úteis Hoje/Ontem; removido “Escolher data” redundante, pois o input date já permite escolher.
- Sem mudança de API/payloads/regra de negócio. Cartões/Faturas não têm endpoint de atualização de cartão; a ação «Editar cartão» fica desativada até o contrato de edição ser implementado. A listagem apresenta detalhes expandidos no próprio cartão, barra discreta de utilizado/limite e abre a fatura atual ao tocar no cartão. A fatura atual inicia centralizada no carrossel touch, com cartões adjacentes parcialmente visíveis; ações de fatura usam dois botões de mesma dimensão em duas colunas.
- CI executado no commit anterior passou; após esta correção de defaults, CI deve voltar a executar e QA manual de estados pendentes/realizados em light/dark e 320–1024+ px continua necessário antes do merge.

## Decisão aprovada — formulário completo de gasto (2026-11-27)

O fluxo visual completo foi aprovado pelo utilizador e a interface base foi implementada no PR #12. A persistência de prestações por Conta foi acrescentada na implementação da PR #29; o estado atual de QA e integração está registado na secção PR #29 abaixo.

- Método: Conta ou Cartão; «A prazo» é modalidade, não método.
- Conta: modalidades Imediato, Data futura e Prestações. Data futura pode guardar conta prevista; plano de prestações por Conta não guarda conta prevista e seleciona a conta efetiva em cada pagamento.
- Em prestações por Conta, permitir marcar primeira prestação já paga e recolher conta efetiva + data efetiva. O pagamento inicial liquida a prestação sem duplicar despesa.
- Cartão: cartão + compra única/parcelada + número de prestações. Faturas/vencimentos calculados pelo ciclo; sem vencimento manual e sem checkbox de primeira prestação paga no formulário.
- Contas e cartões são carregados das entidades reais do utilizador; não são usadas opções mockadas.
- As modalidades ainda sem suporte API ficam bloqueadas no submit, evitando persistência parcial ou perda silenciosa.

### Trabalho restante no backend
1. Modelo ER/UML e esquema físico atualizados na implementação da PR #29 para plano, prestações e histórico de alterações.
2. Implementar serviços transacionais/idempotentes para plano parcelado e pagamento inicial opcional.
3. Alterar contratos API para gasto pendente com conta prevista e compra de cartão calculada pelo backend.
4. Persistir notas e distinguir data do gasto, vencimento e data efetiva.
5. Atualizar regras/read models de Movimentos, Contas, Cartões/Faturas e Rota Financeira.
6. Implementar testes de integridade, idempotência, arredondamento, ciclo do cartão e ausência de dupla contagem.
7. Ligar os contratos no frontend, remover os bloqueios das modalidades já suportadas e executar QA visual/funcional desktop, tablet e mobile.

Estado: UX aprovada; interface base implementada no PR #12; prestações por Conta implementadas na branch da PR #29, aguardando testes locais e revisão; recorrências e outras pendências mantêm-se.

---


## Estado atualizado — interface dos formulários de gastos e ganhos (27/11/2026)

**Interface implementada na branch `feature/movements-write-flows`; integração financeira completa ainda pendente.** Esta atualização substitui a indicação anterior de que o formulário ainda não tinha sido implementado. A documentação de UX aprovada permanece válida.

### Implementado na interface
- Gasto: Conta/Cartão; Conta com Imediato/Data futura/Prestações; quantidade e primeira prestação já paga; compra de cartão única/parcelada; campos de datas e contas contextualizados.
- Ganho: fluxo próprio recebido/pendente, sem seletor Conta/Cartão.
- Cartões e contas ativos provenientes do read model real.
- Notas opcionais no campo «Mais opções».
- Modalidades que ainda não têm contrato backend são bloqueadas na submissão, sem enviar payload incorreto nem simular persistência.
- Conta/Imediato e o fluxo existente de ganho continuam ligados aos endpoints já implementados.

### Pendências para tornar os formulários funcionais
1. **Modelo físico:** manter conta prevista apenas nas operações futuras que a utilizam; representar plano por conta, prestações individuais e auditoria das alterações; preservar compra de cartão e alocações automáticas.
2. **Serviços Laravel:** criação transacional/idempotente de plano e prestações; pagamento inicial opcional da primeira prestação; impedir duplicação de despesa e garantir valores/arredondamentos exatos.
3. **API:** ampliar contrato de gastos por Conta/Cartão e alterar criação de compras de cartão para receber cartão/data/quantidade, não alocações manuais de fatura; expor erros de validação por campo.
4. **Read models:** Movimentos mostra cada prestação por conta como operação individual; Contas mostra apenas efeitos realizados; Cartões/Faturas mostra compras alocadas e pagamentos; Rota Financeira projeta prestações pendentes e o total de cada fatura uma única vez.
5. **Ganhos/notas:** adicionar persistência de notas sem alterar o fluxo próprio de receita; confirmar data prevista/efetiva no contrato e read model.
6. **Testes:** isolamento por utilizador, conta/cartão ativo, idempotência, atomicidade, arredondamento residual, ciclos de fatura, primeira prestação paga, sem dupla contabilização, projeção vs saldo real.
7. **Frontend final:** ligar os novos contratos, remover bloqueios de modalidades suportadas, atualizar o read model após sucesso e tratar 422/erros de servidor sem fechar o formulário.
8. **QA:** executar testes backend, Pint nos ficheiros alterados, ESLint, TypeScript/build e QA manual desktop/tablet/mobile + light/dark.

### Sequência
Modelo e migrations → serviços transacionais/testes → API e read models → ligar frontend/remover bloqueios → QA local → revisão do PR. Não integrar na `main` sem validação explícita.


### Formulário de transferência — simplificação (2026-11-27)
- Implementado diretamente na main: formulário com valor, conta de origem, conta de destino e observações opcionais.
- Submissão representa transferência efetiva; ambas as pernas são enviadas como REALIZED com a mesma data efetiva automática do dia do registo.
- Removidos do formulário os estados independentes, datas editáveis e programação de transferência. O suporte técnico/API preexistente para estados por perna não foi removido.
- O seletor de origem limpa o destino quando a origem selecionada passa a ser a mesma conta; o destino exclui a conta de origem.
- Documentação funcional atualizada em docs/02-regras-financeiras.md e docs/03-interface-e-formularios.md.
- CI e QA visual/responsiva após esta alteração ainda precisam ser verificados.


## Rota Financeira — janela progressiva e otimização de leitura (27/11/2026)

Implementado no PR #13, branch `docs/financial-route-projection-rules` (integrado na `main`):

- Desktop apresenta 3 meses e avança a janela em blocos de 3; pré-carrega os 3 meses seguintes.
- Mobile apresenta 1 mês e pré-carrega o mês seguinte.
- Cache por mês no frontend, TTL de 60 segundos; meses em cache são reutilizados ao navegar. A cache é invalidada quando o read model financeiro de operações/faturas é atualizado.
- O pedido dos meses visíveis tem prioridade; pré-carregamento é separado, cancelável e uma falha de prefetch não remove os dados já visíveis.
- O backend materializa lançamentos realizados apenas dentro do período pedido; saldo de referência e saldo de abertura são agregados por SQL. Operações pendentes e faturas são limitadas ao horizonte solicitado e aos itens vencidos.
- Adicionados índices compostos de apoio às consultas por utilizador/conta/estado/data e utilizador/estado/data prevista.
- Somas acumuladas e pesquisa binária mantêm o cálculo diário sem varrer todos os lançamentos para cada dia.
- Filtro «Só dias com movimento» considera fluxos positivos de entrada/saída apresentados na Rota; dias só com transferências não são incluídos.

**Limitação de escala explicitamente registada:** o agregado de saldo de referência ainda percorre os lançamentos históricos elegíveis dentro do MySQL, embora não os hidrate individualmente em PHP. Para latência previsível com históricos muito grandes, falta implementar snapshots/checkpoints transacionais de saldo, com atualização atómica em todos os fluxos de escrita e reconciliação. Não usar cache persistente de saldo antes dessa garantia. O loader financeiro partilhado também continua a carregar todas as operações através de `GET /api/operations`, e a Rota resolve os IDs de detalhe a partir desse conjunto. Portanto, a leitura do endpoint da Rota está limitada por período, mas o carregamento inicial global ainda não está paginado. Próxima etapa recomendada: paginação por cursor e filtros SQL em Movimentos, seguida de read models agregados para Dashboard/Relatórios e detalhe de operações por IDs.

Histórico de validação anterior: CI Backend, Web e PR Quality Gate passaram no commit `631aa2e83246ebae3df93691b5593416773f6f31` (Backend CI `46062138308`, Web CI `46062138305`, PR Quality Gate `46062138314`). Este registo não substitui o estado atual acima. Para a PR #14, os checks automáticos passaram no commit `9f85f63887d2285517c5b64f499c6b9677b86a10`; os commits de documentação posteriores estão a ser revalidados. A PR #14 foi integrada e o QA visual manual foi aprovado pelo utilizador, conforme secção atual.


## QA de confirmação de movimentos — 2026-11-28

- `QaFinancialDataSeeder` é chamado por `DatabaseSeeder` e cria dados idempotentes para `test@example.com`.
- O seeder foi corrigido para que operações `PENDING` não tenham `account_id` nem `financial_entries` realizados. O fallback que reaproveitava um movimento chamado “Supermercado” foi removido; fixtures são localizadas apenas por chave de idempotência QA.
- Reexecutar o seeder repõe os casos QA como pendentes e remove os efeitos criados pela confirmação manual dessas fixtures, sem tocar em operações não QA.
- Foram adicionados dois movimentos de confirmação no mês corrente: `qa:pending:confirm-expense` e `qa:pending:confirm-income`, ambos sem destino efetivo e sem lançamento.
- Teste de regressão adicionado para garantir esses invariantes.
- Para repor os casos de QA localmente: executar `php artisan db:seed --class=DatabaseSeeder` dentro de `backend`. O seeder repõe os casos de confirmação como pendentes; não o executar em base de produção.
- QA da interface inclui gasto pendente em data futura com conta prevista, rendimento pendente e prestações por Conta. A conta prevista não altera o saldo efetivo; pagamentos de prestações escolhem conta/data efetivas. Compras de cartão seguem o fluxo de Cartões/Faturas. Notas continuam bloqueadas enquanto não existir persistência no contrato.

## Movimentos — cartões compactos (2026-11-29)
- Implementada na branch do PR #15 a apresentação por cartão individual: data/menu na primeira linha, descrição/valor na segunda e estado/ação contextual na terceira.
- Removida a categoria da linha principal; os filtros de categoria permanecem disponíveis.
- A ação de confirmação foi reduzida a um check verde sem texto, apenas para receita/despesa pendente; o formulário contextual existente continua a exigir conta efetiva e data.
- Read model de operações passa a incluir as contas das duas pernas de transferência para mostrar origem → destino. A transferência continua separada de receita/despesa e de modalidades de pagamento.
- Adicionados tipos TypeScript para pernas de transferência e teste de regressão do read model.
- `PURCHASE` é apresentado como «Cartão» porque é o tipo de operação de compra no cartão definido no domínio. O contrato ainda não expõe plano/número de prestações; «Parcelado» não é inferido e permanece dependente de evolução do read model/API.
- Validação automática passou no commit `dd7ea012cc459818117435242a498ec688d6417c`: Web CI (run 46297074547), Backend CI (run 46297074511) e PR Quality Gate (run 46297074601). QA visual manual em desktop/mobile, 320px e light/dark continua obrigatório; não fazer merge sem aprovação explícita.

## Correção — data efetiva, saldo e Rota Financeira (2026-11-29)
- A data efetiva de confirmação aceita hoje ou passado segundo o calendário usado pela validação atual: `max` no date input, `before_or_equal:today` na API e guarda equivalente no serviço de domínio. O timezone por utilizador ainda não está implementado; não afirmar que a validação já usa a zona local do utilizador.
- Correção de arquitetura após revisão: backend voltou a UTC global. Timestamps permanecem UTC; `effective_at` é date-only e não deve ser convertido. A validação “hoje” por timezone do utilizador ainda exige preferência de timezone no perfil; UTC fica como fallback até esse contrato existir.
- A confirmação permanece transacional: atualiza operação, cria uma única `financial_entry` na conta selecionada; `AccountBalanceService` reconstrói saldo dessa entrada e `FinancialRouteReadService` agrega o efeito na data efetiva dentro da janela pedida.
- Testes adicionados para rejeição de data futura sem mutação, atualização do saldo e presença do ID/valor na Rota após confirmação na data atual. Testes existentes ajustados para confirmar em data válida, mantendo datas previstas futuras onde aplicável.
- Dados já gravados como `REALIZED` com data futura não são alterados automaticamente, pois isso mudaria o histórico financeiro sem autorização. Se houver um registo legado assim, corrigir a data real de forma auditável; a preferência de timezone por utilizador ainda não está implementada; verificar a data efetiva do registo legado.
- CI passou no commit de código `52a9eb17cb9b34ced0db7769292d3171c0144f5c`, antes da correção posterior de timezone global para UTC. Reexecutar Backend CI, Web CI e PR Quality Gate no head atual antes do merge. QA funcional do utilizador continua pendente; não integrar antes da confirmação.


## Rota Financeira — ações do detalhe diário compartilhadas (2026-11-29)
- O modal de detalhe diário reutiliza `MovementRow` de Movimentos, incluindo a mesma aparência e ações contextualizadas; não existe componente financeiro paralelo para operações.
- A confirmação de gasto/ganho pendente recebe as contas do read model e usa o handler comum de `App`; sucesso chama o refresh financeiro e notificação existente.
- A data selecionada na Rota continua sendo contexto de consulta; confirmação usa a data efetiva escolhida no formulário da operação, respeitando as validações atuais.
- Faturas projetadas mantêm apresentação específica e não são confirmadas pelo endpoint genérico de operações.
- A alteração é frontend/documentação, sem mudança de contrato ou regra financeira. CI deve validar Web e PR Quality Gate; QA visual e funcional manual permanece necessário antes do merge.


## Ajuste de compactação dos cartões — 29/11/2026
- CSS compartilhado de `MovementRow` evita quebra de linha no título/valor e no status/metadado; textos secundários longos são truncados com reticências em telas estreitas.
- O valor monetário e o estado permanecem visíveis; o botão de confirmação mantém dimensão fixa e acessível.
- Próxima etapa deliberadamente futura: modal de detalhes compartilhado entre Movimentos e Rota, sem duplicar ações ou camada de dados. Definir acessibilidade e testes na etapa própria.


## Posição da ação de confirmação — 29/11/2026
- A ação de check para receita/despesa pendente foi movida da linha status/metadados para uma coluna alinhada à direita, diretamente abaixo do valor.
- Alteração feita no `MovementRow` compartilhado, válida em Movimentos e Rota; handlers e regra de confirmação permanecem os mesmos.
- Documentar/validar visualmente em larguras móveis e desktop; garantir valor e check alinhados, sem quebra horizontal, e status/conta sem interferência.

## PR #16 — Fase 2: concluir fluxos de escrita de Movimentos (2026-11-29)

**Estado: integrada na main.** O utilizador aprovou QA manual e CI no head final passou. Correções de despesa/rendimento e transferência preservam a origem e a cadeia de auditoria; observações permanecem fora do contrato.

## PR #16 — paginação de Movimentos e detalhe diário (2026-11-29)

- `GET /api/operations/page` implementa filtros SQL e paginação numerada: 25 itens em Movimentos e 20 no detalhe diário da Rota.
- O detalhe diário consulta a data diretamente; não depende do array global.
- A página é derivada dos filtros, pedidos são canceláveis e mudar filtros regressa à página 1.
- Contrato atualizado em `docs/06-contratos-api.md`.
- Limitação anterior: Dashboard e Movimentos ainda dependiam do loader global completo. PR #17 trata esse acoplamento.

## Atualização de encerramento — PR #16 (2026-11-29)

- QA manual dos fluxos incluídos foi executado e aprovado pelo utilizador.
- CI verde no head final `1b03ed937b8620e5cd3a2fd5feebab4c3238224e`.
- PR #16 integrada na `main`, merge commit `eb62aa458c493812076797e54f517b6fbb597e60`.
- A migração do loader global para consultas por ecrã é a etapa seguinte, sem alterar os contratos de saldo nem duplicar regras financeiras.

## PR #17 — read models por ecrã (2026-11-29)

**Estado: integrada na `main` (2026-11-30)**, branch `feat/screen-specific-read-models`.

### Objetivo
Reduzir o volume e o acoplamento do carregamento de operações, começando por Dashboard e Movimentos.

### Encerramento e integração
- QA manual desktop/mobile aprovado pelo utilizador.
- CI final: Web CI run `46390687935` e Backend CI run `46390688051` passaram; PR Quality Gate run `46390934892` passou após corrigir a descrição/checklist da PR.
- PR #17 marcada Ready for Review e integrada na `main` pelo merge commit `d8e0e6be0f6ee46c25b049333d771068d6a79fc7`.
- Documentação de README, arquitetura, contratos API e estado/plano foi atualizada na PR; esta secção regista o encerramento.


### Escopo
- Dashboard: resumo mensal agregado no servidor, top 5 categorias e quatro movimentos recentes.
- Movimentos: resumo mensal agregado e lista paginada; não depende do array global de operações.
- O array completo de operações só é carregado quando Cartões, Rota ou Relatórios estão ativos, pois esses ecrãs ainda dependem dele.
- Preservar precisão decimal, isolamento por utilizador e semântica de data já aprovada.
- Não introduzir cache persistente de saldos, snapshots, Redis, migrations ou alteração do motor financeiro nesta PR.

### Critérios de aceitação
- Dashboard e Movimentos não requisitam `GET /api/operations`.
- Dashboard usa `effective_at` para totais do mês e mantém os quatro movimentos recentes com a ordenação atual.
- KPI de Movimentos usa `COALESCE(transaction_at, effective_at, planned_at)`, conforme a semântica anterior.
- Resumos são agregados no SQL; montantes continuam strings DECIMAL.
- API respeita Sanctum e o utilizador autenticado.
- Testes backend, Web CI, lint, TypeScript/build, Quality Gate e QA desktop/mobile aprovados antes do merge.



### Ajustes incluídos durante QA
- Corrigido o namespace de `DateTimeImmutable` no filtro mensal de `GET /api/operations/page`.
- Edição de operação: datas futuras são permitidas quando o estado é `PENDING`; `REALIZED` mantém a validação de não permitir data futura. Mensagens de validação são genéricas, sem datas fixas no código.
- Detalhe diário da Rota: ação principal nomeada por natureza (`Confirmar recebimento`/`Confirmar pagamento`); botões Cancelar/Confirmar alinhados à direita, com responsividade e foco visível.
- CSS de confirmação consolidado após o QA: removidos overrides móveis redundantes; mantidos estilos escopados ao detalhe, alinhamento à direita e layout adaptativo.
- QA manual do utilizador aprovado para Dashboard, Movimentos, edição/confirmar movimento e detalhe diário da Rota, incluindo mobile/desktop.
- Refatoração localizada: estilos de confirmação ficam escopados ao detalhe da Rota; sem alterar handlers, contrato financeiro ou introduzir dependências.

### Refatoração oportuna — Gate A
- Remover a dependência redundante do array completo nas páginas que já têm endpoint paginado.
- Manter um hook de operações completo para páginas que realmente precisam de relações históricas.
- Reutilizar a API client e AbortController; sem nova dependência ou camada genérica.

### Findings adiados
- Cartões, Rota e Relatórios ainda requerem a leitura completa enquanto os seus contratos específicos não forem migrados. Critério: cada página passa a consultar os dados necessários com read model próprio; isso será fase posterior.
- Cursor pagination não é introduzida nesta PR; a lista atual já usa paginação numerada no servidor e o foco aqui é eliminar dependências globais desnecessárias.

## PR — paletas de cores nas Preferências (2026-11-30)

**PR #18 integrada na main em 2026-11-30**, merge commit 1ecb4f1f99a8756a65bea491b2499d70a7b4a42d. QA visual/responsivo foi confirmado pelo utilizador; Web CI e PR Quality Gate passaram.

- Três paletas nas Preferências, independentes do modo Claro/Escuro/Sistema.
- Persistência local em `orbe.color-palette`; preservar a chave `orbe.theme`.
- Tokens semânticos por paleta/modo; sem alteração de API, dados, regras financeiras ou dependências.
- Cores semânticas financeiras preservadas.
- Web CI e testes de tokens; QA manual das seis combinações, desktop/mobile e persistência antes de integrar.

- O registo acima descreve a primeira versão histórica de três paletas; foi substituído pela expansão para quatro identidades na PR de 2026-12-06.

## PR — quatro identidades visuais e cobertura Light/Dark (2026-12-06)

**Branch:** `feat/visual-theme-identities`, criada diretamente do merge da PR #28 na `main`.

### Implementação
- Quatro identidades: Obsidian (executivo), Paper (editorial), Pulse (digital) e Blush (pastel).
- Oito combinações completas, cada identidade com Light e Dark.
- Tokens semânticos abrangem superfícies, texto, bordas, primária, foreground, seleção, foco, hover, inputs e estados financeiros.
- ThemeProvider valida as novas identidades e migra valores antigos de `orbe.color-palette`: `navy-gold` → `obsidian`, `mint-coral` → `blush`, `cream-olive` → `paper`. As chaves `orbe.theme` e `orbe.color-palette` são preservadas.
- Design System passa a consumir variáveis CSS para as cores semânticas; Settings apresenta quatro opções em grelha responsiva.
- Overrides de Dark Mode deixam de fixar cores específicas da antiga identidade e passam a consumir tokens semânticos. Nenhuma API, regra financeira, migration ou dependência foi alterada.

### Validação automatizada
- Testes de tokens cobrem as oito combinações, contraste de texto/superfície, texto secundário, seleção, botões primários e estados de sucesso/perigo/alerta.
- Web CI: **aprovado** no head `24063711a0d57b9d6929dbbc4650432f9898fc1b` (100 testes Node, teste da projeção da Rota, ESLint, TypeScript e build Vite passaram).
- PR Quality Gate: **aprovado** no mesmo head.
- Uma execução inicial encontrou uma asserção de teste legada que esperava cores hexadecimais do toast em Dark Mode. A asserção foi atualizada para validar os tokens semânticos; a execução seguinte passou.
- Os comandos foram executados pelo GitHub Actions; não foi alegada execução local neste ambiente.

### Findings e limitações conhecidos
- `web/src/styles/theme.css` ainda contém 141 declarações `!important` herdadas; as cores fixas de identidade foram substituídas por tokens, mas a remoção integral exige migrar estilos inline/legados dos componentes correspondentes. Não foram adicionadas novas ocorrências.
- `web/src/styles/palette-refinement.css` mantém overrides de compatibilidade para a zebra da tabela da Rota Financeira. A remoção depende de eliminar os fundos por célula legados sem regressão visual.
- Cores hardcoded específicas de estados financeiros e superfícies de produto em folhas de feature permanecem exceções a auditar no QA visual; não devem ser confundidas com a identidade principal.
- A aprovação automatizada de contraste não substitui a validação de contraste de ícones, gráficos, bordas, elementos disabled e conteúdo real em browser.

### QA manual obrigatório antes de integrar
- [ ] Dashboard, Movimentos, Rota Financeira, Contas, Cartões/Faturas, Relatórios e Configurações nas oito combinações.
- [ ] Formulários, portais, modais, dropdowns, menus, tabelas, gráficos, badges e feedbacks nas oito combinações.
- [ ] Light/Dark: texto principal/secundário, placeholders, inputs, botões, seleção, foco, hover, disabled, erro e loading.
- [ ] Viewports 320, 375 e 445 px, tablet, desktop e larguras intermédias; sem overflow horizontal nem conteúdo cortado.
- [ ] Persistência após reload e migração de cada uma das três identidades antigas.
- [ ] Web CI, testes, lint, TypeScript, build e PR Quality Gate aprovados no head final.
- [ ] Revisão do diff e atualização final da documentação/findings após QA.


## Próxima etapa — cobertura semântica do saldo da Rota (2026-11-30)
- O modal de ajuda contextual da Rota Financeira foi implementado nesta PR conforme a referência visual aprovada; documentação em `docs/03-interface-e-formularios.md`.
- O modal descreve os quatro estados: Risco (vermelho), Atenção (âmbar), Protegido (azul) e Confortável (verde), e informa que a cor deve afetar somente o número do saldo, mantendo a zebra independente.
- **Ainda pendente:** implementar a aplicação efetiva das cores no saldo diário. Antes disso, localizar a classificação existente de gastos fixos/variáveis ou aprovar alteração de modelo/contrato. Não inferir cobertura apenas pelo sinal do saldo.
- A futura implementação não deve adicionar fundo de célula/linha, badges, filtros ou legenda fixa. Preservar a zebra atual.
- O modal contextual das outras páginas permanece pendente; escrever conteúdo específico por ecrã antes de o ligar ao ícone «i».


## Correção transversal de responsividade (2026-11-30)
- Adicionada contenção responsiva para telas de 320–445 CSS px, incluindo shell/conteúdo, cabeçalhos, filtros e linhas de movimento.
- Ícone de ajuda do `PageHeader` oculto quando não há conteúdo/ação contextual; a Rota mantém o ícone porque abre o modal aprovado.
- Validar em viewport real/emulação 320, 334, 375 e 445 px, além de tablet/desktop, antes de considerar QA concluído. Confirmar ausência de overflow horizontal da página e preservar scroll horizontal local dos filtros.
- A correção foi incluída na PR #18; Web CI run #1381 e PR Quality Gate run #714 passaram. QA visual manual foi validado pelo utilizador.


## Ajuste adicional — filtros mobile (2026-11-30)
- QA visual reportou chips de filtro cortados em Movimentos apesar dos cards ajustados.
- Corrigido CSS para viewport até 445 px: chips agora quebram em linhas e ficam todos visíveis, em vez de depender de scroll horizontal com scrollbar escondida.
- Teste `mobile-responsive-layout.test.mjs` atualizado para validar wrap/overflow visível.
- QA visual validado pelo utilizador; não permanece pendência de responsividade para esta entrega.


## Decisão atualizada — filtros mobile de Movimentos (2026-11-30)
- A decisão anterior de quebrar os chips em várias linhas foi revertida por preferência de UX.
- Manter os filtros numa única linha e permitir scroll horizontal local, com indicador de rolagem visível/perceptível.
- Testar toque/deslizamento e acesso a todos os chips em 320, 334, 375 e 445 px.

## Estado atualizado — filtros rápidos mobile (2026-11-30)
- Após nova captura, o comportamento foi ajustado para uma faixa horizontal com scroll táctil e scrollbar visível, evitando que chips seguintes pareçam simplesmente cortados.
- Tipografia compacta: 10 px até 360 px; 11 px de 361 a 445 px, mantendo área de toque mínima de 34/36 px.
- Teste de responsividade atualizado para validar scroll visível e escala tipográfica. QA visual em dispositivos/emulação foi confirmado pelo utilizador como validado.


## Modal da Rota — revisão visual (2026-11-30)
- Modal atualizado para remover o botão «Fechar» e manter apenas o «×».
- A legenda agora explicita «cores do saldo (coluna Saldo)» e declara que a cor é aplicada ao número dessa coluna, não ao fundo da célula nem à zebra.
- Teste de contrato do modal atualizado.


## QA final confirmado — PR #18 (2026-11-30)
- O utilizador confirmou que o QA visual/responsivo está validado.
- Considerar concluída a verificação manual pendente dos ajustes de responsividade e filtros mobile descritos nesta PR.
- Estado da entrega: documentação, testes automatizados, lint/build e QA visual validados; PR #18 integrada na main.


## PR #19 — modal de detalhe de movimento (2026-11-30)

**Estado: integrada na main.** Modal de detalhe partilhado entre Movimentos e detalhe diário da Rota, aberto pela descrição do movimento. Merge commit `7dd6e109963a6a3f409d6fcfda761eef29988ba5`.

- Reutiliza o contentor responsivo/close guard existente e os formulários de edição/confirmacão existentes.
- Abas Resumo, Histórico e Observações; limitações do contrato (histórico de eventos e notas não persistidos/devolvidos; número de prestações não identificado) permanecem explícitas, sem inventar dados.
- A PR foi integrada em 2026-11-30. O estado de QA descrito no corpo original ficou inconsistente com o merge; não tratar a pendência antiga como estado atual.

## PR #19 — agrupamento diário e correções de QA (2026-11-30)
- Movimentos: agrupamento por dia com contagem; clique em toda a linha abre detalhes, preservando o menu contextual e a confirmação.
- Dashboard: mesmo agrupamento, no máximo quatro movimentos; sem menu de edição/opções, somente confirmação de gasto/ganho pendente. Transferências e compras no cartão não ganham ações adicionais.
- Corrigida a reserva de largura da descrição para impedir sobreposição do valor.
- Bottom bar permanece visível no mobile durante scroll e sobre modais; modal sheet/dialog fica acima da área da navegação.
- QA manual era gate antes do merge; PR #19 foi integrada. Esta linha é histórica e não representa bloqueio atual.
- QA visual: compactar cartões da lista com menu contextual em posição absoluta, evitando altura excessiva e preservando espaço do valor.
- Corrigido seletor de refinamento de cartões que aplicava sombra/radius a elementos internos do cartão «Gastos por categoria» (título, subtítulo e botão de relatório).
- Variante compacta de MovementRow aplicada também ao Dashboard; menu contextual permanece oculto e as ações aprovadas não mudam.
- Corrigidos tokens de formulário para respeitar a paleta ativa (foreground de botão, superfície de input e hover derivado da primária).
- Modal de detalhes aplica explicitamente os tokens de superfície/texto/borda em claro e escuro; rodapé com 16 px de respiro inferior.
- QA visual Rota: corrigir o sheet «Movimentos do dia» em mobile para não ficar sobre/colado à bottom bar. Margem de 12 px acima da barra, 8 px laterais, cantos arredondados completos e altura máxima considerando nav e safe area.
- Ajuste final do rodapé do modal diário da Rota: separador e espaçamento acima da paginação, botões com largura mínima em desktop e layout responsivo em mobile; margem do sheet para a bottom bar ampliada para 20 px.
- Nova correção mobile da paginação diária: layout em grid de duas colunas; metadados alinhados numa linha, botões lado a lado e rodapé compacto. Com uma página, não renderizar botões nem indicador redundante «Página 1 de 1».
- Ajuste solicitado para paginação diária: remover intervalo de resultados; manter «Página X de Y» também para página única; indicador e botões alinhados numa linha única em telas pequenas. Com uma página, ocultar apenas os botões.
- Corrigido o rodapé da página Movimentos para evitar sobreposição entre a paginação e o botão flutuante de criação; espaço reservado responsivamente para FAB e safe area.


## PR #20 — ajuste final da paginação de Movimentos (2026-11-30)

**Estado: integrada na main.** Merge commit `afccc08502139beaeabbf4368155820394176e8b`.

- Rodapé de Movimentos: removido o indicador de intervalo «X–Y de Z» (ex.: «1–8 de 8»); manter apenas «Página X de Y» entre «Anterior» e «Seguinte».
- Paginação do detalhe diário da Rota e reserva de espaço para o FAB/safe area ajustadas.
- Web CI e PR Quality Gate passaram antes da integração.
- A descrição original do PR registava QA visual manual pendente; após o merge, confirmar/atualizar esse registo caso haja validação manual adicional.

## QA reprovado — PR #22: compra parcelada e consistência dos módulos (2026-11-30)

O utilizador validou a criação de uma compra de cartão de 100 € em 3 prestações e reportou os seguintes findings, todos bloqueantes para integração:

1. Precisão/formatagem monetária: valores de cartão apresentados com escala decimal bruta (ex. `2000.0000`) devem ser formatados pela moeda ativa; cálculo de alocações usa unidades decimais exatas, sem aritmética de ponto flutuante.
2. Rota Financeira: excluir operação `PURCHASE` e créditos de cartão do detalhe diário; a Rota apresenta a fatura no respetivo vencimento, evitando duplicar a compra.
3. Movimentos e Dashboard: uma compra continua sendo uma operação única na data da compra, mas o valor apresentado na linha, resumo mensal, categorias e últimos movimentos deve ser a alocação da fatura correspondente ao mês selecionado, não o total da compra nem sempre a primeira prestação. O total original permanece no detalhe.
4. Detalhe da compra: alocações paginadas em 5 itens por página, sem renderização ilimitada (ex. 120 prestações).
5. Navegação: mudar de página pela sidebar ou bottom bar com diálogo aberto pede confirmação; cancelar mantém página e diálogo; confirmar fecha os overlays e descarta alterações não guardadas.
6. Cartões: faturas apresentadas como cards independentes, sem estilos nativos de botão, e mês da fatura determinado por `period_end`.

Correções aplicadas na branch da PR #22: valor de alocação por mês/fatura em unidades decimais, resumo mensal por período da fatura, filtro de compra no detalhe da Rota, paginação de alocações no detalhe, confirmação de descarte na navegação e revisão de estilos/labels de faturas. Testes automatizados adicionados/atualizados; CI do head `3eedd69` verde (Laravel tests, Pint, Web lint/build e checklist de refatoração). QA visual do utilizador ainda por repetir.

- Requisito explícito adicional de QA: não impor máximo fixo de prestações. A PR #22 removeu o limite 600 do controller/service, calcula a divisão em cêntimos incrementalmente e mantém a paginação na leitura/detalhe. Cada prestação tem de ser positiva; teste de regressão criado para 601 prestações.


## Ajuste visual Cartões/Faturas — PR #22
- Cartão na listagem: toque no corpo abre diretamente Faturas; «Detalhes» expande o resumo no próprio cartão. A barra indica proporção utilizada do limite e apresenta valores de utilizado/limite.
- Faturas: ao entrar, selecionar preferencialmente a fatura «Aberta»; se não existir, usar «Fechada», depois «Previsão» ou a primeira disponível. Centralizar a seleção inicial no carrossel e deixar visíveis partes das faturas adjacentes como affordance de swipe.
- Ações da fatura dependem do estado: fatura fechada mostra «Pagar fatura»; fatura aberta mostra «Adiantar pagamento»; fatura prevista não mostra ação de pagamento. Os botões permanecem desativados até existir o fluxo/API de liquidação; não simular pagamento.
- O painel de fatura apresenta os movimentos nas abas «Compras a pronto» e «Parcelamentos», sem ação redundante «Consultar movimentos» nem menu «Opções de pagamento».
- Ordenação do carrossel por `period_end` crescente: faturas anteriores à esquerda e futuras à direita. Centralização feita no próprio container horizontal, sem deslocar o scroll vertical da página. Os três pontos do cartão permanecem ancorados no canto superior direito ao expandir detalhes.
- Desktop: carrossel adaptado para espaço maior, mantendo a fatura selecionada centrada e navegação horizontal.


## QA reprovado — ajustes finais Dashboard/Cartões (2026-11-30)

Findings do utilizador após validação visual:
1. Dashboard deve apresentar a alocação da prestação correspondente ao mês/fatura, nunca o valor total da compra; a correção deve abranger resumo mensal, categorias e últimos movimentos.
2. Menu de três pontos no cartão permanece fixo ao expandir detalhes.
3. Carrossel ordenado cronologicamente, mês futuro à direita; scroll horizontal não pode bloquear o scroll vertical.
4. Remover ações redundantes de consulta de movimentos e opções de pagamento.
5. «Pagar fatura» para fechadas, «Adiantar pagamento» para abertas e nenhuma ação para previsão; enquanto API de liquidação não existir, ação desativada e explicitamente indicada.
6. Rever contraste e superfícies do tema escuro.

Correções em andamento na PR #22; integração bloqueada até CI e QA visual aprovados.


## Apresentação da data das prestações de cartão — 2026-11-30
- Dashboard, Movimentos e detalhe da fatura apresentam a data de cada prestação calculada a partir da data original da compra; a compra continua a ser uma única operação.
- O índice da prestação é apresentado de forma compacta (`2/3`), sem rótulos redundantes como “data da prestação” ou “compra original”.
- A data mensal preserva o dia da compra; se o mês não tiver esse dia, usa o último dia do mês (31/01 → 28/02 → 31/03).
- A competência da fatura continua a determinar o ciclo e o montante atribuído; a data de vencimento da fatura permanece independente da data apresentada na linha.
- Testes de regressão acrescentados para cálculo mensal, apresentação e ajuste de fim de mês. CI e QA visual mobile/desktop pendentes após estes commits.

## Padrão compartilhado de linha de movimento — 2026-11-30
- MovementRow passa a usar hierarquia visual única em todas as superfícies que reutilizam o componente: primeira linha com descrição e menu de três pontos; segunda linha com estado/contexto, ação de confirmação quando aplicável e valor alinhado à direita.
- O check de pagamento/recebimento aparece apenas em operações pendentes elegíveis; continua a abrir o fluxo de confirmação existente, sem marcar como pago diretamente.
- A linha usa truncamento responsivo para descrição e contexto, preservando valor e ações em ecrãs estreitos.
- A regra aplica-se a Movimentos, Dashboard, Cartões, Rota Financeira e detalhes que renderizam MovementRow; componentes específicos que não reutilizam MovementRow mantêm o seu layout próprio.
- Para compras parceladas, o contexto mostra apenas o índice n/m; a data exibida é a data calculada da parcela, sem o prefixo “Prestação” nem “Compra original”.
- Teste de regressão verifica a ordem dos elementos e o uso do CSS compartilhado. CI e QA visual mobile/desktop pendentes após estes commits.
## Detalhes de compra parcelada — paginação de prestações — 2026-11-30
- A lista de prestações saiu do separador Resumo para um separador dedicado Prestações (visível apenas em compras no cartão), mantendo o resumo compacto.
- A listagem é paginada no servidor com 10 alocações por página. Navegação explícita Anterior/Seguinte, intervalo exibido (ex.: 1–10 de 120) e página atual/total; não usar scroll infinito nem carregar todas as prestações no cliente.
- A consulta só é executada quando o separador Prestações está ativo e é cancelada ao sair/trocar de página ou fechar o detalhe.
- Cada linha mostra cartão, mês da fatura, vencimento, índice da prestação e valor. O índice é calculado a partir da posição paginada e total retornado.
- Testes cobrem separador dedicado, tamanho da página, query per_page, ciclo de carregamento e navegação. QA visual mobile/desktop e CI após os commits permanecem obrigatórios.
## Simplificação do detalhe de compra parcelada — decisão atualizada — 2026-11-30
- A decisão anterior de listar e paginar prestações no detalhe foi substituída: não listar prestações, não usar paginação e não fazer consulta adicional de alocações ao abrir o detalhe.
- O Resumo mantém o número total de prestações e apresenta um texto compacto orientando consultar cada prestação na fatura do respetivo mês.
- A fatura do cartão permanece a fonte de consulta do lançamento individual de cada prestação.
## Redistribuição visual do detalhe de movimento — 2026-11-30
- Removidos os cards fragmentados de Valor/Estado/Tipo/Prestações e o card separado Parcelamento.
- O detalhe usa um bloco principal com valor em destaque, estado e tipo em linha secundária.
- Metadados ficam em grade compacta de duas colunas; Descrição ocupa a largura completa.
- Para compras parceladas, o número de prestações fica junto dos metadados e uma nota curta orienta consultar a prestação na fatura mensal. Não há card adicional nem listagem.
- Manter responsividade mobile, truncagem/overflow seguros e hierarquia visual consistente para todos os tipos de movimento.
## Simplificação do modal Movimentos do dia na Rota — 2026-11-30
- Cabeçalho com data curta, mantendo o ano, para reduzir quebra de linha no mobile.
- Os movimentos já estão agrupados por dia no modal; ocultar a data individual em cada MovementRow.
- Linhas de movimento mais compactas dentro do modal, sem alterar o padrão reutilizável do MovementRow fora desse contexto.
- Não renderizar paginação quando o resultado cabe numa única página.
- Quando houver várias páginas, paginação numa única linha: intervalo, página atual/total e controlos compactos anterior/seguinte.
- Modal com cabeçalho e filtros fixos no topo; lista ocupa a área rolável. Filtros ativos seguem a cor de tema.

## Menu de ações no modal da Rota — 2026-11-30
- Ao abrir o menu de ações de um movimento, elevar o movimento e o menu acima dos movimentos adjacentes.
- O menu deve ficar acima do ícone de confirmação de pagamento/recebimento, sem sobreposição visual.
- Fechar o menu ao clicar/tocar fora da área do menu ou ao pressionar Escape.
- A regra de clique externo é reutilizável no componente de movimento, não exclusiva da Rota.


## PR #25 — integração dos read models após liquidação de faturas (2026-12-01)

**Estado: integrada na `main`** por merge commit `b8c7e24896ece4975c93f8c83ac083ff645f695e`. CI Web, Backend e PR Quality Gate passaram no head final; QA visual/funcional desktop/tablet/mobile, claro/escuro foi concluído e aprovado pelo utilizador. Esta atualização supersede as notas históricas que indicavam revisão/CI/QA pendentes e as notas da PR #17 sobre dependência do conjunto global de operações.

### Contrato financeiro aprovado
- Compra no cartão: uma despesa original; Cartões/Faturas aumenta a obrigação; Contas não altera caixa; Rota projeta a fatura uma única vez.
- Pagamento parcial: não cria despesa; reduz a obrigação e o saldo da conta; Rota projeta apenas o saldo em aberto.
- Pagamento total: não cria despesa; liquida a fatura e reduz o saldo da conta; Rota não projeta a obrigação já liquidada.
- Reversão do pagamento: não cria despesa; recompõe a obrigação e o saldo da conta; Rota recompõe a projeção.
- Transferência: mostra origem e destino, sem receita/despesa artificial; altera as duas contas e tem efeito líquido zero no total.

### Implementação desta PR
- Rota Financeira recebe do seu endpoint as operações e faturas referenciadas pelos dias da projeção; deixa de depender do array global de operações para resolver os IDs.
- Cartões/Faturas consulta as prestações da fatura selecionada pelo endpoint paginado `GET /api/installments`; a lista apresenta 25 itens por página com navegação **Anterior/Próxima** e indicador de página.
- Relatórios consulta `GET /api/operations/page?month=YYYY-MM` e percorre as páginas do mês selecionado, sem carregar o histórico global.
- Refresh financeiro invalida a cache da Rota após confirmação, edição, pagamento ou reversão.
- Testes de regressão cobrem índice da prestação, detalhe do read model da Rota e alteração da obrigação projetada após pagamento parcial e reversão.

### Fora do escopo
Devoluções/cancelamentos avançados, prestações por conta, recorrências e catálogo padrão de receitas permanece pendente de aprovação. A estimativa de receitas/despesas por médias históricas foi descartada. Não iniciar a Fase 3 antes do fecho da Fase 2.

## PR #25 — Rota Financeira: detalhe diário e ajustes (2026-12-01)

- O saldo inicial de uma conta é registado na criação, é imutável diretamente e não constitui receita nem despesa. Correções posteriores exigem fluxo de ajuste/correção rastreável; endpoint/UI de ajuste manual de saldo de conta ainda não está exposto.
- O saldo inicial deve ser consultável no detalhe do dia através do filtro **Ajustes**, sem contaminar os totais de ganhos/gastos. A alteração do saldo projetado deve ter uma origem visível no dia em que produz efeito. O fluxo de ajuste manual de saldo de conta está especificado, mas o endpoint/UI ainda não está exposto; não permitir edição direta nem simular o ajuste como receita/despesa.
- O filtro **Todos** mostra o conjunto de operações do dia fornecido pelo read model da própria Rota. Os filtros e a paginação são aplicados sobre essa lista, evitando divergência entre uma consulta não filtrada e uma consulta de receitas.
- Os filtros do detalhe diário devem adaptar-se a mobile e desktop sem scroll horizontal obrigatório; em telas estreitas, usar grelha com quebra de linha e alvos de toque adequados.
- Critério de QA dos seeders: nenhuma operação REALIZED pode ter effective_at posterior à data atual do teste. Operações futuras permanecem PENDING.
- Testes de regressão acrescentados para a presença do saldo inicial no detalhe diário, exclusão de receitas/despesas e consulta não filtrada por tipo.


## Processo de validação de PR — checklist do Quality Gate
- A descrição de cada PR deve conter os títulos literais exigidos pelo workflow `.github/scripts/check-pr-checklist.mjs`, incluindo `## Refatoração oportuna — checklist obrigatório`, `**Findings adiados / exceções`, `**Comandos e resultados:` e `**Validações não executadas / limitações:`.
- Todos os itens do checklist devem estar marcados; quando algo não se aplica, marcar como concluído e explicar N/A na secção de validação/findings. Alterar a descrição não atualiza retroativamente o payload de um job já iniciado; para validar a descrição atual, é necessário um novo evento de PR.


## Correção — reversão agregada de pagamento de fatura
- A ação de reversão da fatura passa a criar uma única operação `PAYMENT_REVERSAL` pelo total revertido, associada ao pagamento original.
- As alocações individuais continuam registadas como detalhe contabilístico, sem aparecer como movimentos independentes.
- Teste de regressão: reverter um pagamento alocado a três compras deve criar uma operação de reversão, três alocações de reversão e efeitos totais iguais ao pagamento; retry idempotente não duplica.
- Registos antigos criados pela implementação fragmentada não são automaticamente consolidados; para QA, limpar os dados anteriores e executar o seed controlado antes de validar a correção.


## PR #28 — ajuste do plano de prestações em devoluções

- Autorizada a criação de estrutura persistente para ajustes do plano, sem alterar migrations anteriores.
- Criadas tabelas purchase_plan_adjustments e purchase_plan_adjustment_items, mais a ligação opcional financial_entries.purchase_plan_adjustment_item_id.
- Implementados os serviços/modelos para manter, reduzir ou cancelar prestações futuras elegíveis dentro da mesma transação do reembolso.
- Regra de não duplicação: no ajuste reduzido/cancelado, o crédito é refletido nas prestações afetadas; não é criado crédito genérico adicional na fatura. Se o reembolso foi recebido em conta, a entrada de caixa é registada separadamente.
- Testes de integração adicionados para redução e cancelamento. Execução local não realizada neste ambiente; CI e QA manual continuam obrigatórios.
- Limitação conhecida: redução de prestações usa um valor uniforme para as prestações futuras elegíveis; valores irregulares não suportados nesta primeira versão são rejeitados se não fecharem exatamente com o valor devolvido.


## PR #29 — prestações por conta (em implementação)

**Branch:** feat/installments-by-account  
**Estado:** implementação em curso; não abrir PR até revisão estática e conjunto de alterações coerente. O utilizador executa os testes locais antes da validação final dos CI.

### Escopo
- Criar despesa parcelada por conta, sem cartão, com cálculo e calendário controlados pelo backend.
- Gerar uma operação EXPENSE individual por prestação e apresentar cada uma na listagem normal de Movimentos.
- Permitir primeira prestação já paga, pagamento integral individual, pagamento antecipado, reversão e reorganização apenas das prestações futuras.
- A conta é escolhida em cada pagamento. Não existe conta prevista obrigatória no plano.
- Preservar Movimentos como histórico/execução e Rota Financeira como projeção; não misturar os dois conceitos.
- Reutilizar MovementRow, MovementDetailsModal e o formulário de Movimentos. Não criar página, menu ou separador específico para prestações.
- Os filtros de tipo da listagem são Todos, Despesa, Receita, Cartão de crédito, Transferência e Parcelamento; os filtros de estado permanecem separados.
- Atualizações do plano preservam prestações pagas e pendentes vencidas, mantêm a quantidade futura e guardam auditoria por prestação.

### Implementação já registada na branch
- Migration e modelos para installment_plans e installments.
- Operações individuais, criação/pagamento/reversão e serviço de reorganização futura com BCMath e histórico de alterações.
- Endpoints de plano/prestações, pagamento, reversão e atualização futura.
- Formulário de Movimentos integrado, detalhe do movimento com pagamento/reversão/simulação e filtro de tipo na listagem.
- Read model de Movimentos carrega o contexto do plano; a Rota continua sem depender da paginação de Movimentos.
- Testes backend e testes estáticos web adicionados; execução local ainda não realizada neste ambiente.

### Próximos passos obrigatórios
1. Rever contratos, migrations, constraints, idempotência, concorrência e isolamento por utilizador.
2. Rever testes de split em cêntimos, âncora mensal 31→28→31, pagamento inicial, pagamento antecipado, reversão e alteração apenas futura.
3. Rever Movimentos, Rota, Dashboard e saldos para impedir duplicação entre obrigação pendente e lançamento efetivo.
4. Atualizar documentação e executar revisão estática completa antes de abrir a PR.
5. O utilizador executa QA local; corrigir findings; verificar Backend CI, Web CI e PR Quality Gate; só integrar após aprovação explícita.


## PR #31 — correção da distribuição e propagação da dívida de cartão (2026-12-09)

- A dívida inicial pode ser distribuída por faturas anteriores, atuais e futuras; cada valor é informado individualmente e a soma tem de fechar exatamente com o saldo declarado.
- Faturas futuras são ciclos PLANNED, mas podem conter obrigações já contraídas que integram a dívida declarada.
- A reconstrução de uma compra cria um plano único e associa as prestações a cada ciclo futuro por card_opening_balance_reconstruction_installments; não cria lançamentos financeiros duplicados.
- A soma das prestações reconstruídas por fatura é limitada à distribuição dessa fatura. Prestações anteriores à posição atual não são reintroduzidas como dívida.
- Confirmação de fatura fechada passa a confirmar o saldo restante informado, permitindo representar saldos parciais sem alocar pagamentos a compras individuais.
- PR #31 integrado na main; QA funcional automatizado/manual concluído e aprovado pelo utilizador. O estado dos checks de CI deve ser consultado no PR/commit e não é inferido a partir da aprovação funcional.

### Estado consolidado após PR #31

| Área | Estado comprovado/documentado | Observação |
|---|---|---|
| Saldo inicial de cartão e distribuição integral por faturas | Integrado na main | Valores por fatura fecham exatamente com o saldo declarado. |
| Reconstrução de compras e planos parcelados | Integrado na main | Proveniência ligada às distribuições existentes; sem duplicação de obrigações. |
| Associação das prestações atuais/futuras aos ciclos | Integrado na main | Prestações anteriores permanecem históricas e não recriam faturas. |
| Apresentação dos itens reconstruídos em Movimentos | Integrado na main | Informação de proveniência; não é uma nova compra financeira. |
| Exclusão de itens reconstruídos de totais e projeções | Regra financeira documentada e coberta pelos critérios de QA | Não somar à dívida agregada, KPIs, saldo de contas ou Rota. |
| QA funcional do PR #31 | Aprovado pelo utilizador | QA funcional concluído após integração. |
| CI do PR #31 | Não reclassificado por este registo | Consultar os checks do commit/PR se for necessário registar o resultado exato. |

O PR #31 está integrado na main. O estado de QA pendente registado na nota original foi substituído por QA funcional aprovado. Esta atualização documental não altera nem reabre o PR de código.

### Estado da Fase 2 após PR #31

| Capacidade | Estado |
|---|---|
| Gestão de cartões, saldo inicial e reconstruções | Implementado, integrado e QA funcional aprovado no PR #31 |
| Compras de cartão, prestações, faturas e liquidação | Integradas em PRs anteriores; manter os critérios e limites específicos registados neste documento |
| Devoluções e ajustes de plano de prestações | Integrados no âmbito do PR #28; não confundir com reconstrução de saldo inicial |
| Planos de prestações por conta | Especificados e parcialmente implementados conforme os PRs/commits registados; não declarar a Fase 2 globalmente concluída por causa do PR #31 |
| Correções manuais do saldo inicial de conta | Pendente de endpoint/fluxo público, conforme registo arquitetural |
| Restantes itens de Fase 2 | Continuam pendentes até implementação integrada e QA explícito |

Critério de estado: especificado não significa implementado; implementado numa branch não significa integrado; integrado não significa QA aprovado. Só usar concluído quando código integrado, CI aplicável e QA exigido estiverem confirmados.


## Atualização — definição funcional de Movimentos e refatoração MUI (2026-12-15)

### Decisões de produto/UX consolidadas
- Movimentos é o centro unificado de registo, consulta e gestão das operações, destinado a resolver necessidades hoje controladas em folhas de cálculo.
- A aba Programações foi descontinuada; não criar página independente de recorrências.
- A gestão de faturas permanece em Cartões/Faturas; Movimentos apresenta liquidações vinculadas ao cartão e à fatura/ciclo.
- Cada liquidação de fatura identifica obrigatoriamente cartão, fatura, conta de origem, data e valor pago. Pagamentos parciais mantêm a relação com a mesma fatura.
- A listagem reúne receitas, despesas fixas/variáveis, prestações por conta, compras/alocações de cartão, recorrências/ocorrências, transferências e liquidações, com apresentação contextual e sem duplicar efeitos.
- Compras de cartão mantêm uma única operação original; a linha mensal apresenta a alocação/prestação correspondente ao ciclo, sem criar operações artificiais. O detalhe preserva total original e relações.
- Clique na linha abre detalhe contextual partilhado. Edição, pagamentos, recebimentos, cancelamentos e reversões reutilizam os fluxos/componentes existentes.
- Um único FAB (+) fixo no canto inferior direito é a entrada de criação da página.
- A direção de trabalho para os indicadores é regime de competência. As regras específicas de reconhecimento por tipo continuam em definição e não devem ser implementadas por inferência.

### Refatoração visual com MUI
- A refatoração de Movimentos será uma migração progressiva para Material UI, com objetivo de retirar Bootstrap e CSS legado gradualmente.
- Não foi aprovada uma atualização indiscriminada de dependências. Primeiro auditar React, MUI, Emotion, lockfile, ThemeProvider e Design System.
- Definir versão MUI alvo pela compatibilidade real do projeto e usar a documentação oficial dessa versão.
- Reutilizar/estender componentes do Design System do Orbe; não criar biblioteca visual paralela nem wrappers duplicados.
- Migrar a página por áreas, mantendo regras de domínio, contratos API e comportamento aprovado.
- A remoção de Bootstrap/CSS só ocorre quando as referências correspondentes tiverem sido migradas e os testes/QA confirmarem ausência de regressões.

### Protótipo responsivo — página de Movimentos (2026-12-15)

- O protótipo foi ajustado para representar uma página de produto, e não uma galeria de componentes.
- Removidos o formulário de demonstração permanentemente visível, a secção “Fundamentos” e as ações genéricas de showcase. A criação só aparece após interação com o FAB.
- O conteúdo principal agora é uma listagem única de movimentos, com pesquisa textual, filtros por estado, contagem, estados vazios e linhas de operação.
- O aviso de dados demonstrativos foi retirado de dentro da página para aproximar a composição da experiência final. A identificação de protótipo permanece na barra externa de pré-visualização.
- Corrigida a causa estrutural do mobile: a container query estava declarada no próprio elemento que deveria mudar de orientação. O contentor de queries passou para o elemento externo `.ds-preview-stage`, permitindo que as regras adaptem corretamente o `.ds-app-frame`.
- A página passa a aplicar uma coluna em mobile, rail lateral compacta em tablet e navegação lateral completa em desktop, mantendo a mesma estrutura funcional.
- O FAB continua como única entrada de criação e abre diálogos demonstrativos para despesa, receita e transferência. Não há ligação à API nem ao motor financeiro.
- Alterações concentradas em `web/src/design-system-preview/DesignSystemPreview.tsx` e `web/src/design-system-preview/preview.css`; documentação mantida neste documento.
- **Validação pendente:** os commits mais recentes ainda precisam de lint, testes, TypeScript/build e QA visual no browser. Não declarar o mobile corrigido em definitivo antes de confirmar 320/375/390 px e tablet/desktop.
- MUI/Emotion continuam fora desta etapa; integração só depois da aprovação da experiência visual e responsiva.


### Ajustes de responsividade e iconografia — 2026-12-15

- FAB, menu de criação e diálogo passaram a estar dentro do frame do dispositivo simulado; o posicionamento é relativo ao frame, não à janela do browser.
- O frame passou a ser contexto de posicionamento e isolamento. Em mobile, a navegação inferior fica ancorada à base do dispositivo, e o FAB fica acima dela respeitando a safe area.
- A pré-visualização mobile mantém largura máxima de 390 px e centralização na área de trabalho; tablet e desktop mantêm os seus limites próprios.
- Foram acrescentados ícones semânticos reutilizáveis de pesquisa, filtro, calendário, edição e eliminação ao componente partilhado `AppIcon`.
- Controlos iconográficos mantêm `aria-label` e `title` para acessibilidade e identificação por tooltip; texto continua onde é necessário para compreensão, especialmente nos filtros e opções de criação.
- **Validação pendente:** executar lint, testes, TypeScript/build e QA visual real após estes commits. A alteração estrutural do FAB ainda não foi confirmada em browser nos três viewports.

### Detalhe contextual dos movimentos — 2026-12-15

- Selecionar uma linha da listagem abre um diálogo de detalhe do movimento, em vez de apresentar um aviso genérico.
- O detalhe demonstra descrição, valor, estado, data, conta/origem, tipo e referência.
- Ações demonstrativas variam conforme o estado: editar, eliminar e liquidar quando pendente. Nenhuma ação altera dados ou o motor financeiro.
- O diálogo fecha pelo botão, clique no backdrop ou tecla Escape; o layout adapta-se ao frame mobile/tablet/desktop.
- Implementação em `DesignSystemPreview.tsx` e estilos em `preview.css`. QA automatizado e visual após estes commits ainda pendente.

### Cenários demonstrativos de cartões e prestações — 2026-12-15

- A listagem inclui compra a crédito no cartão Visa Gold, com referência à fatura e vencimento.
- Inclui compra parcelada no cartão, com valor da prestação, número da prestação, total da compra, fatura e vencimento.
- Inclui pagamento a prazo parcelado diretamente numa conta bancária, sem cartão de crédito, distinguindo conta, prestação, valor total e vencimento.
- O detalhe contextual apresenta campos condicionais conforme a modalidade: cartão/fatura para compras com cartão; conta para prestações debitadas em conta; número da prestação, total contratado e método de pagamento quando aplicável.
- Os exemplos são fictícios e não representam integração com o motor financeiro. As regras reais permanecem as já definidas: compras com cartão são associadas à fatura; planos a prazo podem existir sem cartão e as prestações são lançamentos próprios na conta selecionada.
- QA visual e automatizado desta alteração ainda pendente.

### Próximas etapas
1. Confirmar CI atualizado após os últimos commits: testes, ESLint, TypeScript, build Vite e PR Quality Gate.
2. Executar QA visual manual nos viewports e combinações de tema/paleta acima; corrigir qualquer overflow, sobreposição, perda de ação ou inconsistência de densidade.
3. Rever e aprovar formalmente a linguagem visual e os componentes do protótipo.
4. Só após aprovação, integrar MUI/Emotion de forma controlada, fixar versão estável compatível, atualizar o lockfile por instalação real e mapear tokens existentes para o tema MUI.
5. Fechar as decisões de regime de competência em `docs/02-regras-financeiras.md` antes de alterar KPIs e cálculos.
6. Só então iniciar a refatoração da página Movimentos, preservando motor financeiro, contratos API e componentes reutilizáveis.
7. Validar listagem, filtros, paginação, detalhe contextual, ações por tipo/estado, faturas/cartões, recorrências, transferências, responsividade e temas claro/escuro.

### Estado
- Estrutura visual do protótipo: implementada na branch da PR #39.
- FAB como entrada única de criação: implementado no protótipo.
- Interações demonstrativas, Escape e gestão básica de foco: implementados.
- Responsividade por container queries e ajustes para viewports estreitos: implementados; QA visual manual pendente.
- CI dos commits de acabamento: pendente de execução/resultado.
- Integração MUI/Emotion: não iniciada.
- Regras completas de competência: pendentes de decisão.
- Refatoração da página Movimentos: não iniciada.
- A PR #39 permanece Draft e não deve ser integrada antes de CI, QA visual e aprovação explícita do utilizador.


### Atualização — protótipo de Movimentos migrado para Material UI (2026-12-15)

- Dependências `@mui/material@^9.6.0`, `@emotion/react` e `@emotion/styled` instaladas localmente e sincronizadas na branch por commit `7831d18f`.
- O protótipo `DesignSystemPreview.tsx` foi migrado para componentes reais de Material UI. A implementação inclui cartões, navegação lateral e inferior, pesquisa, filtros, listagem, FAB, menu de criação, diálogos e campos de formulário MUI.
- O tema MUI é derivado do estado do ThemeProvider existente do Orbe e consome as CSS variables semânticas `--orbe-*`. As quatro paletas e a alternância claro/escuro continuam sob controlo do Orbe.
- O CSS do protótipo foi ajustado para preservar a composição responsiva do frame e a identidade visual aprovada, sem manter controlos interativos nativos paralelos.
- A migração é apenas do protótipo isolado. O formulário funcional `MovementForm.tsx`, a página de Movimentos em produção e os fluxos/API/motor financeiro não foram alterados.
- Commits da migração: `4b7e032a` (componentes MUI), `a13a7244` (tipos/imports), `5fb11f32` (acabamento visual MUI).
- **Estado de validação:** ainda não foram executados lint, testes, TypeScript/build ou QA visual após a migração. Não declarar a migração validada até obter esses resultados.
- **Próximos passos:** executar os comandos de validação na branch; corrigir findings; realizar QA visual nos viewports 320/375/390, 768, 1024 e 1440 px, cruzando as quatro paletas com os temas claro/escuro. A PR #39 permanece Draft e não deve ser integrada sem aprovação explícita.


### Correção da API MUI v9 no protótipo — 2026-12-15

- A migração MUI/Emotion está instalada e aplicada exclusivamente ao protótipo isolado; a indicação anterior de que a integração “não foi iniciada” está ultrapassada.
- A primeira compilação após a migração identificou 29 erros TypeScript, concentrados na remoção dos System props e nas propriedades antigas de `TextField`.
- O protótipo foi corrigido para mover propriedades de layout/typography para `sx` e substituir `InputProps`, `inputProps` e `InputLabelProps` por `slotProps`.
- Commits de correção: `f5b9960a` e `a7078b87` na branch `feat/design-system-responsive-prototype`.
- **Estado de validação:** ainda não há execução CI posterior aos commits de correção nem confirmação de lint/build local. Os 175 testes reportados anteriormente passaram, mas são anteriores à correção e não substituem a nova validação.
- Próxima ação: executar `npm run lint`, `npm run test` e `npm run build` na branch; corrigir qualquer erro residual; depois validar o browser em 320/375/390, 768, 1024 e 1440 px, cruzando quatro paletas e temas claro/escuro.
- A PR #39 continua Draft e não deve ser integrada sem CI, QA visual e aprovação explícita.


### Correção de fechamento JSX no cabeçalho MUI — 2026-12-15

- A validação local após o pull confirmou 175 testes aprovados, mas `npm run lint` e `npm run build` falharam por um erro estrutural JSX em `DesignSystemPreview.tsx`: o cabeçalho da página abria um `Stack` e era fechado incorretamente como `Box`.
- Corrigido o elemento de fecho para `</Stack>` no commit `fb5aa2a8`.
- O erro de `cd web` no terminal ocorreu porque o utilizador já estava dentro da pasta `Orbe/web`; não afetou `npm install` nem a execução dos testes.
- **Validação pendente:** atualizar a branch e repetir lint e build. Os 175 testes passaram nesta execução; podem ser repetidos para confirmação integral após a correção. Não há ainda resultado de CI posterior ao commit.


### Correção da criação do tema MUI — 2026-12-15

- O browser identificou que MUI v9 rejeita valores CSS `var(--orbe-*)` passados diretamente às propriedades de cor da `palette` durante `createTheme()`. A validação de cores do MUI exige cores literais nesse ponto.
- Corrigido o `MUIThemeBridge` para fornecer cores CSS válidas à palette MUI, selecionadas pela paleta e pelo modo claro/escuro do ThemeProvider Orbe. As CSS variables Orbe continuam a controlar o acabamento visual dos componentes via overrides CSS; não foi criado um segundo sistema de preferências.
- O tema MUI é recalculado quando muda a paleta ou o modo. A alteração está limitada ao protótipo.
- Commits: `e17340c5` (correção da palette) e `b807bc56` (consolidação dos overrides Paper).
- O utilizador confirmou posteriormente `npm run lint` e `npm run build` aprovados no commit anterior à correção do erro de runtime. A correção deste erro ainda requer validação local e QA no browser, incluindo troca entre as quatro paletas e modos claro/escuro.
- A PR #39 permanece Draft; não fazer merge sem aprovação explícita.


### Revisão visual responsiva do protótipo MUI — 2026-12-15

- A revisão dos screenshots identificou distribuição desequilibrada dos KPIs em mobile/tablet, cabeçalho mobile comprimido, densidade insuficiente na lista, navegação tablet excessivamente reduzida, sobreposição potencial do FAB ao último movimento e hierarquia pouco consistente no detalhe contextual.
- Aplicados overrides de composição em `preview.css`, limitados ao protótipo: tablet com navegação horizontal identificada; mobile com cabeçalho em duas áreas; KPIs em duas colunas com resultado a ocupar a linha completa; lista com hierarquia e densidade revistas; espaço inferior reservado para o FAB; detalhe com melhor espaçamento, scroll e área segura; foco visível mais discreto e consistente.
- Não foram alterados dados, regras financeiras, API, página de Movimentos de produção ou `MovementForm.tsx`.
- Commit: `9e816656` — `style(preview): refine responsive layouts and movement hierarchy`.
- **Validação pendente:** executar lint, testes e build após os commits de correção visual e confirmar QA real em 320, 375, 390, 768, 1024 e 1440 px, quatro paletas, dois modos e abertura dos diálogos. A revisão de CSS não equivale a aprovação visual; recolher novos screenshots antes de avançar para a página de produção.


### Correção de direção — preservar o protótipo original durante a migração MUI (2026-12-15)

- A revisão visual anterior introduziu alterações de layout não solicitadas. O objetivo correto é equivalência visual e funcional com o protótipo pré-MUI, substituindo a implementação dos componentes por MUI sem redesenhar a experiência.
- Revertidas as regras adicionais de redesign em `preview.css`; restaurada a folha de estilos do estado imediatamente anterior à revisão visual, que contém os estilos originais do protótipo e os adaptadores MUI já existentes.
- Corrigida a perda da classe `ds-kpi-result` na conversão do terceiro KPI para MUI. Essa classe é necessária para preservar o comportamento responsivo original definido no CSS.
- Commits: `339e9c3e` (restauro da composição/estilos) e `1bae02d0` (restauro da classe de layout do KPI).
- A partir daqui, qualquer ajuste deve ser estritamente de compatibilidade MUI para reproduzir o layout anterior. Não introduzir novas decisões visuais, breakpoints, espaçamentos ou reorganizações sem pedido explícito.
- **Validação pendente:** comparar o resultado atual com o protótipo pré-MUI nos mesmos viewports, executar lint/test/build e corrigir somente divergências introduzidas pela migração. A PR #39 continua Draft e sem merge.


### Regra de navegação do protótipo — alinhamento com a aplicação principal (2026-12-17)

- A branch `main` foi consultada como referência de implementação da página Movimentos e dos seus estilos responsivos.
- Regra explícita para o protótipo: sidebar somente acima de 1024 px; em larguras até 1024 px, inclusive, ocultar completamente a sidebar e utilizar navegação inferior.
- A navegação inferior deve permanecer acessível em tablet e mobile, sem reservar espaço para uma sidebar recolhida.
- Implementação isolada em `web/src/design-system-preview/preview.css`, sem alterações na navegação da aplicação principal.
- Commit: `0b659b26` — `fix(preview): show sidebar only above 1024px`.
- QA pendente em 1024 px e 1025 px para confirmar a troca exata de navegação, além dos restantes viewports.


### Ajustes de seletor de período e KPIs no protótipo (2026-12-17)

- O seletor de período foi compactado para apresentar mês e ano numa única linha (`Dez 2026`), sem quebra do texto; em viewports até 380 px o ícone de calendário é ocultado para preservar espaço.
- KPIs reorganizados com hierarquia visual: receitas e despesas em cartões paralelos, ícones semânticos, valores com maior legibilidade e descrições que explicam o total; resultado do período destacado em cartão horizontal com estado positivo.
- Alterações limitadas ao protótipo MUI:
  - `web/src/design-system-preview/DesignSystemPreview.tsx`
  - `web/src/design-system-preview/preview.css`
- Commits: `9c529135` e `6310a64f`.
- Validação de lint, testes, build e inspeção visual após estas alterações ainda pendente.


### Cabeçalho Movimentos — equivalência com a aplicação principal (2026-12-17)

- Removido o eyebrow redundante `GESTÃO FINANCEIRA` acima do título no protótipo.
- O cabeçalho passa a apresentar apenas `Movimentos`, alinhado ao componente partilhado `PageHeader` e à implementação de `MovementsPage` na `main`.
- Escala tipográfica alinhada ao comportamento da página principal: título de 22 px até 1024 px e escala fluida no desktop.
- Commits: `59ec9924` (estrutura) e `6ed8a8c5` (tipografia).
- Validação visual e lint/test/build ainda pendentes.


### Equilíbrio posicional dos KPIs — 2026-12-17

- O KPI Resultado em mobile ocupava toda a largura, mas distribuía rótulo e valor pelas extremidades do card, criando um vazio central excessivo.
- Limitada e centralizada a largura do conteúdo interno do KPI Resultado em mobile, mantendo o card na largura da grelha e aproximando visualmente o rótulo/descrição do valor.
- Preservada a composição dos dois KPIs superiores e o comportamento desktop de três colunas.
- Commit: `11b793bb`.
- QA visual em viewport estreito e desktop pendente.


### KPI Resultado — composição centralizada (2026-12-17)

- O indicador Resultado foi reorganizado em eixo vertical: rótulo, valor centralizado em destaque e descrição abaixo.
- A composição ocupa o card de forma centralizada e simétrica, sem distribuir os elementos nas extremidades.
- Mantida a mesma superfície, borda e linguagem dos demais KPIs; sem badge ou fundo de sucesso.
- Commits: `2f697540` (estrutura) e `c927dea1` (estilo responsivo).
- QA visual em browser ainda pendente.


### Legibilidade tipográfica mobile — 2026-12-17

- Reforçada a tipografia mobile do protótipo sem alterar a composição estrutural ou a lógica financeira.
- Títulos de movimentos: 14 px (13 px em ecrãs até 380 px); descrições: 12 px (11 px até 380 px); valores: 14 px (12 px até 380 px); estados: 11 px (10 px até 380 px).
- Indicadores: rótulos 13 px, valores 19–22 px e descrições 12 px; ajustes compactos até 380 px.
- Cabeçalho da listagem, contagem, pesquisa e filtros também receberam tamanhos maiores e áreas de interação mais confortáveis.
- Commit: `407dc589`.
- QA em browser e validação automatizada após a alteração ainda pendentes.


### Sidebar desktop — correção de distribuição vertical (2026-12-17)

- Screenshot acima de 1024 px mostrou navegação com grandes intervalos verticais entre itens, apesar de a sidebar estar na largura correta.
- Ajustada a sidebar do protótipo para largura fixa de 232 px, alinhamento superior, navegação compacta com itens de 48 px e espaçamento uniforme.
- Marca e títulos de grupo mantêm margens próprias; perfil fica ancorado no rodapé, sem distribuir os links pelo espaço vertical.
- Regras aplicadas apenas a larguras de preview acima de 1024 px; navegação mobile/tablet permanece inalterada.
- Commit: `7fdbd1ff`.
- QA visual em 1025 px e desktop amplo ainda pendente.


## Plano de migração MUI — execução na PR #39 (2026-12-17)

A execução decorre exclusivamente na branch existente `feat/design-system-responsive-prototype`, sem abertura de nova branch ou PR.

| Etapa | Trabalho | Estado |
|---|---|---|
| 1 | Ponte de tema MUI e integração global | Implementada; CI/QA pendentes |
| 2 | Formulários reais de criação e edição | Por iniciar |
| 3 | Listagem, pesquisa, filtros e paginação | Por iniciar |
| 4 | Detalhes e ações contextuais | Por iniciar |
| 5 | Avisos, erros, confirmações e exclusões | Por iniciar |
| 6 | Recorrências e respetivos comportamentos | Por iniciar |
| 7 | Limpeza do legado e QA de regressão | Por iniciar |

### Etapa 1 — ponte de tema global

- Criado `OrbeMuiThemeProvider`, derivando o tema MUI do `ThemeProvider` Orbe existente.
- A ponte respeita os modos claro/escuro/sistema e as quatro paletas, sem persistência ou estado de preferências duplicado.
- Provider integrado na raiz da aplicação, sem aplicar `CssBaseline` ou reset global.
- Commit de implementação: `0d2ee9b5`; integração na raiz: `f5f1a8dc`.
- Documentação de interface atualizada em `docs/03-interface-e-formularios.md`.
- **Não considerar a etapa concluída até CI e QA visual aprovados.** Verificar light/dark/system nas quatro paletas e a preservação da interface legada.

## Reorientação do Design System Web — em execução (2026-12-17)

- A direção visual e técnica passa a ser React + TypeScript + Material UI v9, com componentes compostos do Orbe sobre a biblioteca, sem criar um sistema paralelo.
- A Fase 1 é exclusivamente visual/prototípica: todos os fluxos de ação por tipo/estado de movimento devem estar demonstrados; não ligar APIs/controllers nem afirmar persistência.
- Os padrões obrigatórios, arquitetura do tema, convenções MUI v9, responsividade, acessibilidade e critérios de QA estão definidos em `docs/03-interface-e-formularios.md`, na secção “Direção do Design System Web — React + MUI v9”.
- A implementação anterior do protótipo de ações está em revisão. Foram corrigidos usos incompatíveis com MUI v9, removida a duplicação de ThemeProvider no preview, centralizados CSS variables/defaults no provider global e melhorado o comportamento mobile do diálogo.
- **Estado de validação:** ainda não há execução CI confirmada para os commits de revisão. Não declarar a Fase 1 concluída até TypeScript, lint, testes, build e QA visual em mobile/tablet/desktop passarem.
- **Branch de trabalho remota:** `review/local-state-20261217`. Não alterar a `main` nem solicitar atualização local antes de CI verde e revisão final.


## Continuidade da experiência de Movimentos — estado (2026-12-18)

- Página principal de Movimentos: **preservada como decisão aprovada**. Não redesenhar KPIs, cabeçalho, navegação mensal, pesquisa, filtros, agrupamento, linhas, paginação, FAB ou navegação global. Recomendações sobre essa composição devem ser apresentadas separadamente e não implementadas sem aprovação.
- Escopo ativo: detalhe contextual, formulários, ações por tipo/estado/origem, confirmações, feedback e encaminhamentos para Cartões/Faturas.
- Branch de trabalho: `review/local-state-20261217`; não alterar `main`, não abrir PR nem fazer merge sem pedido explícito.
- Commit de estabilização do protótipo: `39922b219bf6091e98b00ea3f88f7bdcf53dc4a7`.
- Web CI do commit `39922b2`: **success** (run `50190459103`); job “Lint and production build” concluiu com sucesso nas etapas de testes de projeção financeira, ESLint e TypeScript/build. Isto valida o commit de estabilização, não o redesign seguinte nem QA visual.
- Finding bloqueador para a matriz de ações: `MovementActionPrototypeDialog.tsx` usa uma matriz demonstrativa independente que diverge da implementação funcional em `MovementDetailsModal.tsx`. Além disso, a documentação de 2026-12-04 encaminha gestão de devolução/anulação de compras para Cartões/Faturas, enquanto a implementação funcional atual contém callbacks e diálogos dessas operações no detalhe. **Não remover, duplicar nem redefinir ações** até reconciliar a regra funcional vigente.
- Próxima sequência: (1) auditar e reconciliar a matriz de ações; (2) reconstruir visualmente o detalhe contextual sem alterar a página principal; (3) mapear formulários e confirmações existentes; (4) QA visual/funcional; (5) atualizar esta documentação e docs/03.
- Validação de browser e QA visual do detalhe ainda não comprovados. Não declarar a experiência concluída com base apenas em CI.


### Primeira correção do detalhe contextual — 2026-12-18

- A matriz demonstrativa foi ajustada para não oferecer cancelamento genérico de receita/despesa pendente nem ações de reversão genéricas em transferências/receitas realizadas. A elegibilidade ainda requer auditoria completa por tipo, estado, origem e callback; a correção não declara a matriz final concluída.
- O preview mobile/tablet usava breakpoints MUI relativos ao viewport do browser, e não ao viewport simulado dentro do protótipo. Isso fazia o detalhe adotar três colunas mesmo quando a prévia estava em largura mobile. O componente partilhado recebeu a propriedade explícita `compact`, derivada do viewport do preview, para manter duas colunas em mobile/tablet.
- Commits: `6e4ebd47` (matriz demonstrativa), `6ae29ab7` (layout compacto por viewport) e `ad90f05f` (aplicação do modo compacto no diálogo).
- Web CI dos três commits: em execução no momento deste registo; consultar os runs associados antes de declarar aprovação.
- Finding de CSS legado: `web/src/design-system-preview/preview.css` contém 25 ocorrências preexistentes de `!important`. Não foram introduzidas pelas alterações acima. Antes de concluir a revisão visual do protótipo, classificar as ocorrências, remover as que tenham alternativa estrutural segura e registar qualquer exceção que permaneça.
- QA visual real ainda pendente; a correção do breakpoint foi inferida da composição do código e precisa ser confirmada no browser nos viewports definidos.


### Direção visual aprovada e primeira implementação — 2026-12-18

- Direção escolhida pelo utilizador: **C — Modern Banking**, com acabamento **A — Executive Finance + elementos de B — Minimal Premium**.
- A página principal de Movimentos continua fora do escopo de redesign.
- A proposta visual aprovada para o detalhe combina: identificação discreta, resumo financeiro com hierarquia tipográfica forte, estado contextual, metadados organizados e ação principal destacada; edição como ação secundária; ações adicionais agrupadas em menu contextual.
- Implementação exclusivamente no protótipo MUI:
  - `MovementActionPrototypeDialog.tsx`: cabeçalho com hierarquia editorial, bloco de próxima ação, CTA principal, edição secundária e menu contextual para ações adicionais.
  - `MovementDetailsContent.tsx`: resumo financeiro com acento semântico do tema, estado e valor em destaque; metadados com rótulos compactos e agrupamento responsivo.
- Foram reutilizados componentes MUI já instalados. Não foi adicionada dependência e não houve alteração no motor financeiro, API ou página principal.
- Commits: `f620c942` (composição do detalhe e ações) e `70afcc3c` (resumo e metadados).
- CI: o commit `f620c942` iniciou execução do Web CI; o commit `70afcc3c` precisa de run associado. Não declarar esta etapa validada até ambos concluírem com sucesso.
- O resultado é uma primeira implementação visual no protótipo, não a migração do detalhe funcional. A matriz de elegibilidade demonstrativa continua sujeita a reconciliação com a implementação funcional e não deve ser ligada a operações reais.
- QA visual no browser permanece obrigatório para validar proporções, scroll, menu, safe areas e os quatro temas nos modos claro/escuro.


### Revisão da direção visual — Minimal Premium (2026-12-18)

- O utilizador reviu as propostas e confirmou maior alinhamento com **B — Minimal Premium** (referência visual enviada em 2026-12-18), substituindo C — Modern Banking como direção principal.
- C permanece apenas como influência funcional para clareza dos estados e organização contextual das ações; não deve dominar a linguagem visual.
- Princípios visuais aprovados: superfície clara e discreta; bordas finas; poucos cartões internos; valor e descrição com hierarquia tipográfica natural; estado compacto junto da data; informações em linhas com rótulos à esquerda e valores alinhados à direita; ação principal integrada ao conteúdo; edição e demais ações secundárias em segundo plano.
- Primeira adaptação no protótipo:
  - `MovementDetailsContent.tsx`: removido o cartão financeiro destacado; tipo, valor, descrição, estado e data passam a integrar uma composição minimalista; metadados organizados como linhas.
  - `MovementActionPrototypeDialog.tsx`: menu contextual posicionado junto à identificação do movimento; CTA de próxima ação discreto e edição como ação secundária.
- A página principal de Movimentos continua preservada. Não houve alteração de regras financeiras ou contratos API.
- O CI das versões anteriores da composição C falhou na etapa TypeScript/build por incompatibilidade de props do MUI Stack. A incompatibilidade foi corrigida no commit `8919b319`; commits seguintes implementam a revisão Minimal Premium. Aguardando CI dos commits atuais para confirmação.
- Ainda falta validar visualmente a proposta no browser, em todos os temas e modos. A matriz de ações do protótipo continua demonstrativa e não deve ser ligada a operações reais.


### Ajustes de implementação da direção Minimal Premium — 2026-12-18

- A referência visual enviada pelo utilizador substitui a proposta C como linguagem principal. O detalhe foi reorganizado para: chip do tipo no topo; valor; descrição; estado e data na mesma linha; secção “Informações” com metadados em linhas; secção “Próxima ação” com CTA discreto; edição secundária; menu de outras ações no cabeçalho.
- O resumo deixou de usar cartão interno destacado e acento lateral. A hierarquia passa a depender de tipografia, alinhamento, espaço e divisores leves.
- Commits de implementação desta revisão: `0c061bca`, `0e4d8fbb`, `0d8ce27a`, `8d0fb9fb`, `a2101c65`, `218f1eca`, `1c054845`. Alguns commits intermediários tiveram falhas de lint/TypeScript já identificadas; consultar apenas o CI do HEAD mais recente para o estado atual.
- A validação visual no browser permanece pendente. Não avançar para a aplicação funcional até validar a composição e resolver todos os gates de CI.


### Correção após comparação com a referência visual enviada — 2026-12-18

- O utilizador apontou que a renderização real não correspondia à proposta Minimal Premium apresentada no chat. Causa: a composição anterior mantinha o Dialog mobile em modo fullScreen, um rodapé de fecho permanente, tipografia maior/pesada e separação excessiva das ações.
- Correção aplicada no protótipo:
  - Dialog mobile passa a ser centralizado, com margem lateral, largura limitada, altura automática, cantos arredondados e contorno/sombra discretos; não usa fullScreen.
  - Removido o rodapé permanente de “Fechar”; o controlo de fecho fica no cabeçalho, sempre disponível.
  - O rodapé de ações só aparece durante a pré-visualização de uma operação.
  - Valor e descrição usam escala tipográfica mais contida; estado tem superfície suave; CTA e edição permanecem discretos.
  - Texto da próxima ação é contextualizado para recebimentos e pagamentos.
- Commits: `e987c327`, `daa75a1e`, `42a93f3c`, `f9829079`, `a491cf94`.
- O CI do commit `e987c327` passou. Os commits seguintes estavam a executar Web CI no momento do registo; verificar o run associado ao HEAD antes de declarar aprovação.
- A captura do browser após a correção ainda não foi fornecida. A validação visual final continua pendente; não assumir correspondência exata com a referência apenas pela inspeção do código.


### Refinamento cromático da composição Minimal Premium — 2026-12-18

- A estrutura e as proporções aprovadas foram preservadas; esta etapa altera apenas cores e superfícies do diálogo de detalhes.
- Etiqueta do tipo de movimento e estado passam a consumir tokens semânticos CSS do Orbe (`--orbe-success-soft`, `--orbe-success-text`, `--orbe-warning-soft`, `--orbe-warning`, `--orbe-danger-soft`, `--orbe-primary-soft`, `--orbe-neutral-soft`), evitando cores MUI genéricas e saturadas.
- CTA principal usa a identidade ativa (`--orbe-primary`, `--orbe-primary-soft`, `--orbe-selected-border`); a superfície e o contorno do diálogo usam `--orbe-surface` e `--orbe-border`.
- A intenção é preservar semântica financeira (receita/sucesso, pendência/aviso, erro/destrutivo) sem permitir que as cores de estado dominem a interface.
- A implementação é compatível com as quatro identidades e os modos claro/escuro por consumir os tokens já definidos; ainda é necessário verificar visualmente as oito combinações no browser, incluindo contraste.
- Commits desta etapa: `4024d9b2`, `fd61bc25`, `ef76f9a6`. A página principal de Movimentos e o motor financeiro não foram alterados.


### Densidade e ocupação do diálogo de detalhes — 2026-12-18

- Requisito visual confirmado pelo utilizador: evitar scroll interno na consulta normal e aproveitar aproximadamente 80% do espaço disponível no viewport do protótipo.
- O Dialog passa a ocupar 80% da altura disponível, com largura mobile limitada a 88% (máximo 420 px), mantendo o alinhamento central e os cantos arredondados.
- A composição de detalhes recebeu modo compacto: reduziu espaçamentos entre cabeçalho, valor, estado e metadados.
- A secção “Próxima ação” só é apresentada quando existe uma ação principal ou edição disponível. Movimentos realizados sem ação principal deixam de mostrar uma secção vazia/genérica; ações adicionais permanecem no menu contextual.
- O conteúdo normal deixa de mostrar scrollbar; formulários de ação continuam com scroll interno como fallback quando necessário.
- Commits: `25b73a8a` (densidade compacta) e `f568a6a5` (ocupação de 80% e remoção de secção sem ação).
- A decisão não altera a página principal, os contratos API nem o motor financeiro. Validar visualmente em mobile/tablet/desktop, especialmente em viewports baixos, para garantir que nenhum conteúdo fica cortado.


### Correção da ocupação real do viewport — 2026-12-18

- A captura posterior à regra anterior mostrou que o modal continuava pequeno e cortava um Alert; a causa foi uma combinação inadequada de altura percentual/min-height e `overflowY: hidden`.
- Requisito reafirmado: utilizar a maior parte do espaço disponível (aproximadamente 80–88% da altura e até 94% da largura mobile), em vez de encolher o diálogo ou ocultar conteúdo.
- Ajuste: ampliar o Paper do Dialog (mobile até 94% de largura e 88% de altura, com limite máximo), remover a regra que escondia o scroll e manter `overflowY: auto` como fallback para conteúdo longo. O modal deve mostrar o máximo possível sem cortar informações.
- Commits: `c15cb171`, `218e202e`.
- Não altera a página principal, contratos API nem motor financeiro. Validar em browser com conteúdo curto e longo e em viewports baixos; confirmar que o Alert final não fica cortado e que a janela usa efetivamente a área disponível.


### Terminologia do domínio no protótipo de movimentos — 2026-12-18

- A captura do utilizador revelou identificadores internos expostos como rótulos de interface (`purchase refund`; o mesmo fallback também podia expor `installment` e outros enums).
- Foi criada uma tradução explícita dos tipos de movimento para terminologia portuguesa do Orbe: Receita, Despesa, Transferência, Compra no cartão, Devolução de compra, Estorno de compra, Prestação, Prestação do cartão e Saldo inicial.
- Tipos desconhecidos passam a apresentar o rótulo neutro “Movimento”, em vez de converter o identificador técnico para texto visível.
- O fallback do campo Categoria também utiliza o rótulo de domínio, sem expor enum.
- Commit de correção: `e1cd58ae`, `df095afb`.
- Não altera tipos persistidos, regras financeiras, API nem a página principal. Verificar no browser os tipos PURCHASE_REFUND, PURCHASE_REVERSAL e INSTALLMENT/CARD_INSTALLMENT.


### Dimensionamento do diálogo de detalhes — 2026-12-18

- As capturas mostraram que o diálogo de detalhes continuava substancialmente menor que a área útil do dispositivo simulado, com o botão principal parcialmente cortado.
- Causa tratada: o diálogo usava percentuais de altura sem assegurar uma altura explícita no contêiner MUI. O frame mobile possui altura definida por container query; o Dialog agora recebe contêiner com `height: 100%` e `minHeight: 0`, permitindo que a altura do Paper seja calculada contra o frame.
- O Paper passa a ocupar 80% da altura do frame, limitado a 88%, com conteúdo rolável apenas quando exceder a área interna.
- Removida a prop `compact` de `MovementDetailsContent`, que não existe no contrato do componente e causava falha TypeScript no CI.
- Commit: `0973d020`.
- Não altera a página principal funcional, contratos API nem regras financeiras.
- Validação visual ainda necessária em mobile, tablet e desktop; CI do novo commit deve confirmar TypeScript, build, lint e testes.


### Ajuste final de altura e posição inicial do conteúdo — 2026-12-18

- A captura após `0973d020` mostrou que o Paper continuava com altura visual menor e o conteúdo abria deslocado, ocultando título e valor.
- O Dialog root e o container passam a declarar explicitamente largura e altura de 100% do frame simulado; o Paper define 80% de altura com mínimo responsivo e limite máximo de 88%.
- O conteúdo recebe foco inicial no próprio contêiner (`tabIndex=-1`, `autoFocus`) para evitar que o foco automático salte para uma ação inferior e desloque a leitura para o meio do conteúdo.
- Commit: `3890883d`.
- Verificar em browser: título e valor devem iniciar visíveis, Paper deve ocupar pelo menos 80% do frame nos tamanhos usuais e nenhuma ação pode ficar cortada. O uso de foco no contêiner deve manter navegação por teclado funcional.


### Diagnóstico e correção da rolagem/corte do diálogo — 2026-12-18

- As capturas após `3890883d` mostraram o título/valor parcialmente ocultos e o conteúdo iniciando deslocado.
- Causa 1 confirmada pelo TypeScript: o objeto `sx` do Paper declarava `minHeight` duas vezes; a segunda declaração (`0`) anulava a regra anterior. O CI falhou com TS1117.
- Causa 2: `autoFocus` no `DialogContent` fazia o navegador deslocar o conteúdo no momento da abertura, explicando capturas com o topo cortado.
- Causa 3: regras de container query em `preview.css` não definiam altura explícita para o Dialog root/container e impunham dimensões conflitantes ao Paper.
- Correção:
  - removida a duplicação de `minHeight`;
  - removido `autoFocus` do conteúdo;
  - root e container mobile passam a declarar `width/height:100%` em relação ao frame;
  - Paper mobile passa a ocupar 88% da altura, com mínimo de 80% e máximo de 92%;
  - o scroll permanece apenas no conteúdo quando exceder a área disponível, sem deslocamento automático inicial.
- Commits: `dabeaeac` e `41ccdc82`.
- A validação visual e o CI do novo HEAD ainda são obrigatórios. Não considerar o diálogo concluído nem recomendar pull antes de confirmar ambos.


### Correção geométrica do modal mobile por ancoragem — 2026-12-18

- A captura mais recente confirmou que o modal continuava menor do que a área disponível e mantinha scroll interno.
- A causa remanescente estava na regra CSS mobile: o container continuava em flex com alinhamento central e o Paper dependia de percentuais de altura, concorrendo com as regras do componente MUI.
- Alteração: container passa a ocupar o frame por ancoragem absoluta (`inset: 0`); Paper é ancorado em `top: 6%` e `bottom: 6%`, com margens laterais de 3%. Isso define a altura pela distância real entre as bordas, em vez de depender de percentuais calculados sobre uma cadeia de alturas indefinidas.
- Mantida rolagem como fallback de segurança para conteúdos excepcionalmente longos. O caso comum de movimento pendente precisa caber integralmente no espaço ampliado.
- Commits: `15f65477` e `efa6e9db`.
- Não altera a página principal nem regras financeiras. Validar visualmente o diálogo em viewport mobile com movimento pendente e movimento realizado com prestações; título, valor, detalhes e ações devem permanecer visíveis.
