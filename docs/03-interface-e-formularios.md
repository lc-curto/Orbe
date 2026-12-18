# 03 — Interface e formulários

> Documento consolidado. Cada tema tem aqui a sua fonte principal; não criar documentos separados para páginas, casos ou etapas individuais.

---

Regista decisões aprovadas das páginas principais. Não substitui os mockups visuais originais. Não inventar pormenores visuais não especificados nem redesenhar páginas aprovadas sem autorização.

## Regra obrigatória de CSS — `!important`

O utilizador rejeita fortemente o uso de `!important`. Esta é uma regra obrigatória para todos os agentes e colaboradores, não uma preferência opcional:

- Não usar `!important` para corrigir layout, compensar especificidade, forçar ordem de estilos ou mascarar conflitos entre folhas.
- Só admitir como último recurso, depois de avaliar a cascata/camadas, a especificidade, o escopo do seletor e a possibilidade de corrigir a causa estrutural.
- Qualquer nova ocorrência exige justificação explícita no código e na PR, incluindo por que as alternativas estruturais não são adequadas.
- Rever e remover ocorrências estruturais existentes no âmbito da tarefa; ocorrências não removidas devem ficar registadas como finding com impacto e critério de remoção.
- Antes de concluir uma tarefa de UI, pesquisar `!important` no CSS afetado e reportar o resultado. A presença de `!important` não justificado bloqueia a conclusão.

## Estrutura comum obrigatória das páginas

Todas as páginas autenticadas da aplicação devem usar a estrutura partilhada, sem criar shells ou cabeçalhos independentes por feature:

- **Desktop:** `DesktopPageFrame` em `web/src/app/AppShell.tsx`, dentro do `main-content` global. Define largura máxima, alinhamento e ritmo vertical comuns.
- **Mobile/tablet:** `MobilePageFrame` em `web/src/app/AppShell.tsx`, com `.mobile-page-content` para largura, gutter, scroll e espaço seguro da bottom bar. Todas as variantes mobile — incluindo Dashboard — devem renderizar dentro deste frame.
- **Cabeçalho de página:** `PageHeader` em `web/src/shared/components/PageHeader.tsx`. Usar em Dashboard, Movimentos, Rota Financeira, Contas, Cartões, Relatórios e Configurações. O título não deve ter subtítulo/descrição de feature por baixo. O controlo de tema claro/escuro pertence ao próprio `PageHeader` em todos os breakpoints; não criar um controlo global duplicado nem botões de tema por página. O painel `Mais` mantém uma alternativa de acesso ao tema.
- **Seletor mensal/período:** quando existir, fica no canto superior direito, alinhado na mesma linha do título também em mobile/tablet. O título pode quebrar em duas linhas; o seletor não deve descer para uma linha separada.
- **Tokens:** usar a escala `--orbe-space-*`, `--orbe-page-gutter-*`, `--orbe-page-content-max`, `--orbe-page-shell-max`, `--orbe-page-section-gap`, `--orbe-panel-padding` e tokens de cor/raio já definidos. Não criar valores equivalentes por feature.
- **Exceções de feature:** podem alterar a composição interna necessária ao fluxo (ex.: calendário mensal ou gráficos), mas não redefinir gutter, largura de página, header, tipografia base, ritmo vertical ou comportamento de safe area.
- **QA:** testar todas as páginas autenticadas a partir de 320 px, incluindo alinhamento esquerdo/direito do header, overflow, largura dos cards, conteúdo final acessível acima da bottom bar, tema claro/escuro e estados loading/erro/vazio.

A aprovação de uma página isolada não comprova consistência global. Qualquer nova página deve usar estes componentes por defeito; uma exceção exige motivo técnico/funcional registado.

## Desktop visual consistency — approved

- Applies only to desktop widths above 1024px; mobile/tablet behavior and feature logic remain unchanged.
- Sidebar content is left-aligned through shared navigation primitives and semantic theme tokens. Expanded and collapsed states retain their intended alignment.
- For 1025–1199px, use shared desktop gutter and section-gap tokens at compact values, and a 220px expanded sidebar. At 1200px and above, retain established desktop geometry.
- The page title, theme control and period/action controls share the PageHeader row. The shell-level duplicate theme control is removed; every authenticated page uses PageHeader.
- Rota Financeira keeps its differentiated period behavior: a 3-month range selector on desktop and one monthly selector on mobile/tablet, never both visible at the same breakpoint.
- The Dashboard available-balance card and applicable financial summary cards use the shared design-system variant orbe-financial-highlight-card. Its teal gradient is intentionally identical in light and dark mode; generic dark-theme surface rules exclude this variant.
- Layout changes use existing tokens, shared shell styles and primitive props. No new UI dependency, feature-specific layout token, or `!important` override is permitted. Pre-existing legacy overrides are tracked in the state document and must be removed as affected components migrate to semantic tokens.

## Princípios e navegação
- Mobile first; desktop complementar.
- Listas compactas, hierarquia clara e sem informação repetida.
- Ações indisponíveis não devem ser apresentadas como ações executáveis. Quando a navegação ou ação já estiver aprovada mas depender de contrato/formulário, manter o acesso contextual e comunicar a indisponibilidade sem criar dados fictícios.
- Projeções apenas na Rota Financeira.
- Navegação inferior fixa em todas as páginas mobile/tablet: Início, Movimentos, Rota, Contas e Mais.
- Mais existe apenas na bottom bar; abre um painel inferior integrado com Cartões, Relatórios e Configurações, sempre nesta ordem.
- O painel Mais não inclui perfil, notificações, logout nem opções dependentes da página. Fecha ao selecionar uma página, tocar novamente em Mais ou tocar fora.
- No desktop, a sidebar contém todas as páginas agrupadas em Principal, Gestão financeira e Ferramentas; Mais não é item da sidebar.
- Breakpoint da navegação global: **desktop > 1024 px** (sidebar, sem bottom bar); **tablet/mobile ≤ 1024 px** (bottom bar fixa, sem sidebar). O layout deve renderizar apenas uma variante de página visível por breakpoint; os wrappers responsivos não devem aplicar `display:flex` inline, e a bottom bar usa o tema/superfície atual.
- O Dashboard mobile deve permanecer dentro de `.mobile-page-shell` (wrapper externo controlado por CSS). Componentes `Stack` aplicam `display:flex` inline, portanto não podem depender apenas de `display:none` no próprio componente para serem ocultados no desktop. Não renderizar a variante mobile fora do wrapper responsivo.

## Configurações — mobile first
- Ecrã inicial com título/subtítulo, cartão de perfil e lista de categorias: Preferências, Conta, Segurança, Dados e privacidade, Sobre o Orbe.
- Mobile: a lista é o ecrã principal; selecionar uma categoria abre um ecrã de detalhe com ação de voltar. Não apresentar overview e detalhe ao mesmo tempo.
- Desktop (>1024 px): usar a mesma arquitetura de categorias com navegação local à esquerda e conteúdo da categoria à direita. Não criar uma segunda implementação funcional nem duplicar o conteúdo dentro da página.
- Preferências: moeda de apresentação (símbolo apenas, sem conversão) e aparência. Categorias mantêm-se em consulta, acessíveis a partir de Preferências.
- Aparência oferece Claro, Escuro e Sistema. Sistema segue `prefers-color-scheme`; a preferência selecionada é persistida localmente através do ThemeProvider existente.
- Conta apresenta os dados do perfil existentes; Segurança comunica que as opções são geridas pela conta; Dados e privacidade informa que exportação/restauro não estão disponíveis; Sobre apresenta informação da aplicação.
- Reutilizar providers de moeda/tema, tokens semânticos e AppIcon. Não introduzir biblioteca de UI, novo estado de backend ou funcionalidades de segurança/exportação não suportadas.
- Categorias e conteúdo devem respeitar teclado, foco visível, labels acessíveis, alvos de toque adequados, safe area e largura mínima de 320 px.

## Dashboard — aprovado
- Saudação dinâmica Bom dia/Boa tarde/Boa noite com primeiro nome.
- Data resumida (ex.: Seg, 23 Nov); ícones de notificações e perfil.
- Seletor mensal compacto (ex.: Nov/26).
- Saldo total atual de todas as contas.
- KPIs de receitas e despesas do mês.
- A criação de operações começa no FAB global (+) nas páginas Movimentos e Rota Financeira, com **Novo gasto**, **Novo rendimento** e **Nova transferência**. O Dashboard é somente de acompanhamento e não apresenta FAB nem ações diretas.
- Últimos movimentos e navegação inferior.
- Sem projeções.
- Seletor mensal filtra receitas, despesas e atividade histórica, mas não altera saldo atual.

## Movimentos — centro de controlo financeiro (decisão atualizada, 2026-12-15)

Movimentos é o centro de registo, consulta e gestão das operações financeiras. Deve resolver, numa única experiência, as necessidades normalmente distribuídas por folhas de cálculo: despesas fixas e variáveis, receitas, compras/prestações, recorrências, pagamentos e recebimentos.

### Estrutura da página
- Uma única listagem cronológica e contínua de movimentos, sem agrupamento visual por dia.
- Cabeçalho com título, navegação mensal e ajuda contextual.
- **Sem KPIs na página Movimentos.** Não apresentar cartões de receitas, despesas ou resultado do período. Os indicadores e a análise agregada pertencem ao Dashboard/Relatórios; Movimentos é uma página operacional.
- Pesquisa comum e apenas três filtros de estado: «Todos», «Pendentes» e «Realizados». Não apresentar filtros por tipo, conta ou categoria nesta página.
- Não existe aba, página ou navegação de Programações/Recorrências.
- Não criar separadores/páginas independentes para despesas fixas, despesas variáveis, parcelamentos ou recorrências. São características/filtros e contextos de uma operação, não módulos de navegação separados.
- O utilizador é a fonte de verdade: não há integração bancária nem integração automática com emissores de cartões.
- A paginação continua server-side, com 25 operações por página; filtros, pesquisa e mudança de mês reiniciam a página efetiva.
- O FAB global (+) é a única entrada de criação na página. Não duplicar botão de criação no cabeçalho nem dentro da lista.

### Tipos de movimentos e apresentação
- Receitas: apresentar valor, categoria, competência/data aplicável, estado, destino quando realizado e total recebido/em aberto no detalhe.
- Despesas fixas e variáveis: apresentar valor, categoria, estado e conta/meio quando efetivamente liquidada; distinguir a característica fixa/variável sem a transformar numa categoria exclusiva.
- Despesas parceladas por conta: cada prestação é uma operação individual e a linha mostra o valor/estado dessa prestação, nunca o total do plano repetido em cada linha. O detalhe apresenta o plano, calendário, prestações, total pago e saldo em aberto.
- Compras no cartão: manter uma única operação original e não criar operações artificiais por prestação. Na listagem mensal, apresentar o valor da alocação/prestação correspondente ao ciclo do mês e o índice da prestação quando disponível; o detalhe mantém o total original, cartão, plano e alocações por fatura. A linha não deve confundir o estado da compra com o estado de liquidação da fatura.
- Liquidações de fatura: aparecem como movimentos próprios de liquidação, sem serem contabilizadas como nova despesa. Cada liquidação tem de identificar explicitamente o cartão e a fatura/ciclo a que pertence; também apresenta conta de origem, data e valor efetivamente liquidado. O detalhe permite navegar para a fatura correspondente em Cartões/Faturas.
- Uma liquidação não pode existir sem referência à fatura e ao cartão. Pagamentos parciais mantêm o vínculo à mesma fatura e o saldo em aberto é consultado/derivado na gestão da fatura.
- Transferências: apresentar como transferência, com origem e destino, sem classificar como receita ou despesa.
- Recorrências: configurar no fluxo da receita/despesa; gerir série e ocorrências no próprio contexto do movimento. Não criar página autónoma. No detalhe do movimento pode ser apresentada a relação com a programação.
- Compras reconstruídas de saldo inicial de cartão são proveniência histórica, não compras operacionais; não lhes disponibilizar ações de compra normal nem criar efeitos financeiros.

### Clique na linha e detalhe contextual
- A linha inteira abre o detalhe. Não existe menu de três pontos nem ações independentes na linha; todas as ações de gestão ficam no detalhe do movimento.
- Reutilizar o componente de detalhe partilhado e os formulários/fluxos existentes; não duplicar lógica de edição, confirmação, pagamento ou reversão dentro do modal.
- Desktop: diálogo/modal centralizado. Mobile: bottom sheet responsivo, respeitando safe areas e a navegação inferior.
- O detalhe apresenta descrição, valor, estado, tipo, datas e categoria, além das relações específicas disponíveis no read model.
- O detalhe é uma superfície única, sem abas «Resumo», «Histórico» ou «Observações». Mostrar apenas dados disponíveis no read model e as ações elegíveis.
- Rendimentos: apresentar descrição, valor, categoria, data, estado e conta quando realizada. Uma operação pendente usa «Confirmar recebimento»; uma realizada elegível pode usar «Anular recebimento».
- Despesas: apresentar descrição, valor, categoria, data, estado e conta quando realizada. Uma operação pendente usa «Confirmar pagamento»; uma realizada elegível pode usar «Anular pagamento».
- Compra de cartão: apresentar compra original, total, cartão, plano e alocações/prestações por fatura; ações de devolução/anulação continuam exclusivamente em Cartões/Faturas.
- Prestação por conta: apresentar contexto do plano e prestações; permitir pagar a prestação, reverter pagamento e reorganizar apenas prestações futuras conforme contratos existentes.
- Recorrência: apresentar programação e contexto da ocorrência; ações de edição respeitam «Esta ocorrência» e «Esta e seguintes», preservando passado e ocorrências realizadas.
- Liquidação de fatura: apresentar sempre cartão, fatura/ciclo, conta de origem, data, valor pago e estado; permitir consultar histórico e navegar para a fatura. Correção/reversão segue o fluxo de Cartões/Faturas.
- Transferência: apresentar contas de origem/destino e estado das duas pernas; ação contextual de cancelamento conforme contrato.
- Ações devem ser contextuais e apenas aparecer quando elegíveis: ação principal (pagar/receber), editar, consultar histórico/contexto relacionado e ações avançadas (cancelar, excluir ou reverter) em menu próprio. Ações destrutivas exigem confirmação e preservam rastreabilidade.

### FAB e linguagem visual MUI
- A página usa um único Fab como ação primária de criação, fixo na posição inferior direita, respeitando safe area e sem cobrir paginação, navegação ou conteúdo.
- A refatoração visual adota Material UI (MUI) progressivamente. A intenção é substituir Bootstrap e CSS específico à medida que cada área é migrada, sem reescrever a aplicação inteira de uma vez.
- Antes de instalar/atualizar dependências, auditar as versões de React, MUI, Emotion e lockfile. A versão alvo deve ser a versão estável atual compatível com o projeto; não assumir que a versão mais recente publicada é automaticamente compatível.
- Usar componentes MUI adequados à função: Card/CardContent, Fab, TextField/InputAdornment, Tabs/Tab, Select/MenuItem, Chip, List/ListItemButton, IconButton, Menu, Dialog ou Drawer, Stack, Grid, Box e Divider.
- Estes são mapeamentos de intenção visual, não autorização para criar wrappers duplicados. Auditar o Design System do Orbe e reutilizar/estender os componentes existentes como wrappers MUI quando adequado.
- Centralizar identidade visual, paleta, tipografia, espaçamento, breakpoints e overrides no ThemeProvider/Design System existente. Evitar estilos locais redundantes e não introduzir !important.
- Não remover Bootstrap nem CSS legado globalmente nesta etapa. Remover apenas dependências/estilos que se tornem comprovadamente desnecessários após migração e validação.
- A documentação oficial da versão efetivamente instalada é a referência de implementação. Confirmar APIs, propriedades e migrações antes de usar exemplos; não copiar padrões de versões antigas.

#### Mobile First — requisito transversal da refatoração
- Mobile First é um requisito de arquitetura e aceitação do Design System, não apenas um ajuste visual posterior. Cada componente e padrão de página deve ser concebido primeiro para viewport móvel e expandido progressivamente para tablet e desktop.
- Não reduzir uma composição desktop para caber no telemóvel. Definir no componente a hierarquia de conteúdo, ações prioritárias, densidade, navegação e interação adequadas a cada contexto.
- Usar os breakpoints centralizados no tema MUI/Design System. Os valores devem ser auditados e alinhados com os breakpoints e tokens existentes; não introduzir uma escala paralela nem alterar o breakpoint global aprovado de navegação: desktop >1024 px e mobile/tablet ≤1024 px.
- Mobile: priorizar leitura vertical, ações principais acessíveis ao toque, formulários em fluxo adequado ao ecrã, alvos de interação confortáveis, safe areas e respeito pela bottom bar fixa. Usar bottom sheet ou drawer quando o padrão móvel aprovado assim o exigir.
- Tablet: aproveitar a largura adicional de forma progressiva, reorganizando grelhas, painéis e controlos sem criar uma segunda implementação funcional.
- Desktop: expandir densidade e disposição quando houver espaço — por exemplo, tabelas, indicadores, filtros e painéis — sem alterar regras, contratos ou semântica da operação.
- A densidade adaptativa não pode comprometer legibilidade, foco, acessibilidade ou distinção entre valor, estado e ações. Não ocultar ações essenciais apenas por falta de espaço; reorganizá-las ou agrupá-las em padrão contextual aprovado.
- Evitar scroll horizontal da página. Quando uma região tiver conteúdo naturalmente largo (por exemplo, filtros ou tabela), o scroll deve ficar confinado e ser intencional, visível/perceptível e manter todos os itens acessíveis. Não usar overflow global como correção genérica.
- Componentes partilhados devem manter uma única fonte de comportamento e lógica. Variantes responsivas podem alterar composição e apresentação, mas não duplicar regras de domínio, estado ou fluxos.
- Nenhum componente ou página é considerado concluído se tiver sido validado apenas em desktop. O QA deve cobrir mobile estreito, tablet e desktop, temas claro/escuro e estados loading, vazio, erro e sucesso, conforme aplicável.
- Validar no mínimo os viewports já usados pelo projeto (320, 375, 768, 1024 e 1440 px), acrescentando larguras intermédias quando o layout revelar pontos de quebra. Verificar overflow, alinhamento, legibilidade, alvos de toque, foco por teclado, safe areas e conteúdo não encoberto pela navegação.
- Esta regra complementa — não substitui — os padrões responsivos específicos já aprovados para AppShell, PageHeader, Movimentos, Rota Financeira e restantes páginas.


### Compatibilidade documental e regras preservadas
Esta decisão atualiza a definição funcional de Movimentos e substitui, para esta página, as regras visuais/funcionais incompatíveis de secções anteriores, incluindo a exclusão total de compras/prestações de cartão da listagem. Não altera os contratos financeiros de compra, alocação, pagamento de fatura, prestação por conta, recorrência ou transferência sem decisão/alteração específica em 02 — Regras financeiras e 06 — Contratos da API.

A gestão completa de faturas permanece em Cartões/Faturas. O movimento de liquidação em Movimentos é um registo de ligação e consulta da operação financeira, não uma segunda despesa nem uma substituição da gestão especializada.

---

## Rota Financeira — aprovado
- Desktop: apresentar uma janela de 3 meses consecutivos em grelha de três colunas, iniciada no mês atual por defeito. Navegação anterior/seguinte desloca a janela 3 meses. A aplicação acompanha a mudança de mês automaticamente enquanto estiver a seguir o mês atual; se o utilizador navegar manualmente, preserva a seleção.
- A navegação para meses anteriores mantém o histórico consultável; não elimina nem congela operações. Ao alterar operações históricas, o read model é atualizado e a projeção futura recalculada a partir do saldo de referência atualizado, sem duplicar efeitos já refletidos nele.
- Ao carregar a página, posicionar o scroll para que a linha do dia local atual fique visível. O dia atual recebe destaque subtil com token semântico, sem competir com os estados de saldo/alerta. O posicionamento inicial deve funcionar em desktop e mobile e não repetir-se em cada atualização de dados.
- Cada mês apresenta título, totais de entradas/saídas, saldo final projetado e tabela diária.
- Mobile: mostrar um mês de cada vez, com navegação mensal, resumo do mês, switch **Só dias com movimento** e tabela adaptada à largura. A lista cresce com a página (sem scroll interno) e termina junto da área reservada à bottom bar; o FAB global fica fixo no viewport e sobrepõe a lista. Pré-carregar o mês seguinte em segundo plano.
- Cabeçalho mobile segue o padrão de Movimentos: título alinhado à esquerda e seletor mensal partilhado alinhado à direita; ocultar subtítulo neste breakpoint.
- Tabela diária: Dia, Entradas, Saídas, Saldo; incluir todos os dias do mês quando o switch está desligado.
- O switch ligado mostra dias com entradas ou saídas positivas exibidas na Rota; dias que contêm apenas transferências não são incluídos, porque transferências não alteram o saldo global nem representam fluxo agregado.
- Selecionar a data abre modal de detalhe; filtros: Todos, Receitas, G. fixos, G. variáveis e Ajustes. Em desktop, manter os filtros numa linha; em mobile, usar grelha responsiva com quebra de linha, sem scroll horizontal obrigatório.
- Totais mensais apenas Entradas e Saídas; sem KPI de saldo inicial. Saldo inicial aparece no detalhe do dia como Ajuste, não como receita/despesa.
- Sem gráfico e sem distinção fixa/variável na tabela principal.
- Entradas e saídas representam efeitos de caixa em contas elegíveis. Transferências não alteram os totais agregados (as duas pernas compensam-se), mas aparecem no detalhe diário como operação neutra. Saldo inicial de conta não é entrada/saída do período.
- Operações realizadas já incluídas no saldo de referência não voltam a alterar o saldo projetado. Os seus efeitos de caixa aparecem na data efetiva para consulta histórica.
- Operações pendentes de gasto/ganho entram na projeção pela data prevista, mesmo sem conta associada. Pendentes com data passada permanecem vencidas/por confirmar; não são deslocadas automaticamente para hoje ou para uma data futura.
- Ocorrências recorrentes futuras em estado pendente devem entrar na projeção pela respetiva data prevista. No detalhe diário, são apresentadas como compromissos comuns, com descrição, valor e estado pendente/vencido, sem identificação visual da recorrência. Quando uma ocorrência é materializada como operação realizada, a projeção da ocorrência pendente é substituída pelo efeito efetivo na data real; a movimentação efetiva também aparece em Movimentos, sem duplicação.
- Na listagem da Rota, não apresentar etiquetas, ícones ou texto que identifiquem um item como recorrência. A linha usa a descrição normal e apenas o estado financeiro com a terminologia já adotada no produto: «Pendente» ou o estado realizado/liquidado correspondente ao tipo de operação (por exemplo, «Pago» para despesa, «Recebido» para receita e «Realizada» para transferência; manter também «Parcialmente pago» quando aplicável). A origem recorrente só é apresentada quando o utilizador abre o próprio movimento — clicando na respetiva linha — no modal partilhado de detalhe do movimento. Não apresentar essa informação no detalhe do dia (`RouteDayModal`), que é uma camada distinta.
- Compras com cartão e prestações individuais são apresentadas em Cartões/Faturas, não em Movimentos. Na Rota, cada fatura é projetada uma única vez pelo seu valor ainda por pagar (`open_amount`), na data de vencimento, esteja aberta ou fechada. A fatura é apresentada no detalhe do dia. Faturas vencidas permanecem vencidas, aparecem agrupadas no resumo e não são reagendadas automaticamente.
- O saldo de referência é calculado a partir dos lançamentos realizados válidos dirigidos a contas bancárias, dinheiro e carteiras digitais (tratadas como equivalentes de caixa); cartões de crédito ficam excluídos. A referência considera efeitos efetivos até à data local de cálculo.
- **Regra central do saldo projetado:** saldo projetado do dia = saldo projetado do dia anterior + entradas planeadas − saídas planeadas. O saldo projetado de hoje parte do saldo efetivo de referência e considera compromissos pendentes vencidos ou com vencimento hoje que ainda não foram liquidados. Compromissos com vencimento futuro só entram na respetiva data. Quando há liquidação, a previsão é substituída pelo efeito efetivo na data real, sem duplicação.
- Para dias anteriores à referência, o saldo histórico é reconstruído retrocedendo os efeitos realizados posteriores à data. Para dias futuros, a projeção avança a partir do saldo de referência. A passagem entre meses é uma sequência contínua: o saldo final de um mês é o saldo de partida do dia seguinte, sem reinicialização mensal.
- A API mantém 24 meses como valor padrão compatível, mas a interface pede apenas a janela necessária: desktop consulta 3 meses visíveis e pré-carrega os 3 seguintes; mobile consulta 1 mês visível e pré-carrega o seguinte. Os meses são cacheados individualmente por 60 segundos e reutilizados ao navegar; meses anteriores são carregados sob demanda. O buffer nunca é montado no DOM até ficar visível.
- O horizonte máximo disponível é de 24 meses a partir do mês de referência. A Rota deve renderizar todas as ocorrências recorrentes elegíveis dentro do intervalo de meses efetivamente consultado, cada uma na sua data prevista; recorrências sem data final continuam a ser consideradas à medida que o utilizador avança na janela, até ao limite de 24 meses. A interface mantém o carregamento incremental descrito acima e não carrega os 24 meses no arranque.
- A Rota é uma representação calculada do cenário financeiro, não uma fonte de verdade nem um módulo financeiro independente. Consulta a mesma base de dados, operações, lançamentos, faturas e regras comuns do Orbe; não cria entidades, operações, regras ou persistência financeira paralelas.
- Quando uma operação planeada é confirmada como realizada, o efeito projetado correspondente é substituído pelo efeito efetivo na data efetiva, sem dupla contagem. Alterações/cancelamentos recalculam o cenário conforme as regras centrais.
- Uma operação realizada só pode ter data efetiva de hoje ou passada; não é possível registar um pagamento futuro como já realizado. A Rota usa a data real do pagamento. Efeitos realizados já incorporados no saldo de referência não são reaplicados.
- Crédito/estorno de cartão segue o extrato e a aplicação efetiva do emissor: reduz a fatura/ciclo em que o emissor o lançou; não se presume abatimento à fatura mais antiga. Crédito mantido no cartão continua como crédito do cartão e é compensado conforme o emissor; devolução para conta bancária é entrada nessa conta na data real.
- Saldo diário e saldo final são apresentados apenas quando o saldo de referência e os efeitos necessários são válidos; em caso de dados financeiros inválidos, indicar indisponibilidade em vez de inventar valores.
- Cor apenas no valor/célula do saldo, nunca na linha nem em badges/legendas. Saldo diário negativo à precisão apresentada (arredondado a cêntimos) recebe cor de perigo; saldo não negativo/zero mantém cor neutra. Saldo final do mês recebe cor apenas quando o valor apresentado é negativo.
- O FAB global é o único ponto de criação; não adicionar botão + local. O Dashboard é uma vista de acompanhamento: não apresenta FAB nem ações diretas nos últimos movimentos; oferece apenas navegação contextual.

## Contas — aprovado
- Cabeçalho Contas sem botão + local; a ação Nova conta é apresentada pelo botão flutuante global (+), contextual à página.
- Card/KPI Saldo total imediatamente abaixo do cabeçalho, antes dos filtros e da lista.
- Filtro de contas ativas/encerradas.
- Secção **As minhas contas**, apresentada acima da lista.
- Linha: ícone, nome, instituição/descrição abaixo, saldo atual calculado à direita e menu contextual `⋮`.
- O menu contextual de cada conta inclui o acesso **Conferir saldo**. Não existe acesso global de conferência no fim da página.
- A conferência abre a subpágina da conta selecionada: comparar saldo calculado e saldo real informado; mostrar diferença e histórico; registar comparação/data sem criar movimentos nem alterar saldo calculado.
- O saldo atual inclui o saldo inicial da conta e todos os lançamentos realizados válidos posteriores; pendentes e projeções não entram.
- Na criação, o utilizador informa o saldo existente no início da utilização da conta no Orbe. Esse valor é posição de abertura, não receita/despesa nem KPI separado.
- O saldo inicial não pode ser sobrescrito no modal de edição; correções exigem ação rastreável própria, conforme regras financeiras.

## Cartões — aprovado
Reutiliza estrutura de Contas.
- Cabeçalho Cartões sem botão + local; a ação Novo cartão é apresentada pelo botão flutuante global (+), contextual à página.
- KPI TOTAL EM DÍVIDA e número de cartões.
- Secção Os meus cartões.
- Cada cartão: ícone/nome/chevron; Utilizado e Limite total; barra de utilização; Disponível e percentagem utilizada; linha discreta com fecho e vencimento.
- Fatura só aparece ao entrar no cartão.
- Não mostrar banco nem últimos dígitos.

## Obrigações — sem página principal
- Não existe página autónoma de Dívidas na navegação principal.
- A obrigação continua a ser uma entidade/efeito financeiro do modelo, não um tipo de operação independente.
- Consultar uma obrigação a partir do movimento, fatura ou detalhe que a originou, conforme a relação disponível.
- Pagamentos/liquidações são ações sobre a obrigação associada e não criam um segundo gasto.
- Gestão avançada de financiamento ou dívida preexistente exige fluxo próprio, ainda por especificar; não reintroduzir uma página autónoma sem decisão explícita.

## Relatórios — aprovado
- Cabeçalho com título, descrição curta e seletor mês/ano; reutilizar o `MonthSelector` e o padrão responsivo de Movimentos.
- Mobile-first: uma coluna com a evolução mensal em primeiro lugar, seguida de despesas por categoria e resumo do mês. Desktop mantém o gráfico em largura total e coloca categorias e resumo em duas colunas quando houver espaço.
- Não apresentar cartões KPI no topo. O gráfico diário é o elemento analítico principal.
- Evolução diária: receitas e despesas realizadas agregadas por dia do mês selecionado. Excluir pendentes, canceladas, transferências e projeções.
- Despesas por categoria: ranking das cinco principais categorias com barras proporcionais à participação no total de despesas realizadas; incluir “Sem categoria” quando aplicável.
- Resumo do mês: receitas realizadas, despesas realizadas e resultado líquido (receitas menos despesas).
- Acessibilidade do gráfico: legenda, descrição acessível e tabela de valores diários consultável por disclosure; respeitar foco visível e preferência de movimento reduzido.
- Usar exclusivamente operações reais disponíveis na API e a formatação/moeda centralizada existente. Estados de carregamento, erro e ausência de dados devem ser explícitos.
- Não apresentar nesta iteração atividade por conta, cartões/faturas ou obrigações como painéis autónomos; não duplicar a lista de movimentos. Estas análises exigem decisão/escopo próprio e dados adequados.
- Não introduzir bibliotecas de UI ou gráficos. Utilizar React/TypeScript, SVG sem dependência externa, CSS e componentes/providers existentes.
- Breakpoints seguem o shell do Orbe: sidebar acima de 1024 px e bottom bar até 1024 px. Renderizar uma única arquitetura funcional, adaptada por CSS; evitar layouts paralelos que provoquem duplicação ou desformatação.

### Comportamento aprovado — Relatórios e moeda (2026-11-27)
- O seletor de mês/ano de Relatórios reutiliza o componente e o padrão responsivo de posicionamento/alinhamento já adotado em Movimentos. Não criar um novo padrão de cabeçalho ou deslocar o seletor.
- Relatórios apresenta apenas operações realizadas no período selecionado; não inclui pendentes, canceladas ou projeções.
- Evolução diária e resumo devem derivar das mesmas operações realizadas e não duplicar transferências ou efeitos de operações com múltiplos lançamentos.
- A participação por categoria é calculada sobre o total de despesas realizadas do mês; a ordenação mostra as cinco maiores categorias.
- A preferência de moeda altera exclusivamente o símbolo apresentado na interface. Não efetua câmbio, conversão, alteração de valores guardados, saldos, cálculos, precisão ou escala. É uma preferência de apresentação, não uma alteração da denominação financeira dos movimentos.
- A implementação deve centralizar a preferência e a formatação para evitar formatadores divergentes entre páginas. A escolha persistida no navegador não altera os dados da API nem implica sincronização entre dispositivos.
- O tema é uma preferência visual global, persistida no navegador. Não altera dados nem regras financeiras.

## Configurações — aprovado
- Preferências: Perfil, Moeda de apresentação, Categorias, Aparência e preferências.
- Moeda de apresentação: lista de 10 símbolos monetários, incluindo Real brasileiro (BRL, R$); a seleção altera apenas o símbolo apresentado, sem conversão nem alteração de valor.
- Aparência: Claro, Escuro e Sistema; preferência guardada localmente e aplicada globalmente. Sistema acompanha `prefers-color-scheme`.
- Segurança e Dados: Segurança, Dados e cópias de segurança.
- Sobre o Orbe.
- Não editar movimentos, contas, cartões ou obrigações diretamente nesta página.

## Ordem de desenho aprovada
Concluir páginas principais; desenhar subpáginas; definir modais; auditar consistência e reaproveitamento.

## Regra de implementação frontend
As especificações desta documentação definem comportamento e apresentação, não a estrutura do código. A implementação deve respeitar o padrão frontend em [04 — Arquitetura, modelo e auditoria](04-arquitetura-modelo-e-auditoria.md#frontend-web). Não reproduzir no código a estrutura monolítica de um protótipo HTML de referência.

## Rota Financeira — organização frontend (correção de arquitetura, 2026-11-25)

---

**Estado:** aprovado pelo utilizador  
**Data da aprovação:** 24/11/2026  
**Âmbito:** interface, composição visual, responsividade e interação dos formulários  
**Stack do projeto:** React, TypeScript, Vite, HTML semântico e CSS; primitives próprias do design system em `web/src/design-system/`  
**Documento único de referência:** este ficheiro substitui integralmente qualquer versão anterior desta especificação.

---

## 1. Objetivo e instrução principal

Este documento transmite a outra IA ou equipa como construir visualmente os formulários do Orbe de acordo com as decisões aprovadas pelo utilizador.

A implementação deve reproduzir os padrões, a hierarquia e os comportamentos descritos aqui. A IA não deve escolher livremente outro padrão visual, simplificar decisões aprovadas ou introduzir componentes visuais incompatíveis.

**Este documento é uma especificação visual e de interação, não uma especificação funcional.** Não define regras financeiras, campos definitivos, permissões, validações de negócio, estados financeiros, contratos de API ou arquitetura de backend.

### Regras inegociáveis

1. Não redesenhar, alterar ou usar o Dashboard como espaço de experimentação. O Dashboard está aprovado.
2. Preservar o Design System, os tokens, a tipografia, os ícones e os componentes existentes no repositório.
3. Não inventar campos, opções, dados, regras, permissões, estados ou fluxos de negócio.
4. Não interpretar wireframes ou exemplos como autorização para criar campos funcionais.
5. Não alterar backend, API, base de dados, migrations, persistência ou motor financeiro por causa deste documento.
6. Não implementar uma ação que não esteja permitida pelas regras funcionais existentes.
7. Se faltar informação funcional, manter o espaço visual neutro ou assinalar a dependência; não inventar uma solução.
8. Reutilizar componentes existentes sempre que cumpram esta especificação.
9. As decisões abaixo estão aprovadas. Não voltar a perguntar ao utilizador sobre elas sem identificar um conflito real.
10. A aprovação deste documento não é, por si só, autorização para iniciar a implementação. A implementação depende de pedido explícito.

---

## 2. Identidade visual do Orbe

### 2.1 Princípios

- Interface limpa, contemporânea, financeira e discreta.
- Hierarquia visual clara: título, contexto, valor principal, campos, ações.
- Espaçamento consistente e alinhamento rigoroso.
- Evitar excesso de cartões, contornos decorativos, sombras fortes, gradientes ou elementos ornamentais.
- Não competir visualmente com o conteúdo financeiro.
- Manter consistência entre desktop e mobile; adaptar a disposição, não criar identidades diferentes.

### 2.2 Tokens existentes

Usar os tokens já definidos no Design System. A referência visual conhecida inclui:

| Função | Referência |
|---|---|
| Primary | Violeta `#6254f5` |
| Background | `#f7f8fc` |
| Surface | Branco |
| Texto principal | `#17152e` |
| Texto secundário | `#73758a` |
| Border | `#e8e9f0` |
| Sucesso | Token de sucesso existente |
| Erro/perigo | Token de danger existente |

Os valores acima são referências do sistema atual, não autorização para duplicar cores hardcoded. Procurar e utilizar os tokens reais do projeto. Se os tokens tiverem evoluído, prevalece o Design System atual.

### 2.2.1 Consistência de layout e spacing — regra obrigatória

- Antes de criar ou alterar margens, padding, gaps, largura de conteúdo ou alinhamentos, localizar os tokens, containers e padrões já usados no Design System e no AppShell.
- Usar uma escala central de spacing e os containers/gutters partilhados. Não criar uma escala paralela por página nem repetir valores arbitrários em CSS/JSX.
- Elementos equivalentes (cabeçalhos, cards, painéis, filtros, tabelas e estados vazios) devem usar o mesmo padrão de margem/padding. Diferenças só são permitidas por densidade, hierarquia ou breakpoint com razão funcional explícita.
- CSS local deve expressar uma exceção real da feature, não corrigir inconsistências do sistema com overrides ad hoc.
- Não usar `!important` para estabelecer a arquitetura de spacing; se já existir, avaliar e remover ao consolidar o estilo afetado, sem provocar regressões.
- Não acrescentar tokens duplicados se já houver token equivalente. Se a escala atual estiver incompleta ou contraditória, consolidar a fonte única e atualizar os usos relevantes no escopo tocado.
- Ao tocar numa página, verificar pelo menos a página e uma página comparável; comparar desktop/tablet/mobile e temas suportados.
- Qualquer exceção não corrigida deve ficar documentada com página/componente, motivo e condição para remoção.

**Critério de aceite:** o diff não adiciona uma nova camada de margens/paddings contraditórios; valores equivalentes vêm de tokens/padrões comuns; exceções são justificadas; lint/build e QA visual aplicável são reportados.

### 2.3 Campos e etiquetas

- Todos os campos usam apresentação contornada (outlined).
- A etiqueta fica acima do campo, nunca como substituto permanente dentro do campo.
- O campo deve ter leitura clara de estado normal, foco, preenchido, desativado e erro, quando esses estados forem aplicáveis.
- Placeholders são auxiliares e não substituem etiquetas.
- Não misturar estilos de campo preenchido e contornado no mesmo formulário sem motivo previsto no Design System.

### 2.4 Botões

- A ação principal usa botão preenchido (filled), com a cor primary do Design System.
- Ações secundárias usam o estilo secundário já existente no sistema.
- A hierarquia deve ser inequívoca: uma ação principal por contexto de submissão.
- Os formulários não devem criar um FAB próprio nem duplicar o ponto de entrada de criação da aplicação. O FAB global pertence ao `AppShell`. Em Movimentos e Rota Financeira mantém as três opções fixas (Novo gasto, Novo rendimento e Nova transferência); Dashboard é read-only, sem FAB nem ações diretas; nas páginas de gestão de entidades, as ações próprias permanecem no contexto aprovado da página. O formulário só abre quando a ação e o contrato estão disponíveis.
- Estados de carregamento mantêm a identidade e a dimensão do botão.

---

## 3. Recipientes e composição responsiva

A escolha do recipiente está aprovada:

| Contexto | Recipiente |
|---|---|
| Desktop | Modal centralizado |
| Tablet | Modal centralizado |
| Mobile | Bottom sheet |
| Formulário extenso | Ecrã completo (full screen) |

### 3.1 Modal centralizado — desktop e tablet

Composição, de cima para baixo:

1. Cabeçalho com título e controlo de fechar.
2. Conteúdo do formulário.
3. Rodapé de ações fixo.

Regras:
- O modal fica centrado no viewport.
- Deve ter largura adequada ao conteúdo, sem ocupar desnecessariamente todo o ecrã.
- O conteúdo pode fazer scroll sem deslocar o cabeçalho nem o rodapé.
- O rodapé permanece visível.
- O fundo da aplicação fica visualmente secundário enquanto o modal está aberto.
- Não empilhar modais para fluxos normais de formulário.

### 3.2 Bottom sheet — mobile

Composição, de cima para baixo:

1. Identificador visual do sheet, se já fizer parte do padrão do projeto.
2. Cabeçalho com título e controlo de fechar.
3. Conteúdo rolável.
4. Rodapé de ações fixo.

Regras:
- O sheet ocupa a largura disponível.
- A abertura deve parecer uma superfície contínua ligada à base do ecrã.
- Cantos superiores arredondados, conforme os tokens existentes.
- O conteúdo pode fazer scroll; cabeçalho e rodapé permanecem acessíveis.
- Respeitar safe areas.
- O teclado não pode tapar o campo ativo nem as ações.
- Não fechar acidentalmente durante a interação com campos.
- Não transformar formulários extensos em sheets comprimidos: usar full screen.

### 3.3 Formulário em ecrã completo

Usar para formulários classificados como extensos, especialmente quando existe navegação por etapas.

Composição:
1. Cabeçalho com título, contexto e fecho.
2. Indicador da etapa/progresso.
3. Conteúdo da etapa atual, com scroll quando necessário.
4. Rodapé fixo com ações de navegação.

Regras:
- O ecrã completo não significa que todos os campos devam aparecer de uma só vez.
- A etapa atual deve ter foco visual.
- Não mostrar etapas futuras como se fossem formulários já preenchíveis.
- Preservar os valores ao avançar e voltar.
- Não dividir formulários curtos em etapas artificiais.

### 3.4 Dimensões e breakpoints

Não introduzir dimensões arbitrárias nesta especificação. Consultar os breakpoints, espaçamentos, raios e tamanhos já definidos no projeto. A regra visual aprovada é o tipo de recipiente e a sua composição, não um conjunto novo de medidas hardcoded.

---

## 4. Estrutura padrão de um formulário

A estrutura visual comum é:

```text
┌──────────────────────────────────────┐
│ Título do formulário              [X]│  Cabeçalho
├──────────────────────────────────────┤
│                                      │
│ Etiqueta                             │
│ ┌──────────────────────────────────┐ │
│ │ Campo contornado                 │ │
│ └──────────────────────────────────┘ │
│                                      │
│ Etiqueta                             │
│ ┌──────────────────────────────────┐ │
│ │ Campo contornado                 │ │
│ └──────────────────────────────────┘ │
│                                      │
│ Conteúdo adicional, se aplicável     │  Área rolável
│                                      │
├──────────────────────────────────────┤
│ [Ação secundária] [Ação principal]   │  Rodapé fixo
└──────────────────────────────────────┘
```

O desenho é um wireframe estrutural, não uma imagem final nem uma definição de campos.

### Regras

- O título identifica claramente a operação.
- As etiquetas ficam imediatamente acima dos respetivos campos.
- Os campos seguem uma ordem visual lógica definida pelo formulário funcional.
- O conteúdo não deve ficar encostado aos limites do recipiente.
- O rodapé é separado do conteúdo por uma divisão subtil ou pelo tratamento já usado no Design System.
- O rodapé não pode cobrir o último campo.
- Em formulários com scroll, o scroll pertence ao conteúdo, não ao recipiente inteiro.
- O formulário deve manter alinhamentos consistentes.

---

## 5. Campos e controlos reutilizáveis

### 5.1 Campo de texto

- Etiqueta superior.
- Input contornado.
- Placeholder apenas quando ajuda a explicar o formato esperado.
- Mensagem de erro diretamente associada ao campo.
- Não adicionar ícones internos decorativos por defeito.

### 5.2 Valor monetário — destaque

O valor é um dos elementos visuais centrais do formulário.

- Apresentar o valor com maior destaque tipográfico do que os restantes campos.
- Manter a etiqueta acima do campo.
- A moeda deve ser identificável sem competir com o número.
- Não incorporar um teclado numérico permanente na interface.
- Não usar um cartão decorativo separado apenas para aumentar o valor.
- O campo continua a respeitar a linguagem outlined do Design System.

Wireframe de intenção:

```text
Valor
┌──────────────────────────────────────┐
│  €                         125,00    │
└──────────────────────────────────────┘
```

O exemplo é ilustrativo. Não determina moeda, valor, escala decimal ou regra de formatação.

### 5.3 Categorias — lista simples com ícones

**Decisão aprovada: lista simples.**

- Apresentar opções em linhas compactas.
- Ícone à esquerda, nome da categoria ao lado.
- Estado selecionado visível, sem transformar toda a lista numa grelha de cartões.
- Não usar grelha.
- Não usar pesquisa como padrão.
- Não inventar categorias nem ícones específicos: usar os dados e ícones existentes.

Wireframe:

```text
Escolher categoria
┌──────────────────────────────────────┐
│ [ícone] Categoria existente       ✓  │
│ [ícone] Categoria existente          │
│ [ícone] Categoria existente          │
└──────────────────────────────────────┘
```

### 5.4 Contas e cartões — lista compacta

- Apresentar cada opção numa linha compacta.
- Nome da conta/cartão como elemento principal.
- Informação secundária apenas quando já existe e é relevante.
- Seleção facilmente identificável.
- Não usar cartões grandes nem pré-visualizações de cartão dentro do seletor.
- A pré-visualização visual do cartão é exclusiva do formulário de criação/edição de cartão.

### 5.5 Data — atalhos rápidos

Apresentar os atalhos junto ao controlo de data:

```text
Data
[ Hoje ] [ Ontem ] [ Escolher data ]
```

- Os atalhos devem ser compactos e visualmente relacionados com o campo.
- O atalho ativo deve ter estado selecionado claro.
- “Escolher data” abre o mecanismo de seleção de data adequado ao dispositivo.
- Não inferir restrições de datas a partir deste padrão visual.

---

## 6. Especificação visual por formulário

Os campos efetivos e a sua obrigatoriedade devem vir da documentação funcional aprovada. Esta secção define a composição visual, não uma lista nova de campos.

### 6.1 Gasto (natureza técnica: `EXPENSE`)

**Recipiente:** modal centralizado em desktop/tablet; bottom sheet em mobile, salvo se o formulário for classificado como extenso pela especificação funcional.

**Composição:**
1. Título de interface **Novo gasto**.
2. Campo de valor em destaque, correspondente ao valor total do gasto.
3. Campos funcionais do gasto, com etiquetas superiores e contorno.
4. Seletor de categoria em lista simples com ícones.
5. Para um gasto **realizado**, apresentar o seletor do destino/instrumento financeiro suportado pelo fluxo (por exemplo, conta ou cartão/fatura); a seleção adequada é obrigatória antes de guardar. Para um gasto **pendente**, ocultar completamente este campo: não apresentar nem exigir conta, cartão, fatura ou meio de liquidação. Ao confirmar o pendente como realizado, recolher então os dados necessários. A obrigação, quando aplicável, deriva do gasto; não se cria uma segunda despesa nem se exige uma ação genérica paralela **Nova dívida**.
6. Controlo de data com atalhos rápidos.
7. Rodapé fixo com ação secundária e ação principal.

**Regras visuais e de apresentação:**
- O estado (Pendente/Realizado) determina os campos de liquidação antes de guardar.
- Em Pendente, não renderizar seletor, placeholder, resumo ou campo de conta/cartão/meio de liquidação; a ausência é intencional, não um campo por preencher.
- Em Realizado, apresentar o destino/instrumento adequado e impedir guardar enquanto não estiver selecionado.
- Valor total do gasto é o primeiro foco visual no formulário.
- Campos restantes devem ter hierarquia mais discreta.
- Não transformar cada campo num cartão independente.
- A ordem funcional definitiva dos campos deve ser respeitada; não inventar campos adicionais.
- Na listagem mensal, uma compra parcelada mostra apenas o valor da prestação do período. O valor total fica oculto até abrir o detalhe; a indicação de prestações pagas é secundária e discreta.
- O pagamento posterior de fatura/obrigação é uma liquidação, não um novo gasto.

Wireframe conceptual:

```text
Novo gasto                             [X]
Valor total
┌──────────────────────────────────────┐
│ €                         0,00       │
└──────────────────────────────────────┘
[Campos definidos pela especificação funcional]
Categoria
[Lista simples com ícones]
Estado
[Pendente / Realizado]

[Se Realizado: Conta / Cartão ou outro destino suportado]
[Se Pendente: não mostrar campos de liquidação]
Data
[Hoje] [Ontem] [Escolher data]
────────────────────────────────────────
[Cancelar]                 [Guardar]
```

**Limite funcional:** esta composição aprova a regra de apresentação e validação de destino por estado; não cria endpoints nem fecha todos os campos/regras de obrigações genéricas, financiamento ou pagamento parcial. Para destinos ainda sem contrato, a opção não pode ser apresentada como executável.

### 6.2 Receita

**Estrutura:** igual à despesa.

- Reutilizar a hierarquia, o espaçamento, o tipo de campos e o recipiente.
- A receita mantém a mesma identidade visual geral.
- Distinguir a natureza da operação com tratamento visual coerente, por exemplo na cor do valor, sem criar um segundo design system.
- Não usar uma cor diferente em todos os elementos indiscriminadamente.
- Se a receita usar categorias ou campos diferentes por regra funcional, respeitar essa diferença sem alterar a estrutura visual comum.
- Para um rendimento **realizado**, apresentar e exigir a conta/destino suportado onde o valor entrou antes de guardar.
- Para um rendimento **pendente**, ocultar completamente a seleção de conta/cartão/destino; não apresentar nem exigir instrumento financeiro. Ao confirmar o recebimento, recolher então o destino necessário.

### 6.3 Transferência

**Recipiente:** modal centralizado em desktop/tablet; bottom sheet em mobile, salvo classificação funcional diferente.

**Composição (formulário simplificado):**
1. Título de transferência.
2. Valor.
3. Seletor compacto da conta de origem.
4. Elemento visual claro de separação/direção entre origem e destino.
5. Seletor compacto da conta de destino.
6. Caixa de observações opcional.
7. Rodapé fixo.

**Comportamento aprovado:**
- A transferência é sempre registada como efetiva; guardar representa a confirmação explícita de que a movimentação aconteceu.
- As duas pernas são criadas como REALIZED, com a mesma data efetiva automática do dia do registo.
- Não apresentar datas editáveis, estados pendentes, confirmação separada de saída/entrada nem opções de programação.
- A observação é enviada no campo description já suportado pelo contrato de transferência; não requer alteração da API.

**Regras:**
- Origem e destino têm de ser visualmente distinguíveis.
- Não apresentar os dois seletores como um campo ambíguo.
- Não usar a identidade de despesa ou receita.
- Não adicionar animações ou ilustrações que prejudiquem a leitura.

Wireframe:

```text
Nova transferência                    [X]
Valor
[€                              0,00]
Conta de origem
[Selecionar conta de origem     ▾]
              ↓
Conta de destino
[Selecionar conta de destino    ▾]
Observações (opcional)
[                                ]
────────────────────────────────────────
[Cancelar]              [Guardar transferência]
```

### 6.4 Criar/editar conta

- Formulário simples, sem etapas.
- Campos organizados em sequência vertical.
- Recipiente responsivo conforme a secção 3.
- Rodapé fixo.
- Edição reutiliza a mesma composição de criação, preenchida com os dados existentes.
- Na criação, incluir o campo funcional **Saldo inicial** conforme `docs/02-regras-financeiras.md`: valor existente no início da utilização da conta no Orbe; não é receita/despesa.
- Na edição, não permitir sobrescrever o saldo inicial ou o efeito financeiro de abertura. A abertura original deve ser preservada; correção exige fluxo rastreável definido pela especificação funcional.
- Não criar pré-visualização decorativa de conta.
- Não acrescentar campos não definidos funcionalmente.

**Regra funcional associada:** saldo inicial zero não gera lançamento; saldo inicial não zero gera uma única operação de abertura com efeito realizado na conta, confirmada atomicamente com a criação. O campo não deve ser confundido com o saldo atual, que é derivado dos lançamentos válidos.

### 6.5 Criar/editar cartão

**Elemento distintivo aprovado: pré-visualização visual do cartão.**

Composição:
1. Cabeçalho do formulário.
2. Pré-visualização do cartão numa área própria e visualmente destacada.
3. Campos funcionais de criação/edição organizados abaixo.
4. Rodapé fixo.

Regras da pré-visualização:
- Deve parecer um cartão, com proporções e tratamento visual coerentes com o Orbe.
- Usar apenas informação que exista nos campos/dados efetivos.
- Não inventar banco, bandeira, últimos dígitos, titular, número, validade ou outros dados.
- Se um dado não existir, não o fabricar para preencher o desenho.
- A pré-visualização é informativa; não deve dominar o formulário.
- Na edição, atualizar a pré-visualização com os dados disponíveis.

Wireframe conceptual:

```text
Novo cartão                            [X]
┌──────────────────────────────────────┐
│                                      │
│        PRÉ-VISUALIZAÇÃO              │
│        Dados realmente disponíveis   │
│                                      │
└──────────────────────────────────────┘
[Campos definidos pela especificação funcional]
────────────────────────────────────────
[Cancelar]                 [Guardar]
```

### 6.6 Saldo inicial

- Formulário próprio e visualmente separado dos formulários de despesa/receita.
- Utilizar ecrã completo quando classificado como extenso, sobretudo em mobile.
- Explicar visualmente o contexto da operação através do título e de um resumo dos dados definidos funcionalmente.
- Se houver várias etapas, aplicar o padrão multi-step da secção 7.
- Não o representar como despesa ou receita.
- Não inventar campos, valores ou distribuições.

### 6.7 Pagamento de fatura

- Apresentar um resumo visual da operação antes da confirmação.
- O resumo deve agrupar os dados reais da operação numa área fácil de rever.
- Destacar a informação principal sem criar cartões excessivos.
- Se existirem valores/distribuições definidos funcionalmente, apresentá-los de forma legível e alinhada.
- A ação final deve ser claramente distinguível.
- Não inventar montantes, distribuições, faturas ou regras de pagamento.
- O resumo não substitui a confirmação exigida pela regra funcional.

### 6.8 Edição, eliminação e reversão

**Edição**
- Reutilizar a composição do formulário de criação.
- Alterar apenas o título/contexto e preencher os valores existentes.
- Não criar um formulário de edição com design independente.

**Eliminação**
- Confirmação contextual.
- Identificar claramente o registo alvo e apresentar detalhes disponíveis suficientes para evitar ambiguidade.
- A ação destrutiva deve ser visualmente diferenciada e não ser confundida com a ação neutra.

**Reversão**
- Confirmação contextual própria.
- Mostrar detalhes da operação original.
- Deixar claro que se trata de reverter a operação, não de eliminar ou editar o registo.
- Não inventar efeitos ou consequências financeiras no texto da confirmação.

---

## 7. Formulários extensos e navegação por etapas

**Decisão aprovada: multi-step.**

Formulários extensos são divididos em etapas, apresentados em ecrã completo. Não usar um formulário longo com todos os campos empilhados quando a sua extensão justificar etapas.

### 7.1 Estrutura

```text
┌──────────────────────────────────────┐
│ Título do formulário              [X]│
│ Etapa 2 de N                         │
│ [●────●────○────○]                   │
├──────────────────────────────────────┤
│                                      │
│ Título/objetivo da etapa atual       │
│                                      │
│ Campos desta etapa                  │
│                                      │
│                                      │
├──────────────────────────────────────┤
│ [Voltar]                  [Continuar]│
└──────────────────────────────────────┘
```

O número de etapas, títulos e campos dependem do formulário funcional. Não criar etapas ou conteúdo para preencher um indicador.

### 7.2 Regras de interação

- Indicar claramente a etapa atual e o progresso.
- Mostrar apenas os campos da etapa atual, salvo se uma pré-visualização/resumo tiver sido aprovada para aquele fluxo.
- A ação principal avança para a próxima etapa.
- A ação de voltar permite rever etapas anteriores.
- Preservar os dados preenchidos ao avançar e voltar.
- Não perder valores ao ocorrer um erro.
- A última etapa apresenta a ação final adequada ao fluxo.
- Não permitir avançar quando as validações funcionais daquela etapa falharem; não inventar validações.
- A navegação entre etapas não deve parecer uma sequência de páginas independentes.

### 7.3 Rodapé fixo

- O rodapé permanece fixo enquanto o conteúdo da etapa faz scroll.
- No mobile, considerar teclado e safe areas.
- Os botões devem ter hierarquia clara.
- Não colocar ações principais apenas no topo ou no fim do conteúdo rolável.

---

## 8. Abertura dos formulários

**Decisão aprovada: FAB global para criação de operações.**

- Em Movimentos e Rota Financeira, o FAB global (+) apresenta sempre as mesmas opções, pela mesma ordem: **Novo gasto**, **Novo rendimento**, **Nova transferência**. No Dashboard, o FAB e ações de operação ficam ocultos.
- O contexto de Movimentos/Rota não altera nem substitui estas três opções. A Rota Financeira é uma vista temporal dos mesmos dados, não um módulo separado de criação. O Dashboard não é ponto de criação.
- As ações de gestão de entidades (por exemplo, criar conta ou cartão) permanecem no contexto da respetiva página, conforme a navegação aprovada.
- Não duplicar o ponto de entrada de criação no cabeçalho, lista ou formulário.
- Não expor ações indisponíveis como executáveis; a existência de uma opção não confirma que o formulário/contrato esteja implementado.
- O FAB e a navegação global são definidos no `AppShell`; os formulários não criam FAB próprio.

---

## 9. Rodapé fixo e fecho com alterações

### 9.1 Rodapé fixo — decisão fixed

- A área de ações fica presa à base do recipiente.
- O conteúdo do formulário é a única área que faz scroll.
- Deve existir separação visual suficiente entre conteúdo e rodapé.
- O último campo deve continuar acessível e não ficar escondido atrás do rodapé.
- Em mobile, respeitar safe areas e o teclado.
- O rodapé deve manter os mesmos alinhamentos e hierarquia entre formulários.

### 9.2 Fecho — decisão preserve

Quando o utilizador tenta sair com alterações por guardar:

```text
┌──────────────────────────────────────┐
│ Existem alterações por guardar       │
│                                      │
│ Se sair agora, as alterações não     │
│ serão guardadas.                     │
│                                      │
│ [Continuar a editar]                 │
│ [Sair sem guardar]                   │
└──────────────────────────────────────┘
```

- Mostrar confirmação adaptada ao dispositivo: modal central em desktop/tablet e diálogo inferior em mobile.
- A opção de continuar fecha o aviso e mantém o formulário intacto.
- A opção de sair sem guardar descarta os valores locais do formulário.
- Nunca descartar automaticamente quando o utilizador apenas tenta fechar.
- Não mostrar aviso se não existirem alterações por guardar.
- Não assumir persistência de rascunhos depois de fechar ou atualizar a página.

---

## 10. Confirmações, menus e feedback

### 10.1 Confirmações adaptativas

| Dispositivo | Apresentação |
|---|---|
| Desktop/tablet | Modal centralizado |
| Mobile | Diálogo inferior |

Confirmações devem ter:
- Título claro.
- Explicação curta e contextual.
- Identificação do objeto/operação quando aplicável.
- Ação de cancelamento/continuação.
- Ação principal coerente com a decisão.

### 10.2 Menus contextuais

- Adaptar ao dispositivo.
- Desktop/tablet: menu contextual ancorado ao elemento que o abriu, se esse for o padrão existente.
- Mobile: bottom sheet.
- Mostrar apenas ações permitidas naquele contexto.
- Não criar menus com opções indisponíveis ou meramente decorativas.

### 10.3 Toast

- Discreto, curto e sem ocupar a área principal.
- Usar o padrão de Toast já existente.
- Não substituir mensagens de erro que exijam ação ou correção.
- Não usar Toast como confirmação única de uma ação destrutiva.

### 10.4 Loading

- O indicador aparece dentro do botão que iniciou a ação.
- Manter o rótulo ou contexto da ação legível.
- Evitar deslocamento do layout durante o carregamento.
- Não criar ecrã de loading total para uma ação localizada, salvo necessidade real do sistema.

### 10.5 Erros

- Erro de campo imediatamente junto ao campo correspondente.
- Erro geral junto à área ou ação que falhou.
- Não depender apenas de cor: usar mensagem textual e estado visual.
- Não apresentar erros técnicos internos ao utilizador.

### 10.6 Estados vazios

- Aparecem no local onde o conteúdo deveria estar.
- Explicam de forma concisa que não existem opções/registos disponíveis.
- A ação auxiliar só aparece se existir uma ação funcional real e permitida.
- Não criar ilustrações ou CTA fictícios para preencher espaço.

---

## 11. Componentes visuais a reutilizar

Esta é uma lista de responsabilidades visuais, não uma exigência de nomes ou props. Antes de criar componentes, verificar o Design System e o código existente.

| Padrão/componente | Responsabilidade visual |
|---|---|
| Recipiente responsivo | Escolher modal, sheet ou full screen conforme contexto |
| Modal central | Formulários/diálogos desktop e tablet |
| Bottom sheet | Formulários/menus/diálogos mobile |
| Formulário full screen | Formulários extensos |
| Cabeçalho de formulário | Título, contexto e fecho |
| Campo contornado | Campo padrão com etiqueta superior |
| Campo monetário | Valor em destaque |
| Lista de categorias | Linhas simples com ícones |
| Seletor de conta/cartão | Lista compacta |
| Seletor de data | Atalhos Hoje, Ontem e Escolher data |
| Rodapé de ações | Ações fixas e consistentes |
| Navegação multi-step | Etapa atual, progresso, voltar e avançar |
| Pré-visualização de cartão | Representação visual dos dados disponíveis |
| Resumo de operação | Revisão visual antes da confirmação |
| Diálogo contextual | Confirmação adaptativa |
| Menu contextual | Ações disponíveis no contexto |
| Toast | Feedback breve |
| Loading de botão | Estado de submissão no botão |
| Erro contextual | Mensagem junto ao elemento afetado |
| Estado vazio | Ausência de conteúdo no contexto correto |

Não criar abstrações excessivas nem duplicar componentes já existentes. A implementação deve respeitar a arquitetura atual do frontend.

---

## 12. Estados visuais de referência

Os estados seguintes são estados de apresentação dos componentes. A condição funcional que os ativa deve vir do sistema existente.

| Estado | Apresentação |
|---|---|
| Normal | Campo contornado, etiqueta visível |
| Foco | Destaque de foco conforme tokens |
| Preenchido | Valor legível e sem perda da etiqueta |
| Selecionado | Seleção evidente em lista/atalho |
| Desativado | Aparência claramente indisponível |
| Erro | Contorno/indicador de erro e mensagem textual |
| Carregamento | Indicador dentro do botão |
| Sucesso | Toast discreto |
| Vazio | Mensagem contextual no local do conteúdo |
| Alterações por guardar | Confirmação antes de sair |

Não criar novos estados de negócio a partir desta tabela.

---

## 13. Matriz de decisões aprovadas

| Área | Decisão final |
|---|---|
| Campos | Contorno (outlined) |
| Etiquetas | Acima dos campos |
| Botões principais | Preenchidos (filled) |
| Cor principal | Violeta do Design System |
| Desktop/tablet | Modal centralizado |
| Mobile | Bottom sheet |
| Formulários extensos | Ecrã completo |
| Categorias | Lista simples com ícones |
| Contas/cartões em seletores | Lista compacta |
| Valor monetário | Valor em destaque |
| Data | Atalhos rápidos: Hoje, Ontem, Escolher data |
| Confirmações | Adaptativas |
| Notificações | Toast discreto |
| Carregamento | Indicador no botão |
| Erros/estados vazios | Contextuais |
| Despesa/receita | Mesma estrutura visual |
| Identidade da receita | Mesma identidade, distinguindo a natureza |
| Transferência | Seletores compactos de origem/destino |
| Componentes | Reutilizáveis |
| Conta | Formulário simples, campos em sequência |
| Cartão | Pré-visualização visual |
| Saldo inicial | Formulário próprio |
| Pagamento de fatura | Resumo antes de confirmar |
| Edição | Reutilizar formulário de criação |
| Eliminação | Confirmação com detalhes do registo |
| Reversão | Confirmação com detalhes da operação original |
| Menu contextual | Adaptativo |
| Menu mobile | Bottom sheet |
| Abertura | FAB global nas páginas principais de operações; ações de entidade no contexto próprio |
| Formulários extensos | Divididos em etapas |
| Ações | Rodapé fixo |
| Fecho com alterações | Avisar e preservar os dados |

---

## 14. Critérios de aceitação visual

A implementação só corresponde a esta especificação quando cumprir os critérios aplicáveis abaixo.

### Identidade e consistência
- [ ] Usa os tokens e componentes existentes do Orbe.
- [ ] Não cria uma identidade visual paralela.
- [ ] Não altera o Dashboard.
- [ ] Campos têm contorno e etiquetas acima.
- [ ] A ação principal é preenchida e visualmente dominante.

### Responsividade
- [ ] Desktop/tablet apresenta formulários comuns em modal centralizado.
- [ ] Mobile apresenta formulários comuns em bottom sheet.
- [ ] Formulários extensos usam ecrã completo.
- [ ] Conteúdo faz scroll sem esconder cabeçalho/rodapé.
- [ ] Rodapé fixo não cobre campos ou conteúdo.
- [ ] Teclado e safe areas são respeitados.

### Controlos
- [ ] Categorias aparecem em lista simples com ícones, sem grelha ou pesquisa por padrão.
- [ ] Contas e cartões usam listas compactas.
- [ ] Valor monetário tem destaque.
- [ ] Data apresenta Hoje, Ontem e Escolher data.

### Formulários
- [ ] Despesa e receita partilham a mesma estrutura visual.
- [ ] Receita distingue a natureza sem criar outro design system.
- [ ] Transferência distingue claramente origem e destino.
- [ ] Conta é simples e sequencial.
- [ ] Cartão apresenta pré-visualização sem dados inventados.
- [ ] Saldo inicial tem formulário próprio.
- [ ] Pagamento de fatura apresenta resumo antes da confirmação.
- [ ] Edição reutiliza a estrutura de criação.

### Navegação e feedback
- [ ] O FAB global apresenta as mesmas três opções em Movimentos e Rota Financeira; fica oculto no Dashboard. Não existem botões de criação duplicados no cabeçalho/lista.
- [ ] Formulários extensos têm etapas, progresso, voltar e avançar.
- [ ] Valores são preservados entre etapas.
- [ ] Ações ficam num rodapé fixo.
- [ ] Fecho com alterações pede confirmação e oferece continuar/sair.
- [ ] Confirmações adaptam-se a desktop/tablet e mobile.
- [ ] Toast é discreto.
- [ ] Loading aparece no botão.
- [ ] Erros e estados vazios são contextuais.

### Integridade funcional
- [ ] Não foram inventados campos, regras, permissões ou estados.
- [ ] Não foram implementadas ações indisponíveis segundo as regras funcionais.
- [ ] Nenhuma regra financeira foi alterada.
- [ ] Nenhuma integração/backend foi alterada sem pedido explícito.

---

## 14.1 Entrada global de criação e estado atual da aplicação

A navegação publicada na `main` em 2026-11-25 utiliza um FAB global (+), fixo no viewport. A regra abaixo consolida e substitui descrições anteriores de FAB contextual nas páginas principais de operações. Não criar FAB próprio dentro de formulários nem duplicar criação no cabeçalho/lista.

- Movimentos e Rota Financeira: opções fixas e na mesma ordem — **Novo gasto**, **Novo rendimento**, **Nova transferência**. O Dashboard é read-only, sem FAB nem ações diretas.
- **Gasto** é o termo de interface; `EXPENSE`/despesa mantém-se como natureza/tipo técnico e financeiro. O gasto descreve o consumo/compra; o meio de pagamento determina os efeitos (conta, fatura/cartão ou obrigação por pagar) conforme os contratos financeiros.
- Uma obrigação criada como consequência de um gasto não é uma ação paralela genérica no FAB. O gasto é o ponto de entrada; a obrigação é um efeito financeiro da operação quando aplicável.
- Movimentos/Programações: a recorrência é configurada dentro do fluxo de Novo gasto ou Novo rendimento; não existe uma opção adicional **Nova programação** no conjunto fixo do FAB.
- Contas: a ação **Nova conta** permanece no contexto da página; formulário ainda indisponível.
- Cartões: a ação **Novo cartão** permanece no contexto da página; formulário ainda indisponível.
- Obrigações: não apresentar **Nova dívida** como opção genérica de criação nem manter página autónoma de Dívidas. Consultar/liquidar obrigações a partir dos movimentos/faturas associados. Financiamento recebido ou registo de obrigação preexistente exige fluxo específico, ainda por definir.
- Não apresentar **Nova projeção** no FAB. Projeções são calculadas na Rota, não criadas como operações financeiras.
- Relatórios e Configurações: FAB oculto quando não existe ação de criação aprovada.

A presença de uma opção não confirma que o formulário ou contrato esteja implementado. Ações sem suporte devem comunicar indisponibilidade e não criar dados fictícios.

## 14.2 Ações do movimento — detalhe e natureza financeira (decisão atualizada em 2026-12-18)

- A linha inteira abre o detalhe do movimento. Não apresentar menu de três pontos nem ações independentes na linha.
- O detalhe é uma superfície única, sem abas artificiais. Apresentar no máximo duas ações prioritárias; as restantes ficam no menu textual «Mais ações».
- Mostrar apenas ações elegíveis para a natureza e o estado do movimento. Nunca apresentar ações desativadas como decoração nem sugerir que uma ação existe quando o backend não a suporta.
- Despesa pendente: permitir edição, confirmação do pagamento e eliminação apenas quando não houver lançamento financeiro, prestação ou ocorrência recorrente associada.
- Rendimento pendente: permitir edição, confirmação do recebimento e eliminação apenas quando cumprir os mesmos critérios de elegibilidade.
- Despesa realizada: permitir edição e, quando elegível, «Anular pagamento».
- Rendimento realizado: permitir edição e, quando elegível, «Anular recebimento».
- **Nunca usar «Estornar» como ação genérica nem combinar «pagamento» e «recebimento» no mesmo rótulo, confirmação ou mensagem.** A natureza tem de ser resolvida antes de mostrar a ação.
- Anular uma despesa cria um rendimento normal, de igual valor, na mesma conta, com a descrição «Anulação de despesa — [descrição original]». Anular um rendimento cria uma despesa normal, de igual valor, na mesma conta, com a descrição «Anulação de rendimento — [descrição original]». O movimento original permanece realizado; os dois efeitos neutralizam-se.
- Não criar tipo visual especial de movimento anulado, badge «Estornado», bloco de auditoria, identificador técnico ou ligação à operação original no frontend. A relação de origem, idempotência e auditoria pertencem ao backend.
- Prestação por conta: manter as ações próprias «Pagar prestação», «Reverter pagamento» e «Alterar prestações futuras» apenas nos estados e condições previstos no respetivo contrato. «Reverter pagamento» aplica-se ao pagamento da prestação, não a rendimentos.
- Transferência realizada: usar «Cancelar transferência»; o efeito é neutralizado por outra transferência com origem e destino invertidos, não por anulação de despesa/recebimento.
- Compra no cartão: detalhe consultivo e acesso «Ver fatura». Devolução, anulação de compra e liquidação permanecem no contexto de Cartões/Faturas.
- Ocorrência recorrente: editar ou cancelar «Esta ocorrência» ou «Esta e as seguintes» no contexto da ocorrência, preservando as anteriores e as já realizadas.
- Ações destrutivas (eliminação, anulação e cancelamentos) usam tratamento visual de erro/vermelho no menu e na confirmação. A confirmação explica o efeito concreto antes de submeter.
- Após sucesso, atualizar os read models necessários. Em falha, manter o detalhe aberto e apresentar a mensagem de erro correspondente à natureza da operação; não anunciar sucesso antes da resposta da API.


## Implementação funcional — Movimentos (Fase 2)

- Gasto e rendimento usam contas/categorias ativas obtidas da API, sem opções fictícias.
- Dentro do fluxo de gasto/rendimento, o utilizador pode escolher movimento único ou programação recorrente; a recorrência usa periodicidade e primeira ocorrência, com data de fim opcional, sem criar operação efetiva ao guardar a programação.
- O formulário suporta `REALIZED` e `PENDING`: realizado exige conta e data efetiva; pendente não apresenta nem envia conta e usa data prevista.
- Transferência cria uma operação com duas pernas; origem e destino devem ser contas diferentes. Cada perna tem estado e data próprios, conforme o contrato API.
- A submissão apresenta loading, impede submissões simultâneas, usa idempotência, mantém o formulário aberto em erros de API e atualiza os dados após sucesso.
- As ações contextuais de edição, confirmação, cancelamento, eliminação e estorno não são consideradas concluídas apenas pela composição aprovada do menu; dependem dos contratos/endpoints específicos e permanecem pendentes quando não suportadas.

## 15. Procedimento para a IA que vai implementar

Antes de alterar código:

1. Ler `AGENTS.md`, `README.md` e a documentação funcional relevante.
2. Consultar o estado das decisões e pendências do projeto.
3. Inspecionar os componentes e tokens já existentes no frontend.
4. Mapear cada formulário para os padrões desta especificação.
5. Identificar qualquer campo ou comportamento cuja definição funcional esteja em falta.
6. Apresentar um diagnóstico breve, os ficheiros a alterar e o âmbito da implementação.
7. Não redesenhar o Dashboard nem alterar backend/API/base de dados.
8. Implementar apenas depois de existir autorização explícita para a tarefa.

Durante e depois da implementação:

- Reutilizar componentes existentes sempre que possível.
- Não introduzir valores hardcoded quando existe token.
- Testar visualmente desktop, tablet e mobile.
- Testar scroll, teclado, safe areas, rodapé fixo, etapas e fecho com alterações.
- Comparar a implementação com os critérios de aceitação da secção 14.
- Reportar o que foi alterado, o que foi testado e o que ficou por validar.

---

## 16. Limites desta especificação

Este documento não define:
- A lista definitiva de campos de cada formulário.
- Obrigatoriedade, formato ou validação funcional de cada campo.
- Categorias, contas, cartões, faturas ou opções de negócio concretas.
- Regras de saldo, pagamentos, transferências, reversões ou projeções.
- Permissões e disponibilidade de ações por estado.
- Contratos, payloads, endpoints ou integração de API.
- Persistência, drafts, sincronização ou comportamento do backend.
- Dimensões exatas, breakpoints novos ou implementação interna de componentes.

Esses pontos devem ser obtidos na documentação funcional aprovada e no código existente. Se houver conflito ou ausência de informação, assinalar antes de implementar.

**Resultado esperado:** formulários visualmente consistentes, responsivos e fiéis às decisões aprovadas, sem invenção de requisitos funcionais ou alterações fora do âmbito.

---

## 17. Correspondência obrigatória com as regras funcionais

Esta secção confronta os padrões visuais anteriores com as regras de `docs/02-regras-financeiras.md`, `docs/01-produto-e-funcionalidades.md`, `docs/03-interface-e-formularios.md`, `docs/05-estado-e-plano.md` e `docs/04-arquitetura-modelo-e-auditoria.md`.

**Hierarquia documental:** as regras funcionais e o modelo de domínio prevalecem sobre qualquer wireframe deste ficheiro. Esta especificação apenas determina como apresentar e interagir com os fluxos já definidos. Um exemplo visual não cria um campo, método de pagamento, estado, associação ou ação nova.

### 17.1 Princípios transversais que todos os formulários têm de respeitar

- A operação representa o acontecimento de negócio; os lançamentos representam os efeitos financeiros. Uma operação pode originar vários lançamentos, mas deve continuar a ser apresentada como uma única operação na interface.
- Um lançamento tem exatamente um destino: conta, fatura ou dívida. Não apresentar um único lançamento como se afetasse simultaneamente vários destinos.
- Apenas efeitos realizados válidos dirigidos a contas alteram saldos efetivos. Operações pendentes, planos e projeções não alteram saldos.
- Uma data prevista, por si só, nunca confirma pagamento ou recebimento.
- O estado inicial decorre dos dados e da natureza do evento. Não disponibilizar um seletor de estado livre que permita combinações incoerentes.
- A confirmação é explícita e idempotente: despesa pendente apresenta «Confirmar pagamento»; rendimento pendente apresenta «Confirmar recebimento». Não combinar os termos em nenhum rótulo, diálogo ou mensagem. Impedir submissões repetidas e apresentar o resultado apenas após resposta da API.
- As ações de editar, confirmar, cancelar, eliminar e anular são distintas. Mostrar apenas as ações permitidas pelo estado, natureza e dependências; despesas e rendimentos usam textos próprios para pagamento e recebimento.
- Eliminar só é permitido para despesa/rendimento pendente sem efeitos financeiros, prestação ou ocorrência recorrente. Para despesa/rendimento realizado, a ação é específica: «Anular pagamento» ou «Anular recebimento», criando um movimento comum de natureza oposta na mesma conta e pelo mesmo valor. O original permanece realizado; a ligação técnica e auditoria ficam no backend.
- Cancelar preserva o registo, motivo e data, não altera saldo efetivo e retira a operação da projeção.
- Mensagens, resumos e confirmações devem descrever apenas efeitos comprovados pelo domínio; não prometer alterações de saldo para operações pendentes.

### 17.2 Despesa: conta ou cartão de crédito

A interface deve distinguir o instrumento utilizado e o efeito financeiro correspondente, sem tratar ambos como o mesmo fluxo:

**Despesa realizada paga por conta**
- Apresentar a seleção da conta que recebeu o efeito financeiro.
- O formulário e o resumo devem deixar claro que a operação foi realizada e que o lançamento efetivo afeta essa conta.
- Não criar uma segunda seleção genérica de “método de pagamento” se a documentação não definir essa taxonomia.

**Compra realizada com cartão de crédito**
- Apresentar a seleção do cartão de crédito, não uma conta bancária como origem da compra.
- Na confirmação da compra, reconhecer a despesa uma única vez na data da compra e reconhecer a obrigação na(s) fatura(s)/período(s) correspondente(s).
- Não apresentar uma saída imediata de conta bancária nem reduzir o saldo da conta por causa da compra.
- Compra parcelada: a confirmação reconhece o valor total da despesa uma única vez e cria as alocações/obrigações dos períodos correspondentes na mesma confirmação. Períodos `PLANNED` podem já conter obrigações efetivas; abrir o ciclo não cria novos lançamentos.
- A interface não deve sugerir que cada parcela é uma nova despesa.
- A atribuição ao ciclo de uma compra realizada exatamente no dia do fecho continua pendente de decisão de produto.

**Despesa pendente**
- Mostrar claramente que está pendente e que a data é prevista.
- Não aumentar saldo de conta nem reconhecer como realizado antes da confirmação.
- Não apresentar nem exigir conta, cartão, fatura ou outro destino durante a criação/edição enquanto a despesa permanecer pendente.
- Ao confirmar como realizada, exigir e recolher o destino/instrumento adequado ao tipo de operação antes de criar os efeitos financeiros. A operação não pode ser confirmada sem essa associação.

### 17.3 Receita recebida ou prevista

**Receita recebida**
- A confirmação explícita representa recebimento realizado.
- Apresentar a conta onde o valor entrou e o efeito de entrada nessa conta.
- A receita é reconhecida uma vez; não criar entradas duplicadas por causa de vários detalhes de apresentação.

**Receita prevista/pendente**
- Mostrar estado pendente e data prevista.
- Não aumentar o saldo efetivo da conta.
- Não apresentar nem exigir conta, cartão ou outro destino durante a criação/edição enquanto o rendimento permanecer pendente.
- Ao confirmar o recebimento, exigir e recolher o destino adequado antes de criar o efeito financeiro.
- A confirmação do recebimento deve ser uma ação explícita.

**Recebimentos parciais:** as regras aprovadas detalham pagamentos parciais de obrigações, mas não fecham suficientemente o fluxo de recebimentos parciais de receitas. Não inventar um fluxo, alocação ou conjunto de ações.

### 17.4 Transferência entre contas

- A interface representa uma única operação com duas pernas associadas: saída (`OUT`) e entrada (`IN`).
- Exibir claramente conta de origem e conta de destino, sem permitir confusão entre os seletores.
- O valor e a associação entre as pernas têm de ser coerentes.
- Cada perna tem data prevista/efetiva e estado próprios; não assumir que ambas são realizadas ou canceladas em simultâneo.
- O estado global é derivado das duas pernas. Combinações parcialmente realizadas devem ser apresentadas como parciais, não como transferência integralmente concluída.
- Se uma perna estiver realizada e a outra pendente, a interface deve preservar o efeito realizado e identificar a parte ainda não correspondida. Não oferecer cancelamento/eliminação que apague o efeito já realizado.
- A transferência não é receita nem despesa e não deve ser apresentada como tal.
- A especificação visual não cria um fluxo de reversão independente por perna; exceções de liquidação exigem ação corretiva explícita conforme o domínio.

### 17.5 Pagamento de fatura de cartão

- Uma única operação na interface pode pagar uma ou várias faturas.
- Apresentar as faturas abrangidas e a alocação por fatura, com valores legíveis e verificáveis; não reduzir a operação a uma seleção de uma única fatura.
- Apresentar a conta de origem do pagamento.
- Antes da confirmação, mostrar resumo com saída total da conta e redução atribuída a cada fatura.
- A soma das reduções tem de corresponder à saída total. Cada redução é alocada a obrigações da mesma fatura e não pode exceder o saldo restante dessas obrigações.
- Pagamentos parciais são permitidos. A interface deve permitir representar a liquidação parcial sem apresentar a fatura como totalmente liquidada.
- A confirmação é atómica: saída da conta, reduções por fatura e alocações são confirmadas em conjunto ou não são confirmadas.
- O pagamento de fatura não cria uma segunda despesa.
- Reversões de pagamento mantêm rastreabilidade própria às alocações originais; não reutilizar a alocação original como se fosse a reversão.
- Podem existir várias faturas de ciclos anteriores com obrigações em aberto. Não assumir que só existe uma fatura em dívida porque só pode existir um ciclo `OPEN` por cartão.
- O estado do ciclo (`PLANNED`, `OPEN`, `CLOSED`) não é o estado de pagamento nem o valor em dívida. Não os fundir num único badge ou seletor.
- A regra de apresentação das faturas anteriores com obrigação em aberto continua pendente.

### 17.6 Saldo inicial de cartão

O formulário próprio referido na secção 6.6 deve respeitar o contrato funcional:
- Saldo inicial zero não exige distribuição.
- Saldo inicial positivo exige distribuição integral por faturas/ciclos, e a soma distribuída tem de ser exatamente igual ao valor informado.
- Não pode existir parcela por distribuir.
- Não é compra, despesa, receita nem saída de conta.
- Existe no máximo uma operação original de saldo inicial por cartão.
- A distribuição inicial é histórica e imutável. Correções/redistribuições posteriores são operações corretivas rastreáveis; só podem atingir obrigação ainda não liquidada e não comprometida por correções anteriores.
- A pré-visualização/resumo deve permitir conferir a distribuição integral antes da confirmação, sem criar uma nova natureza de movimento.
- Não inventar a política de crédito negativo de fatura; esse tema continua pendente.

### 17.7 Dívidas e pagamentos parciais

Embora não exista página autónoma de Dívidas, qualquer fluxo de pagamento de obrigação deve respeitar:
- Cada pagamento parcial é uma operação individual ligada à dívida/obrigação.
- Cada pagamento identifica a conta de origem; pagamentos da mesma dívida podem partir de contas diferentes.
- O pagamento cria efeito na conta de origem e redução da obrigação. Não criar uma segunda despesa.
- Reverter um pagamento parcial não reverte os restantes pagamentos.
- O valor em aberto é derivado dos efeitos financeiros válidos, não de um campo editável manualmente.
- Prestações são agenda/afetação da obrigação, não uma segunda dívida.
- A associação explícita de pagamentos a uma ou várias prestações ainda não está fechada. Não assumir FIFO nem inventar um seletor/alocação por prestação.
- Um plano de pagamento é intenção/projeção, não lançamento efetivo. Não altera saldo nem obrigação liquidada.
- Um plano não confirmado até à data prevista passa a vencido; a obrigação permanece em aberto. Sem política aprovada de débito automático/reagendamento, não propor nova data automaticamente.

### 17.8 Recorrências e ocorrências

- A programação e cada ocorrência são conceitos distintos.
- A interface deve distinguir editar a programação de editar uma ocorrência materializada/individual.
- Quando a ação incide numa ocorrência recorrente, as opções funcionais aprovadas são “Apenas esta ocorrência” e “Esta e todas as seguintes”.
- “Apenas esta ocorrência” afeta apenas a selecionada.
- “Esta e todas as seguintes” afeta a selecionada e futuras e atualiza a programação a partir dela.
- Ocorrências passadas/realizadas permanecem preservadas; não as reescrever.
- Cancelar uma ocorrência não cancela a programação inteira.
- No modal partilhado de detalhe da ocorrência, apresentar as ações no menu de opções seguindo o padrão de `MovementRow`: editar esta ocorrência, editar esta e as seguintes, cancelar esta ocorrência e cancelar esta e as seguintes.
- A edição individual permite alterar valor, descrição, categoria e data prevista; não permite alterar a periodicidade. A edição desta e das seguintes permite definir uma nova data de referência e aplica valor, descrição e categoria às ocorrências futuras pendentes, recalculando as datas seguintes segundo a mesma periodicidade. Ocorrências anteriores e já realizadas/canceladas são preservadas.
- O cancelamento individual afeta apenas a ocorrência selecionada. O cancelamento desta e das seguintes encerra a programação a partir da ocorrência selecionada, cancelando as ocorrências futuras pendentes e preservando anteriores e realizadas. Usar `ConfirmDialog` para confirmar ações destrutivas.
- Não duplicar ocorrências nem apresentar simultaneamente uma ocorrência e a operação que já a materializou como dois eventos.
- A classificação para estimativas da Rota segue a precedência operação → ocorrência → programação → categoria → não classificada. A interface de formulários não deve alterar esta precedência nem tratar `UNCLASSIFIED` como zero ou variável.
- A especificação visual das opções não autoriza alterar a regra de geração ou persistência das recorrências.

### 17.9 Categorias, classificações e Rota Financeira

- A categoria classifica a natureza da operação e fornece a classificação predefinida para estimativas, mas classificação fixa/variável/excluída não altera a natureza económica, os saldos ou os relatórios.
- `EXCLUDED` significa excluída apenas da estimativa variável; não significa excluída dos movimentos, saldos ou relatórios.
- `UNCLASSIFIED` significa desconhecida; não a representar como zero nem como variável por omissão.
- Transferências, liquidações de fatura/dívida e efeitos técnicos não entram na estimativa variável por natureza.
- Apenas a Rota Financeira apresenta projeções. Formulários e resumos de Movimentos, Dashboard e Relatórios não devem introduzir projeções como se fossem valores realizados.
- O Dashboard mostra saldo atual; não incorporar nele saldo futuro ou pendentes.
- Relatórios consideram operações realizadas, sem projeções.

### 17.10 Conferência de saldos

A conferência é uma comparação, não um movimento:
- Apresentar saldo calculado, saldo real informado, diferença e data da conferência, conforme a funcionalidade aprovada.
- Não apresentar a conferência como despesa, receita, transferência ou ajuste de saldo.
- Não criar lançamento nem alterar o saldo calculado.
- O histórico de conferências pertence à subpágina de Contas, não a um formulário de movimento.

### 17.11 Ações permitidas por estado e dependências

A apresentação dos botões e menus deve obedecer a `docs/01-produto-e-funcionalidades.md` e `docs/03-interface-e-formularios.md`:
- Não mostrar ações indisponíveis. Não mostrar opções desativadas apenas para explicar que não podem ser usadas.
- **Pendente:** pode permitir edição conforme natureza/dependências e confirmação explícita; não assumir que todos os campos continuam editáveis.
- **Realizado:** alterações com efeitos financeiros confirmados exigem correção rastreável. Não disponibilizar eliminação destrutiva; apresentar Reverter apenas quando permitido.
- **Cancelado:** preservar histórico e excluir da projeção; não assumir que pode ser reativado.
- **Parcial:** na lista de Movimentos, mostrar apenas o indicador “Parcial”, sem valores detalhados. O detalhe pode consultar os efeitos relacionados segundo o fluxo funcional aprovado.
- Eliminação, cancelamento e reversão devem ter confirmações contextuais distintas. A confirmação não deve ser usada para contornar dependências impeditivas.
- Menus e ações contextuais só incluem operações permitidas no contexto atual.

### 17.12 Decisões funcionais ainda pendentes — não resolver no desenho

A documentação consultada não permite fechar os pontos seguintes. Permanecem explicitamente pendentes:
1. Taxonomia completa de destinos/instrumentos para operações realizadas e respetiva apresentação. Não inventar um catálogo fechado de opções não suportadas pelos contratos.
2. Recebimentos parciais de receitas: criação, destino, alocação e reversão.
3. Associação de pagamentos de dívida a prestações específicas; não presumir FIFO.
4. Regra para compras efetuadas no próprio dia do fecho do cartão.
5. Apresentação de faturas de ciclos anteriores que continuam com obrigação em aberto.
6. Política de planos de fatura vencidos: débito automático ou reagendamento.
7. Crédito negativo de fatura, passagem a ciclos seguintes e eventual devolução à conta.
8. Fórmula, janela histórica, distribuição diária e apresentação de estimativas variáveis na Rota.
9. Precisão monetária, escala e arredondamento; a interface não deve fixar casas decimais ou regras de arredondamento por conta própria.
10. Moeda principal e possibilidade de alteração depois de existirem movimentos.
11. Máquinas de estado completas de faturas, planos, dívidas, prestações, ocorrências e exceções de transferências.

Até estas decisões serem aprovadas:
- Não transformar os pontos pendentes em campos obrigatórios, opções, botões, validações ou comportamentos.
- Não usar wireframes como fonte para resolver lacunas.
- Se um fluxo depender de uma decisão pendente, apresentar o diagnóstico e pedir decisão antes de implementar a parte afetada.

### 17.13 Matriz de rastreabilidade documental

| Fluxo/interface | Regras que condicionam o desenho |
|---|---|
| Despesa por conta/cartão | 02 — Receitas, despesas e cartões; 03 — Compra parcelada |
| Receita recebida/pendente | 02 — Realizado, pendente e projetado; 03 — OP-001/002/005 |
| Transferência | 02 — Transferências e contas; 03 — OP-011; 07 — duas pernas e estado global derivado |
| Pagamento de fatura | 02 — Pagamento e alocação; 03 — Regras operacionais de cartões e faturas |
| Saldo inicial de cartão | 02 — Saldo inicial de cartões; 03 — Regras operacionais de saldo inicial |
| Dívidas e pagamentos | 02 — Dívidas e pagamentos; 03 — OP-006/007; 07 — dívida e prestações |
| Recorrências | 02 — Recorrências; 03 — OP-012 a OP-014 |
| Editar/cancelar/eliminar/reverter | 02 — Correções e conferência; 03 — OP-003/004/008/009/010/015 |
| Conferência de saldos | 02 — Correções e conferência; 04 — Contas; 07 — Conferências |
| Dashboard/Movimentos/Rota/Relatórios | 02 — Classificação para estimativas; 04 — Páginas aprovadas; 07 — objetivos das páginas |

### Refinamento visual transversal — 27/11/2026

- A revisão visual deve ser aplicada transversalmente, não por correções isoladas de páginas.
- A camada `web/src/styles/visual-polish.css` é carregada depois dos estilos de feature e centraliza a linguagem visual: tipografia sans-serif de sistema, paleta verde-azulada, superfícies e bordas subtis, raios consistentes e sombras reduzidas.
- O FAB, navegação inferior, cabeçalhos, filtros, cartões, formulários e estados partilham os mesmos tokens e tratamentos.
- O cartão de saldo da Dashboard usa uma superfície verde-azulada; não altera nem simula saldo financeiro.
- O refinamento não pode alterar regras financeiras, contratos API, conteúdo ou fluxos de navegação.
- QA visual final continua obrigatório em 320, 375, 768, 1024 e 1025+ px, em light/dark mode. CI de lint/build não substitui aprovação visual manual.


### Consistência transversal de cabeçalhos, filtros e temas — 27/11/2026

Regras obrigatórias para todas as páginas:

- O cabeçalho principal apresenta apenas o título da página; não mostrar descrição, slogan ou contagem em texto imediatamente abaixo do título.
- O seletor de mês usa o padrão partilhado minimalista: mês abreviado e ano completo (ex.: `Nov 2026`), seta anterior à esquerda e seta seguinte à direita. Sem cartão, fundo ou borda; setas discretas com área de toque, foco visível e estados disabled consistentes.
- Em mobile/tablet, o controlo de tema permanece no cabeçalho global, separado semanticamente do seletor de período. Em desktop, manter o controlo global existente sem duplicação por página.
- Quando uma página tem KPIs/cards de resumo, a sequência padrão é: **cabeçalho → KPIs/cards → pesquisa → filtros → resultados**. Não colocar filtros antes dos resumos nem antes da pesquisa. Exceções só quando a função principal (por exemplo, uma vista de calendário/rota) exigir controlos antes do conteúdo filtrado; manter a exceção consistente entre desktop e mobile.
- Dark mode é suportado pelo sistema de tokens e por todas as superfícies de feature, não apenas pelo fundo: cards/KPIs, pesquisa, filtros, tabs, listas, estados vazios, popovers, botões, FAB, navegação, texto, bordas, foco e estados disabled.
- Não introduzir cores de fundo/texto fixas para componentes comuns quando existe token de tema. Verificar light e dark em desktop, tablet e mobile; contraste e legibilidade fazem parte do QA visual.


### Cabeçalho mobile e navegação temporal

- Composição padrão A: primeira linha com título à esquerda e controlo de tema à direita; segunda linha com mês abreviado + ano alinhado à esquerda e setas de navegação à direita.
- O seletor mensal é discreto, sem superfície ou borda própria; setas mantêm área de toque acessível.
- O padrão é implementado no componente partilhado PageHeader e MonthSelector, não em CSS/markup isolado de cada página.
- Exceção da Rota Financeira: desktop mantém um único seletor de intervalo de 3 meses; mobile mantém um único seletor mensal. Não renderizar dois seletores temporais visíveis simultaneamente.


### Card de saldo do Dashboard — consistência de tema

- O card de saldo mantém exatamente o mesmo fundo verde em light e dark mode.
- Não aplicar overrides de cor ou gradiente específicos do tema ao `mobile-balance-card`; a tipografia interna já usa cores explícitas de alto contraste.


- Robustness: o fundo verde do card de saldo é definido explicitamente no próprio card e reforçado por uma regra dark-mode específica com prioridade; outros cards continuam a usar os tokens de tema.


### Navegação mobile — estado do item Mais e painel

- Ao abrir o painel Mais, o item Mais é o único item da navegação inferior marcado como ativo; a página subjacente deixa de manter o destaque simultâneo.
- O painel Mais usa superfície de tema, pega visual superior, borda de acento e sombra; o fundo recebe overlay com blur para tornar explícita a separação.
- O contraste do painel e do overlay é ajustado também para dark mode.
- O destaque do bottom navigation usa tokens de tema, sem cores light-mode fixas em inline styles.


### Cards de resumo financeiro — destaque verde partilhado

- O padrão visual do card de saldo do Dashboard é reutilizado nos resumos principais de Rota Financeira, Contas e Cartões.
- Na página de faturas, o destaque aplica-se ao resumo da fatura selecionada (total, pago e em aberto).
- O destaque é limitado aos cards de resumo; listas, tabelas, filtros e cards secundários mantêm as superfícies do tema.
- Gradiente verde e contraste do conteúdo permanecem iguais em light e dark mode, por uma classe partilhada `orbe-financial-highlight-card` definida na camada de polimento visual.
- O ícone da página Configurações passa a usar um símbolo de engrenagem distinto do controlo de tema.

### Painel de movimentos do dia — dark mode

- O bottom sheet da Rota Financeira deve usar superfície, texto, texto secundário, bordas e estados de filtro explícitos do tema escuro.
- O modal mobile pode não estar dentro de `.main-content`; regras de tema devem selecionar `.route-day-modal` diretamente, sem depender desse ancestral.
- O estado ativo dos filtros deve ter contraste próprio, e o estado vazio deve usar o token muted sobre a superfície escura.

### Sidebar e menus da conta — dark mode

- O painel mobile “Mais” usa a superfície escura opaca (`--orbe-surface`), texto principal/secundário e bordas semânticas; não usar mistura translúcida com teal como fundo base.
- Itens, ícones, identidade da conta, ação de tema e logout devem ter cores explícitas para o tema; hover/focus usam uma superfície de destaque derivada de tokens.
- Popover da conta desktop deve aplicar os mesmos tokens independentemente do portal estar montado em `document.body`.

### Movimentos — sem KPIs

- Movimentos é uma página operacional. Não apresenta KPIs, cartões de receitas/despesas, resultado do período nem resumo financeiro no topo.
- A ordem é: cabeçalho e seletor de mês, pesquisa, filtros de estado e lista de movimentos.
- O número de resultados pode aparecer como metadado discreto da lista; não deve ser promovido a indicador financeiro.
- Indicadores e análise agregada pertencem ao Dashboard e aos Relatórios. A Rota Financeira mantém a sua função de projeção.

### Auditoria sistémica de dark mode — 27/11/2026

- Referência visual: painel mobile Mais aprovado — superfície escura opaca, texto principal claro, informação secundária muted, borda/acento teal discreto, hover/seleção tonal e logout semanticamente danger. Não usar superfícies brancas ou teal saturado como fundo de todos os elementos.
- Corrigida a causa do contraste inconsistente no formulário de Movimentos: o modal é renderizado via portal e os tokens de formulário eram valores estáticos inline, enquanto a regra global dark mode forçava os inputs para a superfície escura. O resultado era modal claro com campo escuro.
- MovementForm agora vincula os tokens do formulário aos tokens semânticos ativos (orbe-bg, orbe-surface, orbe-text, orbe-muted, orbe-primary, orbe-border, etc.). A regra global de inputs exclui .orbe-input; o componente recebe superfície, texto, placeholder, foco, estado selecionado e botões coerentes com o tema.
- Backdrop, modal, confirmação de alterações, footer sticky, option lists, seletores, botões e scrollbar do formulário seguem a mesma paleta. Estados selecionados usam tint teal subtil, sem lavender/light surface em dark.
- Revisão transversal dos estilos/overrides para Dashboard, Movimentos, Rota Financeira, Contas, Cartões/Faturas, Relatórios, Configurações, bottom navigation/Mais, sidebar e menus de perfil. Superfícies de rota, filtros de Movimentos, seletor mensal, menu de conta e feedback de autenticação passaram a usar tokens semânticos onde apropriado.
- Dark mode mantém o card de saldo do Dashboard com o gradiente aprovado; não converter esse card em superfície neutra. O painel Mais permanece a referência para menus e overlays.
- QA manual obrigatório antes do merge: abrir formulários/modais, confirmação de saída, sheet da Rota, menus Mais/perfil, filtros e dropdowns em dark/light; validar em mobile, tablet e desktop, incluindo hover/focus/selected, contraste, scroll e ausência de superfícies claras inesperadas.
- Esta alteração é um ajuste de tokens e estilos partilhados, sem mudança de lógica financeira, API ou navegação.

## Progressive disclosure e defaults negativos

Padrão obrigatório para formulários existentes e futuros:

- Mostrar primeiro os campos essenciais para concluir a operação. Campos opcionais e configurações menos frequentes ficam numa secção de disclosure recolhida por defeito.
- Reutilizar `OrbeDisclosure` e `OrbeFormToggle` de `web/src/design-system/components.tsx`; não criar disclosures ou switches visuais isolados por feature.
- Para seleções únicas com listas longas, preferir o `<select>` nativo, estilizado com tokens do design system, em vez de renderizar todas as opções como uma lista vertical de botões. Manter label associado, placeholder/empty state, disabled e validação.
- Princípio de decisão conservadora (global): quando uma escolha pode produzir efeitos financeiros, alterar dados, criar obrigações ou iniciar ações futuras, o default deve ser o estado mais seguro, reversível e de menor compromisso. Não assumir consentimento ou execução; exigir intenção explícita para avançar. Se não houver informação suficiente, não inferir nem executar: pedir escolha ou manter sem ação. Defaults convenientes (ex.: mês atual) só são aceitáveis quando não produzem efeitos materiais.
- Gastos e ganhos pendentes seguem o estado inicial PENDENTE e exigem confirmação explícita para serem registados como realizados.
- Exceção: o formulário de transferência só regista movimentações efetivas. A submissão confirma que a transferência aconteceu e cria as duas pernas como REALIZED, com data efetiva automática comum. Não há transferência programada nem pernas pendentes no formulário.
- Opções que criam operações futuras (ex.: recorrência) começam desativadas; datas de fim e descrição opcional começam vazias. Evitar defaults positivos que possam executar, publicar, enviar, pagar, eliminar, confirmar ou comprometer sem intenção expressa.
- Não inventar valores para campos obrigatórios. Conta/categoria não devem ser selecionadas automaticamente sem uma regra de negócio explícita. Defaults como a data de hoje só podem ser usados quando definidos pelo fluxo.
- Não ocultar erros de validação: se um erro ocorrer dentro de uma secção recolhida, abrir essa secção e manter a mensagem junto do campo, além do resumo de erros.
- Campos condicionais devem existir apenas quando aplicáveis. Movimento único não mostra periodicidade/fim; recorrência mostra frequência e data de fim opcional; transferência apresenta apenas valor, origem, destino e observações opcionais.
- Manter teclado, foco visível, labels, alvos de toque, semântica nativa de `details/summary` e `checkbox`, layout responsivo e tema claro/escuro.
- Aplicado ao formulário de Movimentos (gasto, rendimento e transferência). Contas e Cartões/Faturas ainda não têm formulários de criação/edição nesta fase; quando forem implementados, devem reutilizar estes componentes, sem criar fluxos fictícios agora.
- Não alterar payloads/API nem regras financeiras como parte da redução visual. A tarefa reorganiza a apresentação e usa defaults já previstos pelo fluxo.

# Formulário de gasto — decisão consolidada (2026-11-27)

Esta secção substitui, para o formulário de criação de gasto, qualquer descrição anterior que trate «A prazo» como método de pagamento ou misture o método com a modalidade. A decisão visual aprovada é a referência para a implementação.

### Campos comuns
- Descrição, valor total, categoria e **data do lançamento** (data em que o gasto aconteceu).
- Método de pagamento: **Conta** ou **Cartão**. «A prazo» não é método; é uma modalidade disponível quando o método é Conta.
- Observações opcionais.
- O formulário é progressivo: apresenta apenas os campos relevantes ao método/modalidade escolhidos.

### Método Conta — modalidade de pagamento
Apresentar três opções visuais compactas, com ícone, título e descrição curta:
- **Imediato** — Pago agora.
- **Data futura** — Pago depois.
- **Prestações** — Pago em partes.

A seleção da modalidade revela os campos seguintes:

**Imediato**
- Conta de pagamento, escolhida entre as contas financeiras ativas do utilizador (inclui dinheiro quando configurado como conta).
- Data do pagamento.
- Ao guardar, registar o gasto e o pagamento realizado na conta/data indicadas, sem duplicar o efeito da despesa.

**Data futura**
- Conta prevista para pagamento, selecionada entre as contas ativas.
- Data de vencimento.
- Ao guardar, o gasto fica pendente. A conta selecionada é uma previsão de liquidação, não uma movimentação efetiva: não cria lançamento realizado nem altera saldo atual. A data e o valor alimentam a Rota Financeira.

**Prestações**
- Conta prevista para pagamento, selecionada entre as contas ativas.
- Número de prestações.
- Vencimento da primeira prestação; as seguintes são calculadas pelo calendário definido para o plano.
- Checkbox «Já paguei a primeira prestação» (desmarcado por defeito).
- Se marcado, revelar **Conta usada no pagamento** (conta ativa) e **Data em que pagou**. Estas são os dados reais da liquidação da primeira prestação e podem diferir da conta/data previstas para as restantes.
- A primeira prestação é liquidada através de um efeito de pagamento real; as restantes ficam pendentes. O pagamento não reconhece novamente a despesa.

### Método Cartão
- Cartão de crédito selecionado entre os cartões ativos do utilizador.
- Escolha **Compra única** ou **Compra em prestações**; se parcelada, selecionar número de prestações.
- Não pedir conta bancária, data de vencimento da fatura, vencimento da primeira prestação nem «Já pagou a primeira prestação?».
- O Orbe calcula a fatura/período e os vencimentos com base no cartão, na data do lançamento e no número de prestações, segundo o ciclo configurado. Mostrar pré-visualização informativa quando o cálculo estiver disponível; nunca pedir ao utilizador para preencher manualmente a distribuição pelas faturas.
- Compra no cartão é reconhecida uma única vez. As alocações são associadas às faturas correspondentes; pagar a fatura é um fluxo separado no módulo Cartões/Faturas e não cria uma segunda despesa.

### Defaults e estados
- Não selecionar cartão ou conta por inferência; carregar opções reais e exigir escolha quando necessário.
- Modalidade inicial visual: Imediato. A submissão nessa modalidade representa intenção de registar como pago e exige conta e data efetiva. Se o utilizador escolher Data futura, a operação é pendente.
- «Já paguei a primeira prestação» começa desmarcado. Marcar exige conta e data efetivas.
- Erros de validação/API mantêm o formulário aberto e os valores preenchidos.

### Distinção de datas e dados
- `transaction/launch date`: data do acontecimento/gasto.
- `due date`: data prevista de vencimento da obrigação/prestação.
- `effective/payment date`: data em que o pagamento realmente ocorreu.
- Conta prevista não é conta efetivamente movimentada. A previsão pode ser guardada para a projeção; apenas pagamento realizado altera saldo.

### Responsividade e acessibilidade
- As três modalidades usam cartões de seleção compactos; em ecrãs estreitos devem adaptar-se sem truncar rótulos nem criar overflow.
- Estados selecionado/foco devem usar tokens do tema claro/escuro, foco visível e controles acessíveis por teclado.
- Validar desktop, tablet e mobile a partir de 320 px, incluindo estados condicionais, erro e submissão.

---


## Implementação da interface de gastos e ganhos — 27/11/2026

A interface dos formulários foi implementada na branch `feature/movements-write-flows`, mantendo o shell, componentes de formulário, tokens de tema e dados do read model existentes.

### Gasto
- Método Conta/Cartão; removida a opção incorreta «A prazo» como método.
- Conta inclui cartões de modalidade Imediato, Data futura e Prestações.
- Imediato é o default e apresenta conta efetiva + data de pagamento; não seleciona conta automaticamente.
- Data futura apresenta conta prevista + data prevista.
- Prestações apresenta quantidade, vencimento da primeira e opção de primeira prestação já paga; não pede uma conta prevista para o plano. Quando a primeira prestação é marcada como paga, pede conta efetiva e data efetiva. Os pagamentos seguintes escolhem a conta individualmente. A data do gasto é registada separadamente do primeiro vencimento.
- Cartão apresenta cartões ativos reais, compra única/parcelada, quantidade de prestações e data da compra. Não pede conta bancária, fatura ou vencimento.
- Cartões reais são fornecidos pelo read model; não são usados dados mockados.
- A seleção de Conta/Cartão e modalidade é acessível por teclado e tem estados selecionado/foco com tokens do tema.

### Ganho
- Mantém o fluxo próprio de recebido/pendente, conta efetiva apenas quando recebido e data efetiva/prevista.
- Não apresenta seletor Conta/Cartão nem modalidade de pagamento.

### Limite funcional explícito
- Conta/Imediato continua a usar o endpoint já existente de gasto realizado.
- Prestações por Conta são persistidas pelo contrato de planos: o backend calcula valores/datas e gera uma operação por prestação. Pagamentos, reversões e alterações futuras são geridos no detalhe do movimento. Compras de Cartão continuam no fluxo de Cartões/Faturas.
- Notas estão desenhadas no campo «Mais opções», mas a API atual não as persiste; guardar com notas preenchidas fica bloqueado para evitar perda silenciosa.
- Não apresentar estas seleções como operações financeiras concluídas.

### QA pendente
- Executar ESLint, TypeScript/build e QA visual/funcional local.
- Validar larguras 320, 360, 768, 1024 e desktop, temas claro/escuro, teclado/foco, validação e estados sem contas/cartões.
- Confirmar que as modalidades não suportadas permanecem bloqueadas e não criam operações parciais.


## Lista de Movimentos — cartões compactos aprovados (2026-11-29)
- Cada movimento é apresentado num cartão independente, mantendo a linguagem visual já usada na aplicação.
- Estrutura fixa: primeira linha com data e menu de três pontos; segunda linha com descrição e valor; terceira linha com estado e ação contextual discreta.
- A categoria não aparece no cartão principal. Continua disponível nos filtros e na pesquisa.
- O estado é sempre visível: «Realizado», «Pendente», «Parcial» ou «Cancelado», conforme o tipo e o contrato. Quando a ação é descrita, despesa usa «Pagamento» e rendimento usa «Recebimento»; transferências usam apenas «Transferência».
- O check verde, sem rótulo nem botão destacado, aparece apenas em receita/despesa pendente e abre o fluxo existente de seleção de conta efetiva e data.
- Transferência é um tipo próprio entre contas do utilizador. O cartão mostra origem → destino quando as duas pernas e contas estão presentes no read model; não mostra «Transferência» como modalidade de pagamento.
- Mostrar apenas metadados que existam no read model. `PURCHASE` identifica uma compra de cartão e pode ser apresentada como «Cartão»; não inferir modalidade a partir de categoria/descrição. A operação não expõe plano/número de prestações, portanto não mostrar «Parcelado» sem esse dado no contrato.
- O menu de três pontos aparece em todos os cartões. Só oferece confirmação quando a operação é elegível; não expõe edição/cancelamento sem contratos próprios.


### Confirmação de movimento — limite da data efetiva (2026-11-29)
- O campo de data efetiva permite hoje ou datas anteriores (`max` calculado localmente); datas futuras não são elegíveis para marcar um movimento como pago/recebido.
- A mesma restrição aplica-se aos campos de pagamento imediato/recebimento realizado e pagamento inicial de prestação no formulário de criação; datas previstas/vencimentos podem ser futuras.
- A validação do browser é apenas UX; API e serviço de domínio validam a mesma regra. Atualmente o backend usa UTC como fallback porque a preferência de timezone por utilizador ainda não está no perfil; não considerar esta regra plenamente localizada até esse contrato ser implementado.
- O formulário mantém a conta efetiva selecionada e data como dados da confirmação; sucesso atualiza o read model financeiro.


## Rota Financeira — detalhe diário reutiliza Movimentos (2026-11-29)
- O detalhe de um dia deve renderizar o componente compartilhado `MovementRow` da página Movimentos; não manter uma segunda marcação/estilo para operações.
- Cada operação mantém a mesma estrutura, menu contextual e ações elegíveis da lista Movimentos. A confirmação de receita/despesa pendente usa o mesmo callback da aplicação, cliente API e fluxo transacional; após sucesso, o read model financeiro é atualizado e a Rota recalcula.
- A Rota fornece contas ativas para o formulário de confirmação e pode fornecer um rótulo contextual de estado (por exemplo, «Vencido») sem duplicar a lógica do componente.
- Faturas de cartão continuam em linha específica de projeção: são obrigações consolidadas e não usam o fluxo genérico de confirmação de operação.
- Os filtros diários e o agrupamento por data permanecem próprios da Rota; a apresentação e as ações das operações são compartilhadas.
- QA: verificar operação pendente e realizada, menu contextual, confirmação com conta/data, saldo atualizado, operação única no detalhe após refresh, fatura sem ação genérica, desktop/mobile e light/dark.


## Movimentos e Rota — conteúdo compacto sem quebra (2026-11-29)
- O cartão de movimento mantém o valor monetário sempre numa linha própria e totalmente visível. Em ecrãs estreitos, descrição e metadados podem ocupar linhas adicionais; nunca devem ser cortados ou sobrepostos.
- Em espaços estreitos, reduzir discretamente tipografia, ícone e espaçamento; permitir quebra de linha para descrição e metadados longos. Não usar overflow hidden, reticências ou largura fixa que esconda informação essencial.
- O check de confirmação mantém tamanho fixo e não empurra o texto para uma segunda linha.
- O comportamento deve ser consistente em Movimentos e no detalhe da Rota Financeira, pois ambos reutilizam `MovementRow` e o mesmo CSS.
- QA responsivo: testar modal da Rota e lista de Movimentos a 320, 360, 390 e 420 px; confirmar sem quebra horizontal, valor/status legíveis, menu e confirmação acessíveis, desktop e temas claro/escuro.
- Nota histórica de 2026-11-29, superada pela especificação «Modal de detalhe do movimento — 2026-11-30»: o modal partilhado de detalhe do movimento já está especificado; a origem recorrente deve ser consultada ao abrir o próprio movimento, nunca no modal de detalhe do dia da Rota.


## Ação de confirmação sob o valor — Movimentos e Rota (2026-11-29)
- A confirmação pendente usa texto específico por natureza: «Confirmar pagamento» para despesa e «Confirmar recebimento» para rendimento. Não combinar os termos nem apresentar um controlo genérico de pagamento/recebimento.
- A ação não aparece na linha de status/conta; status e metadados permanecem à esquerda, sem deslocamento.
- Implementado dentro do componente compartilhado `MovementRow`, portanto a posição é idêntica na página Movimentos e no detalhe diário da Rota Financeira.
- O botão mantém área de interação, nome acessível, tooltip, estado expandido e comportamento existente; não altera regra de elegibilidade nem fluxo de confirmação.


## Preferências de aparência — identidades visuais

- Em **Configurações → Preferências**, o utilizador escolhe uma das quatro identidades visuais: **Obsidian** (executivo, grafite e azul), **Paper** (editorial, marfim e verde), **Pulse** (digital, violeta e lima) ou **Blush** (pastel, rosa e lavanda).
- Cada identidade tem uma variante **Light** e outra **Dark**, totalizando oito combinações. A escolha da identidade é independente do modo **Claro / Escuro / Sistema**.
- A preferência é local ao navegador/dispositivo, persistida em `orbe.color-palette`, separadamente do modo em `orbe.theme`; não é sincronizada com a conta.
- A migração das identidades antigas é explícita: Azul-marinho e dourado → Obsidian; Menta e coral → Blush; Creme e oliva → Paper. A migração mantém a preferência local sem deixar IDs antigos ativos.
- Os tokens semânticos são a fonte de verdade visual: fundo, superfícies, bordas, texto, texto secundário, primária, foreground, seleção, foco, inputs, hover e estados semânticos. Componentes não devem definir cores de identidade por hexadecimal.
- A cor de identidade não substitui as cores semânticas de receitas, despesas, sucesso, erro, alertas ou estados financeiros.
- O cartão de destaque financeiro do Dashboard mantém o gradiente aprovado, independente da identidade e igual nos modos claro/escuro.
- QA automatizado: oito combinações, contraste WCAG 2.2 AA (texto normal ≥ 4,5:1), estados financeiros, seleção e botões primários.
- QA manual obrigatório: as quatro identidades nos dois modos, em todas as páginas autenticadas, formulários, modais, menus, tabelas, gráficos e navegação; testar 320 px, 375 px, 445 px, tablet e desktop. Verificar foco, hover, disabled, erro, loading, placeholders, scroll e ausência de conteúdo cortado.

## Refinamento visual e compatibilidade

- Superfícies de página e cartões permanecem neutras e discretamente tintadas; a identidade aparece em primária, seleção, foco e detalhes de marca.
- Light e Dark possuem tokens completos e independentes. Nenhum componente global deve depender de valores fixos de uma identidade antiga.
- A tabela da Rota Financeira mantém zebra coerente em todas as células; estados «hoje» e «com movimentos» continuam sendo variações suaves da superfície.
- Cores semânticas financeiras mantêm significado independente da identidade.
- Overrides legados de Dark Mode devem consumir tokens semânticos. `!important` não pode ser ampliado como solução de arquitetura; ocorrências herdadas só permanecem justificadas enquanto estilos inline/legados impedirem a cascata normal, com plano explícito de remoção.

## Ajuda contextual — Rota Financeira (2026-11-30)
- O componente partilhado `PageHeader` apresenta o ícone «i» junto ao título em todas as páginas que usam o cabeçalho comum, incluindo mobile/tablet.
- Na Rota Financeira, o «i» abre o modal contextual aprovado: cabeçalho «Rota Financeira», apenas controlo «×» para fechar, secção «Como funciona a Rota», explicação da projeção, quatro estados de cobertura (Risco, Atenção, Protegido e Confortável) e nota de que as cores se aplicam ao número na coluna «Saldo», sem alterar o fundo da célula ou a zebra.
- O modal é responsivo e fecha pelo botão «Fechar», pelo «×» interno, por clique no backdrop ou pela tecla Esc. Mantém foco acessível e bloqueia o scroll do fundo enquanto está aberto.
- O modal apresenta a especificação visual/semântica das cores. A aplicação efetiva dessas cores ao número do saldo continua pendente e não deve ser considerada implementada por esta entrega.
- A ajuda de outras páginas permanece sem modal até serem definidos e aprovados os respetivos textos contextuais.


## Correção responsiva e visibilidade da ajuda (2026-11-30)
- Em `PageHeader`, o ícone «i» só é renderizado quando a página fornece uma ação/conteúdo de ajuda contextual (`onHelpClick`). Sem ajuda definida, o ícone e o seu espaço são omitidos.
- A Rota Financeira mantém o «i» porque abre o modal contextual aprovado. Os demais cabeçalhos não mostram ícone até existir conteúdo específico aprovado.
- Foi adicionada uma camada de contenção para viewports mobile estreitos (320–445 CSS px): largura do shell e conteúdo limitada ao viewport, redução de min-width intrínseco em itens flex/grid e filtros de movimentos com scroll horizontal dentro da própria área.
- Itens de movimento devem adaptar descrição/valor sem expandir a página. Não usar `overflow-x: hidden` no body como correção genérica; corrigir o elemento que causa overflow e manter scroll local quando necessário.
- QA responsivo obrigatório: 320, 334, 375 e 445 px; tablet e desktop; verificar Movimentos, Rota, Contas, Cartões, Relatórios, Configurações e Dashboard.


## Filtros de Movimentos em viewport estreito — ajuste (2026-11-30)
- Em larguras até 445 CSS px, os chips de filtro devem quebrar em linhas e permanecer todos visíveis; não usar faixa horizontal com scrollbar ocultada que deixe filtros parcialmente cortados sem indicação.
- O botão de filtros permanece na primeira linha; os chips ocupam o espaço restante e fazem wrap. Manter dimensões tocáveis e texto sem quebra dentro de cada chip.
- Scroll horizontal local só deve ser usado se for explicitamente desenhado/indicado e todos os filtros continuarem acessíveis; o comportamento aprovado para o mobile estreito é wrap.


## Decisão atualizada — filtros mobile de Movimentos (2026-11-30)
- Esta regra substitui a nota anterior que especificava wrap dos chips.
- Em viewport até 445 CSS px, os filtros rápidos ficam numa única linha, sem quebra.
- A faixa dos chips usa scroll horizontal por toque, com scrollbar visível/perceptível; os chips não encolhem nem quebram o texto.
- A página/card não deve expandir horizontalmente; o scroll fica confinado à faixa de filtros.


## Nota de implementação — faixa de filtros mobile (2026-11-30)
- Ajuste final: em 320–445 px, os filtros rápidos de Movimentos permanecem numa única faixa com scroll horizontal por toque e indicador de scroll visível. Não ocultar a scrollbar nesta faixa.
- Em 320–360 px, chips usam fonte 10 px e altura mínima 34 px; em 361–445 px, fonte 11 px e altura mínima 36 px. Reduzir padding antes de reduzir mais a área de toque.
- Esta nota substitui a orientação anterior de wrap para a faixa de filtros; os cards continuam adaptáveis e sem overflow da página.


## Ajuste do modal de ajuda da Rota — 2026-11-30
- Remover o botão «Fechar» do cabeçalho; manter apenas o «×» junto ao título «Como funciona a Rota».
- A legenda deve identificar explicitamente que as cores representam a cobertura financeira do número na coluna «Saldo».
- Texto de esclarecimento: as cores aplicam-se somente ao número da coluna «Saldo»; não alteram o fundo da célula nem a zebra da tabela.


## Modal de detalhe do movimento — 2026-11-30

- O modal partilhado é aberto ao clicar no próprio movimento, a partir da respetiva linha/cartão em Movimentos ou na listagem da Rota Financeira; o callback e o componente são partilhados. Abrir o detalhe do dia (`RouteDayModal`) não deve, por si só, apresentar nem abrir o detalhe da recorrência.
- Para ocorrências recorrentes, a relação com a programação deve ser apresentada exclusivamente no modal de detalhe do próprio movimento. Não mostrar a origem recorrente no modal de detalhe do dia da Rota (`RouteDayModal`) nem na linha da listagem.
- O cabeçalho apresenta a descrição do movimento e o controlo «×». O modal usa o contentor responsivo de formulários já existente, que bloqueia o scroll do fundo, permite fechar pelo «×», clique no backdrop ou Esc e aplica a confirmação de saída quando há alterações no formulário de confirmação.
- Abas acessíveis por teclado (setas esquerda/direita): Resumo, Histórico e Observações. O resumo mostra apenas campos presentes no read model Operation: valor, tipo, estado, descrição, datas, categoria, conta e relações de transferência disponíveis.
- A ação «Editar movimento» encaminha para o formulário de edição já existente; não duplica a lógica de edição no modal. A confirmação de gasto/rendimento pendente reutiliza o mesmo componente de confirmação partilhado com Movimentos.
- Compras de cartão mostram as alocações por fatura devolvidas nos lançamentos da operação, incluindo cartão, período, vencimento e montante quando os dados relacionados estão presentes. Não inferir número de prestações a partir do número de alocações; não gerar parcelas no frontend.
- O histórico de eventos e notas persistidas não são devolvidos/suportados pelo contrato atual; as abas informam essa limitação, sem apresentar eventos ou observações fictícias.
- Transferências mostram as contas e estados das pernas quando as relações estão presentes. Ações e permissões seguem os fluxos já implementados.
- CI: testes automatizados, lint, TypeScript e build passaram no Web CI do PR #19 (run 46413292381); PR Quality Gate passou (run 46413292295).
- QA manual pendente: testar abrir a partir das duas páginas, X/backdrop/Esc, foco e scroll, editar/confirmar, estados sem ações, transferências, compra de cartão, tabs e larguras 320/375/768/1024/1440 px em claro/escuro.

## Agrupamento diário e interação da linha — 2026-11-30
- Movimentos agrupa a página por dia, com cabeçalho de data e contagem; as linhas não repetem a data individual.
- Dashboard usa o mesmo agrupamento no bloco «Últimos movimentos», limitado às quatro operações mais recentes.
- No Dashboard, manter menu de edição/opções oculto; apenas a confirmação de gastos/ganhos pendentes permanece disponível. Transferências e compras no cartão não recebem ações novas.
- Na página Movimentos, toda a área da linha abre o modal de detalhes. O menu de opções e a ação de confirmar permanecem independentes do clique de detalhe.
- A descrição é truncada no espaço disponível e nunca pode invadir/encobrir o valor, que permanece alinhado à direita.
- A bottom bar mobile permanece fixa e visível também com modais abertos; os sheets e diálogos são posicionados acima da barra.
- Ajuste visual de QA: nas linhas sem data individual, o menu fica posicionado no canto superior sem ocupar uma linha extra; cartão compacto com alvo aproximado de 76–84 px, mantendo descrição, valor e estado legíveis.
- Correção de fundos no Dashboard: excluir título, subtítulo e botão «Ver relatório» do seletor global de estilos de cartões, que lhes aplicava sombra/borda arredondada indevidamente.
- A linha compacta passou a ser uma variante partilhada independente da presença do menu; Dashboard usa a mesma altura compacta sem adicionar ações.
- Modal de detalhes: alinhar superfície, texto, bordas e botões com os tokens dinâmicos da paleta e do modo claro/escuro, inclusive em portal fora de #root.
- Tokens de formulário passam a usar fallback para cores de foreground/superfície definidas pelas paletas; hover primário é derivado da cor primária selecionada.
- Adicionado espaçamento inferior de 16 px ao rodapé do modal de detalhes, evitando botão colado ao limite inferior.
- Detalhe diário da Rota em mobile: sheet flutuante com margem lateral de 8 px, cantos arredondados em todos os lados e espaço inferior de 12 px acima da bottom bar.
- O backdrop e a altura máxima respeitam a altura da navegação inferior e safe area; a lista fica rolável dentro do sheet sem conteúdo encoberto pela bottom bar.
- Paginação do sheet «Movimentos do dia»: rodapé com separador superior, margem antes da paginação e padding inferior ampliado; em mobile os controlos quebram para linhas sem comprimir os botões.
- Sheet móvel mantém 20 px de separação visual acima da bottom bar e padding interno inferior de 20 px para que o rodapé não fique colado à navegação.
- Correção responsiva da paginação do sheet «Movimentos do dia»: em mobile, metadados numa linha e botões «Anterior»/«Seguinte» lado a lado, com colunas iguais e sem largura total vertical.
- Quando há apenas uma página, ocultar controlos de paginação e mostrar apenas o intervalo/total, reduzindo o rodapé e evitando espaço vazio desnecessário.
- Paginação do sheet diário: exibir sempre «Página X de Y»; remover o intervalo «1–1 de 1». Em mobile, indicador e controlos de navegação permanecem numa única linha; quando há apenas uma página, manter somente o indicador.
- Rodapé da página Movimentos: a paginação reserva uma área à direita para o botão flutuante «+», incluindo safe area; em mobile, os controlos ficam dentro da largura útil e não são cobertos pelo FAB.

- Paginação de Movimentos: removido o contador de intervalo «X–Y de Z»; manter apenas «Página X de Y» entre os controlos «Anterior» e «Seguinte», inclusive quando há apenas uma página.

## Compra de cartão parcelada — apresentação e fluxo (contrato aprovado)

- O formulário de compra recebe cartão, data da compra, valor total, descrição, categoria/notas e quantidade de prestações. Compra única é quantidade 1.
- A interface não escolhe fatura, vencimento ou valor de cada prestação; esses valores são calculados pelo backend e apresentados como resultado informativo.
- A compra aparece como uma operação única em Movimentos, mostrando o valor total e que é parcelada; a lista de Cartões/Faturas apresenta as prestações em cada fatura.
- Não permitir editar diretamente compra parcelada já criada. A alteração segue fluxo de reversão/cancelamento e nova compra, com confirmação e histórico preservado.
- Pagamento de fatura é ação separada da compra; pagamentos parciais são permitidos, excedentes rejeitados pelo backend. A compra não pode ser lançada novamente como despesa no pagamento.
- Listas de prestações usam paginação server-side, ordenação estável e filtros adequados. A UI não calcula totais financeiros a partir da página atual.
- A Rota Financeira apresenta a obrigação em aberto da fatura uma única vez; nunca somar compra, prestações e total da fatura simultaneamente.
- A regra de fecho é inclusiva: compra antes ou no dia do fecho → fatura atual; após o fecho → fatura seguinte.



## Dashboard e período inicial — referência ao dia atual (2026-12-01)
- «Últimos movimentos» apresenta no máximo quatro operações cuja data exibida não seja posterior a hoje. Para compras parceladas, considerar a data da prestação do mês selecionado, não apenas a data original da compra.
- Movimentos, Rota Financeira e Relatórios iniciam no mês atual ao abrir/recarregar a aplicação; a seleção manual de outro mês mantém-se durante a sessão. Se a página continuar a seguir o mês atual, sincroniza após mudança de mês, foco ou retorno de visibilidade.
- Não persistir o mês selecionado destas páginas em `localStorage`; dados antigos de sessão não podem definir o período inicial.


## Navegação mensal e nova sessão
- Movimentos permite navegar para meses anteriores e seguintes sem limites de calendário fixos no frontend; o mês selecionado continua a determinar o filtro dos dados.
- Ao iniciar sessão ou trocar de utilizador, Movimentos, Rota e Relatórios reiniciam no mês atual e voltam a seguir o mês atual até o utilizador selecionar outro período.


## Cartões/Faturas — revisão do fluxo de liquidação (2026-12-01)

- O pagamento da fatura deve apresentar explicitamente duas escolhas no formulário: **Pagar total** e **Pagar parcialmente**. Na opção parcial, mostrar o campo de valor; validar valor positivo, precisão de cêntimos e limite igual ao saldo em aberto. O passo de revisão apresenta conta, data, valor e saldo restante antes de confirmar.
- A confirmação de reversão é um diálogo próprio do Orbe (não usar `window.confirm()`). Deve identificar o valor ainda reversível, fatura, conta e data do pagamento; informar que o valor será devolvido à conta e reaberto na fatura; preservar o histórico original. A ação de reversão fica bloqueada enquanto a requisição está em curso, com erro apresentado no próprio diálogo.
- O histórico de pagamentos é um disclosure discreto no resumo do saldo em aberto, alinhado à direita do rótulo, recolhido por padrão e expandido antes da ação de pagamento. Os registos ficam visualmente separados dos movimentos de compra; não usar um painel de histórico independente abaixo da lista.
- QA obrigatório: pagamento total; pagamento parcial e segundo pagamento do saldo; cancelar a revisão; abrir/fechar histórico; reversão com diálogo próprio e cancelamento; confirmar valores, saldo da conta, saldo em aberto e histórico após sucesso; desktop/mobile e light/dark mode.

 
## Cartões — detalhe da fatura
- As faturas do cartão são navegadas num carrossel horizontal; a fatura selecionada fica em destaque.
- O resumo de pagamento mostra o valor em aberto. O acesso ao histórico é discreto, alinhado à direita do rótulo, e expande os pagamentos antes da ação principal.
- A ação disponível fica acima dos movimentos: «Pagar fatura» para faturas fechadas ou «Adiantar pagamento» para faturas abertas elegíveis. O pagamento total/parcial continua no fluxo de revisão existente.
- Os movimentos ficam numa lista única abaixo da ação, sem abas por tipo nem agrupamento por dia, ordenada pela data mais recente. Compras imediatas e prestações aparecem juntas; cada compra parcelada mostra o índice (ex.: `1/12`) e o valor alocado à fatura selecionada.
- A reversão no histórico mostra o valor original do pagamento e, em separado, o montante revertido; nunca apresentar `0,00 €` isoladamente como se fosse o valor do pagamento. Pagamento de fatura não duplica a despesa original.


- Detalhe da fatura: mostrar separadamente o ciclo (Aberta/Fechada/Previsão) e o estado financeiro. Em faturas abertas, comunicar pagamento antecipado («Sem antecipação», «Antecipada parcialmente» ou «Antecipada»).
- A lista de movimentos da fatura não deve incluir operações técnicas de pagamento da fatura nem reversões de pagamento; essas permanecem no histórico de pagamentos.
- Histórico de pagamentos em linhas compactas, com data/conta e valor original numa linha; indicar reversão apenas quando existir.
- O menu «Mais» não pode bloquear os itens do bottom bar. Navegação global fecha menus transitórios; apenas formulários/detalhes com risco de perda pedem confirmação antes de fechar.


### Ajustes de UX — cartões (2026-12-01)
- A página Cartões não apresenta KPI agregado de «Faturas em aberto» no topo; a dívida e o estado são consultados no detalhe de cada fatura.
- Detalhes expandidos de cartão fecham ao clicar/tocar fora e têm ação «Fechar» visível.
- Histórico de pagamentos mostra data, montante e conta, sem ID técnico do pagamento nem etiqueta «Original» redundante. Reversões continuam identificadas com o montante revertido.
- Bottom bar usa botões nativos com eventos click e permanece acima de overlays de páginas. Navegar fecha menus e detalhes apenas de leitura; confirmação é solicitada quando existe formulário editável com alterações por descartar.


### Faturas — acessibilidade do pagamento e layout adaptativo (2026-12-01)
- O modal de pagamento usa uma área de conteúdo com rolagem vertical própria; cabeçalho permanece visível e ações de rever/confirmar ficam fixas no rodapé rolável, acima da navegação inferior e respeitando safe areas.
- Carrossel de faturas adapta a apresentação à quantidade: uma fatura centralizada; duas em grelha responsiva; três ou mais em carrossel horizontal com snap. Em ecrãs pequenos, a fatura selecionada fica centrada, incluindo a primeira e a última.


### Cartões — recolher detalhes e navegação de retorno à lista (2026-12-01)
- O mesmo controlo «Detalhes / Recolher» muda para o cabeçalho do painel expandido; não existe botão de fechar separado. O controlo permanece dentro do painel e visível em mobile.
- A ação global «Mais → Cartões» reabre a listagem de cartões mesmo quando a rota Cartões já está ativa e o utilizador se encontra no detalhe de uma fatura.


### Faturas — datas no card e navegação para a listagem de cartões (2026-12-01)
- Removido o KPI de resumo da fatura no detalhe; o valor e estados já são apresentados no card selecionável da fatura.
- Cada card de fatura apresenta explicitamente a data de fecho (fim do período) e a data de vencimento, junto do valor e estados do ciclo/pagamento.
- O painel expandido de detalhes do cartão usa apenas o controlo original «Detalhes»/«Detalhes ⌃» para expandir/recolher, sem ação separada «Fechar».
- A seleção de «Cartões» no menu «Mais» incrementa o pedido de navegação e remonta a página para a listagem, mesmo se o utilizador já estiver dentro do detalhe de uma fatura.


### Histórico de pagamento — texto de reversão (2026-12-01)
- O histórico comunica explicitamente «Revertido integralmente: valor» quando o pagamento foi totalmente revertido e «Reversão parcial: valor» quando só parte foi revertida, evitando o rótulo ambíguo «Reversão».


## Modal de detalhes de movimentos — hierarquia contextual (2026-12-04)

- O modal mantém o contentor responsivo e os fluxos existentes de edição e confirmação; não duplica regras nem formulários.
- O cabeçalho interno apresenta ações discretas de edição e «Mais ações». O controlo de fechar continua a ser o do contentor partilhado.
- O resumo apresenta valor, estado, tipo e data; os metadados específicos permanecem no corpo.
- A confirmação de despesa/receita pendente aparece num bloco contextual destacado, apenas quando a operação permite confirmação. Ao abrir o formulário, reutiliza-se `OperationConfirmationForm`.
- A devolução e a anulação de compras são geridas exclusivamente na página Cartões/Faturas. Movimentos é uma área de consulta e encaminhamento para a compra original.
- A compra no cartão continua a distinguir valor da prestação apresentado na linha, valor total da compra e plano de pagamento no detalhe.
- O modal não apresenta uma barra fixa de botões no rodapé.
- A listagem mantém o menu contextual enxuto: mostrar apenas operações disponíveis para o estado atual, preservando a ação de abrir detalhes.
- QA obrigatório: despesa/receita pendente e realizada, transferência, compra parcelada, compra anulável, compra devolvível, compra sem ações, devolução efetivada; desktop/mobile e temas claro/escuro.


## Movimentos — apresentação híbrida de compras no cartão (2026-12-04)

- A compra permanece uma operação original única, ligada às suas alocações e prestações; a interface não cria operações artificiais por prestação.
- Na listagem do mês, o valor apresentado corresponde à alocação da fatura daquele período, não ao total da compra.
- A linha identifica o contexto da prestação (índice quando disponível) e mantém visível o valor total da compra como referência secundária.
- O detalhe apresenta o valor total original, a quantidade de prestações e o valor da prestação; a consulta da obrigação mensal continua disponível em Cartões/Faturas.
- O estado apresentado na linha deve descrever o estado da operação que a linha representa. Não inferir que uma compra está paga apenas porque uma prestação foi liquidada ou que a fatura está paga.
- O menu contextual não deve listar ações indisponíveis com estado desativado nem mensagens explicativas de inelegibilidade. Só renderizar ações efetivamente elegíveis.


### Modal de devolução efetivada — hierarquia compacta

- O título é «Devolução de compra», sem repetir o mesmo tipo como subtítulo.
- O resumo apresenta apenas valor devolvido, estado e data efetiva.
- A compra original aparece como referência curta, sem repetir a descrição completa da devolução.
- O destino financeiro aparece num único bloco: cartão/fatura ou conta e respetivo valor.
- Não apresentar categoria, ID técnico, texto explicativo genérico nem datas repetidas neste modal.


## Listagem de Movimentos — filtros por tipo e prestações por conta (histórico; filtros superados na PR #39 em 2026-12-18)

- A listagem usa um único componente visual MovementRow para Despesa, Receita, Cartão de crédito, Transferência e Parcelamento. O componente adapta metadados e ações ao tipo/estado sem duplicar layouts.
- Regra histórica da listagem anterior: seis filtros de tipo separados dos filtros de estado. **Esta regra está superada na PR #39.** A listagem atual usa apenas «Todos», «Pendentes» e «Realizados», sem filtros por tipo, conta, categoria ou estado Cancelado.
- A disposição dos seis filtros pertence à especificação histórica acima e não deve ser aplicada à listagem atual da PR #39.
- «Despesa» exclui operações que pertencem a um plano de prestações por conta. «Parcelamento» filtra apenas operações ligadas a uma prestação. «Cartão de crédito» agrega compras, devoluções e liquidações/reversões de fatura. Os outros tipos são filtrados pelo respetivo domínio.
- Cada prestação é uma linha com o seu valor individual e estado. A indicação «Prestação X/Y» é metadado secundário; o valor total do plano não substitui o valor da linha.
- Compras no cartão apresentam simultaneamente o badge do estado (Pago/Pendente/etc.) e o badge de tipo «Cartão de crédito»; não substituir um pelo outro.
- O detalhe da prestação apresenta total do plano, valor desta prestação, total já pago, total por pagar, quantidade pendente, vencimento e data original da despesa. Permite pagar escolhendo conta/data, reverter pagamento e reorganizar o valor/calendário das prestações futuras. Não existe página, menu ou separador específico de prestações.
- A reorganização altera apenas prestações PENDENTES com vencimento hoje ou posterior. Prestações pagas e pendentes vencidas permanecem intactas; a quantidade de prestações elegíveis não muda. O formulário deve usar como valor inicial o total destas prestações elegíveis, e não o saldo em aberto agregado, que pode incluir vencidos.
- Distinguir no detalhe «Saldo em aberto» (todas as pendentes) de «Total futuro reorganizável» (apenas pendentes com vencimento hoje ou posterior). Mostrar quantidade/total de vencidas que ficam preservadas.
- Antes de guardar, apresentar a distribuição por prestação: montante antigo/novo e vencimento antigo/novo, total preservado fora do âmbito e novo total do plano. A primeira data proposta deve ser o vencimento atual da primeira prestação elegível, não uma data posterior predefinida. A divisão de cêntimos é determinística e o dia de referência mensal é preservado.
- A revisão é apresentada em dois blocos: resumo do plano atual (já pago, total futuro elegível, vencidas preservadas e total fixo) e nova distribuição (linhas ordenadas por sequência, cada uma com valor/vencimento atual e proposto).
- A pré-visualização deve existir mesmo quando os valores ainda coincidem com o plano atual. Nesse estado, informar que não há alteração efetiva e manter a confirmação desativada; não mostrar uma mensagem falsa de ausência de prestações elegíveis.
- A confirmação tem de estar bloqueada quando não existir nenhuma prestação elegível, o total não cobrir pelo menos 0,01 € por prestação, ou a nova data for anterior a hoje. O rótulo de ação é «Confirmar alteração».
- A Rota Financeira mantém o seu conceito de projeção: não oferece ações de pagamento nem depende da paginação da listagem de Movimentos.

## Movimentos — itens reconstruídos do saldo inicial de cartão (PR #31)

- A listagem pode apresentar itens reconstruídos associados à operação de saldo inicial do cartão, identificando as compras que compõem a dívida já existente.
- A apresentação é informativa e distinta de uma compra operacional criada no Orbe. Não deve sugerir que a compra foi registada agora, nem oferecer ações de CRUD/pagamento próprias de uma compra normal.
- O valor apresentado respeita a prestação atual/futura associada à fatura, e não volta a somar o total original da compra ao saldo financeiro.
- Itens históricos anteriores à prestação atual não são apresentados como movimentos operacionais nem recriam faturas passadas.
- A presença de itens reconstruídos não altera os agregados do Dashboard/Relatórios, o saldo das contas ou a Rota Financeira. Movimentos não apresenta KPIs.
- A informação detalhada deve deixar clara a origem: compra reconstruída a partir do saldo inicial do cartão. A operação financeira de abertura e a obrigação distribuída continuam a ser a única fonte do efeito financeiro.


## Protótipo responsivo de Movimentos — migração do showcase para Material UI (2026-12-15)

- O protótipo da branch `feat/design-system-responsive-prototype` passou a utilizar componentes reais de `@mui/material` na sua camada de apresentação: `Paper`, `Stack`, `Box`, `Card`, `CardContent`, `List`, `ListItemButton`, `TextField`, `ToggleButtonGroup`, `Chip`, `BottomNavigation`, `Fab`, `Menu`, `Dialog`, `Alert`, `Button`, `IconButton`, entre outros.
- A integração visual usa o ThemeProvider existente do Orbe como fonte de estado para tema claro/escuro e paleta. Um tema MUI é derivado desse estado e consome os tokens CSS `--orbe-*`; não foi criado um sistema independente de preferências.
- Permanecem disponíveis as quatro paletas (Obsidian, Paper, Pulse e Blush), alternância claro/escuro e simuladores Mobile, Tablet e Desktop.
- O protótipo mantém dados fictícios e interações demonstrativas. Não está ligado à API, não cria operações e não altera o motor financeiro.
- FAB, menu de criação, formulário demonstrativo e detalhe contextual foram migrados para componentes MUI. A navegação inferior utiliza `BottomNavigation`; a navegação lateral utiliza `ListItemButton`.
- O CSS próprio permanece apenas para composição do frame, responsividade, posicionamento e acabamento visual. Os controlos e padrões interativos principais passam a ser componentes MUI, estilizados com os tokens do Orbe.
- Esta migração aplica-se exclusivamente ao protótipo isolado. Não significa que a página de Movimentos em produção ou o formulário funcional `MovementForm.tsx` já tenham sido migrados.
- **Validação pendente após a migração:** executar `npm run lint`, `npm run test` e `npm run build`; validar visualmente 320/375/390 px, 768 px, 1024 px e 1440 px, nas quatro paletas e nos dois modos de tema. Corrigir incompatibilidades antes de considerar a migração aprovada.


### Compatibilidade da implementação com Material UI v9 — 2026-12-15

- A versão instalada é `@mui/material@^9.6.0`; portanto, as propriedades de estilo do MUI System devem ser declaradas em `sx`, não diretamente em `Stack`/`Typography`.
- `TextField` utiliza `slotProps` para personalizar `input`, `htmlInput` e `inputLabel`.
- A correção foi aplicada ao protótipo em `DesignSystemPreview.tsx` (commits `f5b9960a` e `a7078b87`).
- **Validação ainda pendente:** o utilizador deve executar novamente lint, testes e build localmente; os resultados anteriores (175 testes aprovados) antecedem esta correção e não validam o TypeScript/build atual. QA visual também permanece pendente.


### Detalhe de movimentos originados em cartão — regra de liquidação

- Movimentos associados a cartão de crédito não apresentam ação individual **Liquidar** no detalhe.
- A compra integra a fatura do cartão; a liquidação financeira ocorre exclusivamente na página **Faturas**, através do pagamento da fatura.
- O detalhe do movimento de cartão informa esse encaminhamento ao utilizador.
- A ação **Liquidar** permanece disponível no protótipo apenas para movimentos pendentes que não estejam associados a cartão, respeitando o fluxo demonstrativo existente.
- Alteração de interface no protótipo MUI; não altera motor financeiro nem API.
- Commit: `d57ba702`.


### Navegação do detalhe de compra para a fatura correspondente

- Para movimentos associados a cartão, o detalhe oferece a ação **Ver fatura · [período]**.
- A ação fecha o detalhe e encaminha para a área **Cartões**, identificando no feedback demonstrativo o cartão e a fatura correspondente.
- A ação **Liquidar** continua indisponível para compras de cartão; o pagamento permanece no fluxo de pagamento da fatura.
- No protótipo isolado, a navegação é demonstrativa: a página real de faturas não é renderizada nem ligada a dados/API nesta prévia.
- Commits: `6bf11730` (ação) e `6e8aaaef` (ícones suportados).


### Gestão de compras de cartão no detalhe de movimentos

- Compras associadas a cartão são apenas consultivas na página Movimentos.
- O detalhe não apresenta ações **Editar**, **Eliminar** ou **Liquidar** para compras de cartão, incluindo compras parceladas.
- A única ação de encaminhamento é **Ver fatura**, que direciona para a fatura correspondente na área Cartões/Faturas.
- Toda a gestão da compra e a liquidação do saldo são realizadas no contexto da fatura, preservando a fatura como ponto único de gestão dessas operações.
- Movimentos não associados a cartão mantêm as ações contextuais aplicáveis às respetivas regras.
- Commit: `bfb55a45`.


### Simplificação do detalhe de compras com cartão

- Para compras associadas a cartão, o detalhe apresenta apenas os campos essenciais: **Data**, **Cartão**, **Fatura** e **Categoria**.
- A categoria é apresentada como **Despesa** (derivada do tipo do movimento), em vez de expor campos técnicos como modalidade, valor total, prestação e referência.
- Removido o alerta longo; substituído por uma indicação curta de que a gestão é feita na fatura.
- Mantida a ação **Ver fatura** como único encaminhamento. Não são disponibilizadas ações de edição, eliminação ou liquidação no detalhe de movimentos.
- Commit: `b7d4a23f`.


### Referência interna do movimento — decisão de UX

- O identificador interno (ex.: `MV-00004`) deixa de ser apresentado nos detalhes de movimentos.
- Mantém-se apenas como dado interno para rastreabilidade, suporte e auditoria; não deve ocupar espaço na interface comum.
- A regra aplica-se a receitas, despesas e transferências, incluindo detalhes de compras com cartão.
- Uma eventual referência bancária/externa poderá ser apresentada separadamente quando existir e tiver utilidade concreta para o utilizador.
- Commit de interface: `23668d13`.


### Protótipo MUI — formulário de criação de despesa (2026-12-17)

- Substituído o formulário genérico de despesa por um fluxo MUI demonstrativo, baseado nos campos e ramificações do `MovementForm.tsx` da `main`.
- Inclui descrição, valor, categoria, data do gasto; escolha entre conta e cartão; modalidades imediato, data futura e prestações; conta/cartão; compra única ou parcelada; primeira prestação já paga com conta e data efetiva; recorrência, periodicidade, data de fim e notas.
- O resumo por prestação é calculado no protótipo a partir do valor e da quantidade.
- Mantida a regra do cartão: a compra segue o ciclo da fatura, sem seleção manual de fatura/vencimento.
- O formulário é exclusivamente demonstrativo: não chama API nem persiste dados. O botão de guardar apresenta feedback de protótipo.
- Receita e transferência permanecem com aviso de migração pendente; não estão implementadas nesta entrega.
- Commit: `6338f0d8`.
- Validação lint/test/build e QA visual ainda pendentes.


### Ajustes do formulário de criação — 2026-12-17

- Recorrência reposicionada imediatamente abaixo da data no formulário de despesa.
- O fluxo de receita não apresenta a secção de método de pagamento; esta é exclusiva de despesas.
- O formulário de receita passou a apresentar os campos base de descrição, valor, categoria, data e notas.
- A secção de pagamento da despesa mantém os campos condicionais por conta/cartão e modalidade.
- Implementação continua demonstrativa, sem persistência nem integração API.
- Commit: `64ecf2cf`.
- Lint, testes, build e QA visual ainda pendentes.


### Correção do comportamento de recorrência da despesa — 2026-12-17

- Reproduzida a condição existente em `MovementForm.tsx` na `main`: quando a despesa está em modo recorrente, a secção inteira de pagamento (conta/cartão e modalidades) não é renderizada.
- A recorrência permanece imediatamente após a data do gasto, com periodicidade e data de fim condicional.
- A secção de pagamento só aparece para despesas não recorrentes.
- Commit: `940fe459`.
- Validação local/CI ainda pendente.


### Preenchimento progressivo da forma de pagamento — 2026-12-17

- A secção de pagamento deixa de apresentar todos os campos antecipadamente.
- Primeiro é escolhida a origem do pagamento (Conta/Cartão); só depois surge a modalidade ou os campos específicos.
- Em pagamento por conta, os campos de conta/data aparecem conforme a modalidade e a seleção anterior.
- Em prestações, o resumo e os passos seguintes só surgem após uma quantidade válida; os dados da primeira prestação aparecem progressivamente.
- Em cartão, a escolha do cartão antecede o tipo de compra; a quantidade de prestações só aparece para compra parcelada.
- Ao alterar a escolha principal, as seleções dependentes são reiniciadas para evitar combinações inconsistentes.
- Commit: `d005970b`.
- Validação lint/test/build e QA visual pendentes.


### Ajuste do Dialog e bloco de pagamento — 2026-12-17

- O Dialog de criação passa a alinhar pelo topo em vez de centrar verticalmente, evitando cortar o cabeçalho quando o conteúdo excede a altura disponível.
- O corpo do formulário tem scroll próprio; cabeçalho e ações permanecem fora da área de scroll.
- O bloco «Como será pago?» recebeu espaçamento e hierarquia consistentes, com botões responsivos que dividem a largura disponível sem overflow.
- Commit: `13ef202a`.
- Validação de lint/test/build e inspeção visual ainda pendentes.


### Correção de estrutura JSX do bloco de pagamento — 2026-12-17

- O bloco «Como será pago?» foi revisto para fechar explicitamente o `Paper` externo após os ramos de conta e cartão.
- A estrutura atual mantém as condições de conta, cartão e modalidades em ramos independentes.
- A CI anterior falhou em lint/build; esta revisão deve ser revalidada numa execução associada ao novo commit.


### Refinamento visual e compatibilidade MUI v9 — formulário de despesa — 2026-12-17
- O formulário demonstrativo de criação foi refinado para reduzir contornos e superfícies concorrentes, melhorar hierarquia visual, legibilidade dos campos e distinção dos controlos segmentados.
- O aviso de protótipo passou a texto auxiliar discreto; permanece explícito que os dados não são enviados nem guardados.
- Corrigidas propriedades incompatíveis com MUI v9: propriedades de layout de `Stack` e peso tipográfico passaram para `sx`; atributos nativos de inputs numéricos passaram para `slotProps.htmlInput`.
- As regras e os campos condicionais da despesa mantêm-se demonstrativos e isolados da API e do motor financeiro.
- Validação local/CI após estas alterações: pendente. Executar `npm run lint`, `npm run test` e `npm run build`, além de QA visual mobile e desktop.


### Ajuste de posicionamento do modal de criação em mobile — 2026-12-17
- Revertido o refinamento visual interno do formulário para preservar o desenho anterior aprovado.
- Em mobile, o modal volta a ser uma caixa flutuante com margens laterais, cantos arredondados em todos os lados e altura máxima limitada.
- Removido o comportamento de bottom sheet colado à base e às laterais do dispositivo.
- O ajuste é exclusivamente geométrico; campos, estados condicionais e regras do formulário não foram alterados.
- QA visual no browser após o commit: pendente.


### Correção da origem do alinhamento superior do modal mobile — 2026-12-17
- Identificada a causa: o `Dialog` mantinha `alignItems: 'flex-start'` no próprio `sx`, contrariando o alinhamento central definido no CSS.
- Corrigido no componente para alinhamento vertical seguro ao centro (`safe center`) e centralização horizontal.
- O comportamento seguro mantém o início acessível por scroll quando o conteúdo ultrapassa a altura disponível.


### Recorrência no formulário demonstrativo de receitas — 2026-12-17
- Adicionado controlo de recorrência para receitas, alinhado visualmente ao padrão usado nas despesas.
- Ao ativar, permite escolher periodicidade diária, semanal ou mensal e uma data de fim opcional.
- A data principal passa a identificar-se como «Primeira ocorrência» quando a recorrência está ativa.
- A data de fim não pode anteceder a primeira ocorrência.
- Mantém-se um protótipo visual: não cria recorrências nem envia dados para a API.
- Validação local/CI e QA visual após a alteração: pendentes.


### Formulário demonstrativo de transferência — 2026-12-17
- Substituído o aviso provisório pelo formulário de criação de transferência.
- Campos: valor, conta de origem, conta de destino e observações opcionais.
- A conta escolhida como origem fica indisponível como destino; ao alterar a origem, uma seleção de destino incompatível é limpa.
- O formulário segue as regras de interação da aplicação principal, mas permanece isolado: não chama a API, não cria movimentos e não altera saldos.
- Validação local/CI e QA visual após a alteração: pendentes.


### Correção de altura e overflow do modal em mobile — 2026-12-17
- O crescimento do formulário de receita com recorrência expunha uma limitação no contentor do diálogo: a altura do contentor não estava explicitamente limitada à altura real do frame.
- O diálogo e o contentor passam a ocupar explicitamente a altura do frame mobile, com altura máxima do painel limitada.
- Cabeçalho e ações mantêm altura fixa; a área de campos é a única região com scroll vertical.
- O painel mantém centralização quando cabe e margens automáticas seguras quando o conteúdo excede a altura disponível.
- QA visual e validação de lint/test/build após a alteração: pendentes.


### Centralização vertical do modal no frame mobile — 2026-12-17
- A centralização anterior continuava a usar um contentor de diálogo cuja altura não correspondia de forma fiável à área integral do dispositivo simulado.
- O root do diálogo passa a usar uma grelha com uma linha expansível, ocupando o frame inteiro; o contentor interno usa a altura mínima integral e centra o painel.
- Mantém-se a altura máxima do painel e o scroll interno da área de campos.
- A confirmação visual no browser permanece pendente.


### Avisos e confirmação de cancelamento — protótipo MUI — 2026-12-17
- O feedback do protótipo passou a suportar os estados informativo, sucesso, aviso e erro, mantendo fecho manual e posicionamento responsivo.
- O atalho de notificações comunica o estado vazio («Não existem notificações novas»), sem inventar notificações.
- Removida a ação genérica «Eliminar movimento» do detalhe: a aplicação principal não disponibiliza exclusão genérica de despesas, receitas ou transferências.
- Para transferências, a ação contextual apresentada é «Cancelar transferência», com confirmação explícita e aviso de que os efeitos são revertidos nas duas contas, sujeito a saldo suficiente na conta de destino.
- Compras de cartão continuam sem ações individuais no detalhe; a gestão permanece na fatura.
- As ações do protótipo não chamam a API nem alteram saldos ou histórico.
- Validação local/CI e QA visual após a alteração: pendentes.


### Etapa 1 — ponte global de tema Material UI (2026-12-17)

- `OrbeMuiThemeProvider` liga o estado já existente de `ThemeProvider` ao `ThemeProvider` do MUI.
- O estado Orbe continua a ser a única fonte de verdade para modo (`light`, `dark`, `system`) e paleta (`obsidian`, `paper`, `pulse`, `blush`). A ponte não cria preferências paralelas nem escreve no `localStorage`.
- O modo `system` acompanha alterações de `prefers-color-scheme` enquanto está selecionado.
- A ponte é instalada na raiz da aplicação, envolvendo os providers de moeda/autenticação e a aplicação. Não adiciona `CssBaseline` nem faz reset global de CSS, para evitar alterações incidentais na interface legada.
- Os componentes MUI devem usar os tokens semânticos `--orbe-*` para superfícies, texto, bordas e estados; os valores de `palette` do MUI são compatibilidade semântica para componentes que dependem do tema.
- Esta etapa não migra componentes funcionais nem altera API, motor financeiro ou regras de domínio.
- Validação automatizada: pendente da CI associada ao commit desta etapa. A validação visual deve cobrir quatro paletas, modos claro/escuro/sistema e larguras mobile/tablet/desktop.


### Integração funcional da listagem e do detalhe no protótipo MUI — 2026-12-17

- A listagem do preview MUI consulta `fetchOperationsPage`, com autenticação e moeda fornecidas pelos providers existentes. Não consulta nem apresenta resumo/KPIs financeiros de Movimentos.
- A lista mantém a apresentação contínua do protótipo, sem cabeçalhos ou agrupamento por dia.
- O mês selecionado, a pesquisa e os três filtros de estado («Todos», «Pendentes», «Realizados») atuam sobre a API; não são apresentados filtros por tipo, conta, categoria ou estado Cancelado. A paginação server-side é consumida progressivamente ao percorrer a lista, sem acrescentar controlos visuais.
- Ao selecionar um movimento, o preview abre o `MovementDetailsModal` real, com os dados de contas, categorias e faturas do read model. A edição encaminha para `EditMovementForm` real.
- As ações de confirmação de despesa/receita, cancelamento de transferência, pagamento/reversão de prestação e alteração do plano de prestações chamam os serviços existentes e atualizam os read models após sucesso. As chaves de idempotência das operações de prestações seguem o padrão da aplicação.
- Quando existe uma ocorrência recorrente associada, o preview procura a ocorrência no contexto das programações carregadas e liga as ações de editar, cancelar e confirmar/materializar, reutilizando `updateRecurrenceOccurrence`, `cancelRecurrenceOccurrence` e `materializeRecurrenceOccurrence`. A escolha «Esta ocorrência» vs. «Esta e seguintes» mantém o contrato existente.
- Compras de cartão permanecem consultivas. A ação do detalhe usa o rótulo **Ver fatura** e encaminha para Cartões/Faturas, identificando cartão, fatura e compra; não expõe edição, eliminação, liquidação, cancelamento ou devolução de compra em Movimentos.
- A navegação contextual para Cartões/Faturas é recebida pela aplicação através dos parâmetros `orbePage`, `cardId`, `invoiceId` e `purchaseId`; a aplicação abre a área e entrega o contexto à `CardsPage`.
- O FAB do preview MUI usa o `MovementForm.tsx` funcional para gasto, rendimento, transferência e recorrência. A submissão chama a API, mostra sucesso apenas após resposta positiva e mantém o formulário aberto em erros. Só o protótipo isolado `MovementsInteractivePrototype` permanece com dados/ações locais demonstrativos.
- A alteração mantém o frame MUI e as quatro paletas/temas. A PR #39 acrescenta também contratos próprios para eliminar movimentos pendentes elegíveis e anular operações realizadas de despesa/rendimento; a anulação cria uma operação financeira normal de natureza oposta, na mesma conta, com idempotência no backend.
- CI Web no commit `5464925a`: 177 testes passaram, lint passou e TypeScript/build passou. QA visual manual/responsivo continua pendente nos viewports aprovados e nas quatro paletas/modos de tema.

### Escopo atual do protótipo de Movimentos na PR #39 — 2026-12-18

- O protótipo interativo contém apenas a página Movimentos. Não adicionar uma subpágina Cartões/Faturas nem imitar navegação para uma área que não está nesta entrega.
- Compras no cartão, liquidações de fatura e devoluções continuam visíveis apenas como movimentos consultivos; as ações que dependem do módulo Cartões/Faturas devem comunicar a limitação explicitamente.
- A listagem usa apenas «Todos», «Realizados» e «Pendentes», com pesquisa e navegação mensal; não introduzir filtro por tipo.
- Cada linha é a área de seleção, sem ações inline. O detalhe não tem abas e apresenta até duas ações prioritárias, agrupando as restantes em «Mais ações».
- Excluir, cancelar e reverter têm tratamento visual vermelho e confirmação contextual.
- A anulação de um gasto/receita cria outro movimento comum, com natureza e efeito financeiro opostos, na mesma conta e pelo mesmo valor. O movimento original mantém-se realizado; não recebe estado especial nem é apagado.
- A designação do novo lançamento identifica a origem sem ambiguidade: «Anulação de despesa — [descrição original]» ou «Anulação de rendimento — [descrição original]». Não usar «movimento compensatório» como descrição apresentada ao utilizador.
- A ação e a confirmação variam obrigatoriamente com a natureza do movimento: despesa usa exclusivamente «Anular pagamento»; rendimento usa exclusivamente «Anular recebimento». É proibido combinar os termos com «/» ou apresentar ambos no mesmo rótulo, diálogo ou mensagem.
- A descrição do diálogo explica o efeito concreto: anular uma despesa cria um rendimento na mesma conta; anular um rendimento cria uma despesa na mesma conta. Os dois lançamentos neutralizam-se.
- Não apresentar bloco, referência, ligação técnica ou histórico de auditoria no detalhe. A rastreabilidade técnica pertence ao backend.
- Exclusão aplica-se apenas a movimentos pendentes elegíveis, sem efeitos financeiros, prestação ou ocorrência recorrente. Anulação aplica-se apenas a despesas/receitas realizadas elegíveis.
- Recorrência surge imediatamente após a data. Quando ativa, o formulário mantém descrição, valor, categoria, data inicial e periodicidade/data final; oculta estado, forma de pagamento, conta/cartão e campos de liquidação.
- O FAB disponibiliza «Novo gasto», «Novo rendimento» e «Nova transferência» e abre os formulários funcionais ligados à API. Não pode confirmar uma gravação se apenas fechou o formulário ou alterou estado local.
- Toda a informação apresentada deve ser inequívoca: dizer o que aconteceu, em que entidade, com que efeito e se foi efetivamente persistido. «Demonstração», «simulado», «não enviado à API» e «gravado» não podem ser confundidos.
- Esta especificação aplica-se à PR #39; a página funcional na `main` não foi alterada.


### Clarificação de anulações e linguagem inequívoca — 2026-12-18

- Anular uma despesa significa criar um rendimento comum, de igual valor, na mesma conta: «Anulação de despesa — [descrição]». A ação chama-se «Anular pagamento».
- Anular um rendimento significa criar uma despesa comum, de igual valor, na mesma conta: «Anulação de rendimento — [descrição]». A ação chama-se «Anular recebimento».
- O movimento de origem permanece realizado e visível. O novo movimento é uma operação financeira normal de natureza oposta; o efeito líquido dos dois é zero. Não usar tipo visual especial «reversão»/«compensatório» nem badge «estornado» para estes casos.
- Pagamento e recebimento nunca aparecem combinados em rótulos como «pagamento/recebimento». A natureza da operação tem de ser resolvida antes de mostrar a ação; se não for possível determiná-la, a ação não é apresentada e a interface comunica a limitação de forma explícita.
- Nenhuma informação técnica de auditoria é mostrada no frontend. O backend mantém a ligação de origem, idempotência e registos necessários.
- A redação de cada botão, diálogo, estado, mensagem de sucesso/erro e movimento gerado deve identificar claramente se trata de despesa/pagamento ou rendimento/recebimento, sem mensagens genéricas que possam ser interpretadas de duas formas.

### Separação entre edição, confirmação e anulação — 2026-12-18

- O formulário **Editar movimento** não altera o estado financeiro da operação. O estado atual é apresentado como informação não editável.
- Uma despesa/rendimento pendente só passa a realizado através da ação própria **Confirmar pagamento** ou **Confirmar recebimento**, conforme a natureza.
- Uma despesa/rendimento realizado não pode voltar a pendente através da edição.
- A conta efetiva de uma despesa paga ou rendimento recebido é imutável no formulário de edição. A edição não pode transferir o efeito financeiro para outra conta.
- O formulário pode editar os dados descritivos e os restantes campos permitidos pelo contrato, mantendo o estado e a conta efetiva originais.
- Para desfazer o efeito de uma operação realizada, usa-se uma ação separada no detalhe: **Anular pagamento** para despesa ou **Anular recebimento** para rendimento. A operação original permanece realizada.
- A anulação cria um movimento comum de natureza oposta, na mesma conta e pelo mesmo valor, com descrição explícita. Esse lançamento aparece na listagem como operação normal; não existe estado visual «revertido», tipo especial ou badge de reversão.
- A ligação à operação original, a idempotência e o histórico técnico da anulação são exclusivamente responsabilidade do backend. Não apresentar histórico, referência ou ligação de reversão na listagem nem no detalhe.
- O backend deve rejeitar tentativas de alteração do estado ou da conta efetiva, mesmo quando enviadas diretamente à API. A confirmação e a anulação usam os seus endpoints próprios.
### Integração MUI da listagem e alternância entre visões — 2026-12-18

- A página funcional de Movimentos na PR #39 passa a renderizar uma listagem MUI ligada à API real; não utiliza os dados, ações ou estado local demonstrativos de `MovementsInteractivePrototype`.
- A listagem consulta `fetchOperationsPage`, com paginação de servidor de 25 operações, mês selecionado, pesquisa e filtro de estado. Os únicos filtros de estado são «Todos», «Realizados» e «Pendentes».
- A listagem é contínua e cronológica, sem agrupamento por dia, sem KPIs, sem filtros por tipo/conta/categoria e sem menu de três pontos. A linha inteira abre o detalhe.
- O seletor mensal apresenta apenas o nome do mês, sem ano. A pesquisa e os filtros mantêm-se ligados à consulta real e reiniciam a paginação quando o critério muda.
- A alternância «Movimentos» / «Rota Financeira» é um controlo MUI discreto no cabeçalho da área financeira, presente nas duas visões. A opção ativa fica identificada; a navegação usa o mecanismo existente da aplicação e mantém as duas páginas mutuamente exclusivas.
- A alternância não cria uma segunda fonte de dados nem um segundo motor financeiro. Movimentos continua a ser a visão operacional e a Rota a visão temporal/projetada do mesmo domínio.
- O FAB global continua a pertencer ao AppShell. A listagem não cria um segundo botão de criação.
- Nesta primeira integração, a linha MUI abre o detalhe funcional já existente na aplicação e os formulários reais permanecem ligados ao fluxo atual do App. A migração visual MUI do detalhe e dos formulários é uma etapa posterior; não considerar esses componentes já migrados.
- O read model devolve `reconstructed_items` fora da paginação normal de operações. Para evitar repetir os mesmos itens em todas as páginas, a listagem apresenta essas reconstruções apenas na primeira página e inclui-as na contagem total. A paginação global cronológica que combine reconstruções e operações permanece uma limitação do contrato atual e deve ser tratada como melhoria específica do read model.

### Movimentos — dimensões e hierarquia visual dos badges (2026-12-18)
- Todos os badges de estado partilham a mesma altura compacta (22 px), tamanho de letra, peso, padding e raio; não devem variar verticalmente em função do texto.
- A largura é ajustada ao texto (fit-content), sem reservar uma coluna fixa larga. Não aplicar larguras fixas como 112 px nem deixar o badge comprimir a descrição, a conta ou outros metadados.
- Usar fundos suaves, texto legível e contorno subtil, recorrendo aos tokens da paleta ativa. O badge deve ter menos peso visual do que o valor e a descrição.
- Se o espaço horizontal for insuficiente, a listagem reorganiza o conteúdo em linhas adicionais. Não cortar, esconder nem sobrepor descrição, conta, categoria, estado ou valor monetário.
- A altura e o alinhamento dos badges devem ser consistentes na listagem MUI, no protótipo interativo e no detalhe do movimento. O texto do estado continua explícito quanto à natureza: «Pago», «Recebido», «Por pagar», «Por receber», «Pagamento parcial» ou «Recebimento parcial».
