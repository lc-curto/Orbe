# 03 — Interface e formulários

> Fonte principal das decisões de interação, navegação, composição, formulários, estados de interface, acessibilidade e QA visual.

**Stack de interface vigente:** React 19 + TypeScript + Vite + Inertia.js 3 + Material UI 9 + Emotion. O sistema visual utiliza componentes nativos MUI e o tema MUI central. O Design System antigo do Orbe, Bootstrap e shadcn/ui não são fundação da nova Web.

As referências visuais aprovadas definem a aparência e o comportamento percebidos pelo utilizador, não a estrutura interna do código. Não criar protótipos paralelos que cresçam separados da página real. A implementação deve integrar diretamente com os dados e contratos aprovados, preservando a referência visual.

## 1. Princípios transversais

- Mobile first; desktop complementar, com adaptação responsiva sem duplicar a lógica funcional.
- Listas compactas, hierarquia clara e sem informação repetida.
- Não inventar filtros, tabs, KPIs, ações, campos, estados ou separadores sem aprovação explícita.
- Ações indisponíveis não são apresentadas como executáveis.
- Projeções são apresentadas apenas na vista Rota Financeira.
- A UI não calcula nem decide regras financeiras; apresenta resultados do domínio/backend.
- Não usar `!important` para resolver layout, especificidade ou arquitetura. Só é admissível como último recurso, após análise da cascata/camadas, especificidade, escopo e solução estrutural. Qualquer nova ocorrência exige justificação no código/PR. Rever e reportar ocorrências no âmbito alterado.
- Utilizar componentes e tokens MUI como padrão; CSS adicional deve ser mínimo, localizado e justificado.
- Validar largura mínima de 320 px, overflow, foco, teclado, contraste, safe areas, tema e movimento reduzido.

## 2. Shell e navegação global

A estrutura final do shell deve ser documentada e implementada no contexto do Laravel React Starter Kit + Inertia, usando MUI. Não reproduzir automaticamente o shell nem os componentes da aplicação SPA anterior.

### Área Financeiro — dois modos exclusivos

A área Financeiro é uma única área de trabalho que oferece duas visualizações mutuamente exclusivas:
- **Movimentos**
- **Rota Financeira**

O seletor fica no mesmo ponto da composição em ambas as visualizações e permite alternar entre os dois modos. O utilizador nunca vê Movimentos e Rota Financeira simultaneamente: não colocar painéis lado a lado, empilhados ou visíveis em paralelo.

### Direção visual do seletor

- Controlo de dois estados nomeados, não um switch genérico liga/desliga.
- Trilho único em formato cápsula, com acabamento discreto e sofisticado.
- Indicador/realce com transição horizontal suave, sem animações excessivas.
- O estado ativo deve ter contraste forte e texto legível; o inativo mantém hierarquia visual secundária.
- Rótulos explícitos: “Movimentos” e “Rota Financeira”.
- Utilizar cores e estados do tema MUI; não criar paleta paralela.
- Deve funcionar por toque, rato e teclado, com foco visível, semântica acessível e indicação programática do modo selecionado.
- A transição deve preservar o contexto de navegação razoável (por exemplo, mês selecionado) apenas quando isso estiver definido e suportado; não inventar persistência de estado.

O controlo pode ser implementado sobre primitivas MUI adequadas (por exemplo, ToggleButtonGroup ou componente equivalente devidamente estilizado). A escolha técnica final deve respeitar as APIs MUI 9 instaladas e não criar um componente de sistema genérico sem necessidade.

### Navegação global — especificar na consolidação do shell

O mapa completo de navegação global e a apresentação de Contas, Cartões/Faturas, Relatórios e Configurações têm de ser consolidados para a nova aplicação, antes da implementação do shell. As regras antigas de bottom bar/sidebar abaixo do histórico não devem ser copiadas cegamente quando contradigam a arquitetura atual. Uma navegação nova deve ter decisão explícita e critérios desktop/mobile em vez de inferência técnica.

## 3. Movimentos — especificação a consolidar antes da implementação

**Estado: exige consolidação explícita.** Existem especificações históricas incompatíveis na versão anterior deste documento:
- Movimentos como lista apenas de movimentos de caixa realizados;
- Movimentos como lista mais ampla de operações, compras de cartão e prestações;
- filtros por tipo e estado com quantidades e estados diferentes;
- menu contextual de linha versus ações dentro do detalhe;
- agrupamento e KPIs que foram posteriormente questionados/rejeitados.

Até resolver estas diferenças, não criar ou migrar filtros, agrupamentos, KPIs, ações rápidas ou campos com base em especificações históricas isoladas.

Decisões recentes a respeitar na consolidação:
- Não apresentar menu de três pontos em cada linha da listagem.
- A linha abre o detalhe do movimento.
- As ações ficam contextualizadas dentro do detalhe, conforme o tipo e o estado da operação.
- Não oferecer a ação de duplicar.
- Não inventar ações rápidas na lista.
- Não criar agrupamento por dia.
- Os filtros de estado definidos para a listagem são apenas: **Todos**, **Realizados** e **Pendentes**. Não acrescentar filtros adicionais sem decisão explícita.
- A lista deve permanecer compacta e evitar informação redundante.
- O significado do movimento deve ser inequívoco: uma operação é apresentada como pagamento ou recebimento conforme a sua natureza, não como ambos.
- Eliminação, cancelamento e reversão têm semântica distinta e devem usar ações, cores e mensagens adequadas. Ações de natureza destrutiva/compensatória usam a sinalização visual de perigo definida pelo tema.
- Não mostrar funcionalidades indisponíveis por falta de página/contrato; explicar a limitação quando a ação já for relevante ao fluxo.
- A inclusão de compras de cartão, prestações, compromissos pendentes e outros tipos na lista deve seguir uma decisão única em docs/01 e docs/02; não inferir a partir de uma linha antiga.

### Formulários e detalhe

- A linha abre o detalhe correspondente.
- O detalhe apresenta o tipo, significado, valor, estado e datas sem ambiguidade.
- As ações disponíveis devem derivar do tipo/estado e dos contratos existentes.
- Editar uma data prevista é parte do formulário de edição do movimento quando a operação ainda pode ser editada.
- Pagamentos, recebimentos e outras efetivações não são alterações livres de data prevista: são ações explícitas próprias, validadas pelo domínio, que registam a data efetiva.
- O detalhe não deve inventar tabs ou navegação interna sem necessidade aprovada.
- A ação de excluir só aparece quando a operação não tem efeitos confirmados nem dependências impeditivas; cancelamento e reversão preservam histórico e não são substitutos de delete.
- A recorrência, quando ativada no formulário de receita/despesa, apresenta a configuração correspondente e oculta os campos incompatíveis com essa escolha, conforme o fluxo aprovado; a posição e os campos finais devem permanecer consistentes com a especificação de formulário consolidada.

## 4. Rota Financeira

A Rota Financeira é a segunda vista da área Financeiro, nunca uma página apresentada ao mesmo tempo que Movimentos.

- É uma projeção acumulada derivada do motor financeiro único.
- A UI apresenta exclusivamente valores/read models fornecidos pelo backend, sem estimativas locais, médias históricas ou efeitos fictícios.
- O comportamento financeiro e a janela de projeção mantêm-se conforme docs/02 e os contratos vigentes; alterações de arquitetura da Web não redefinem a regra financeira.
- Não oferecer ações de pagamento diretamente na Rota, salvo se existir decisão explícita posterior.
- O detalhe diário apresenta apenas os dados e filtros aprovados; não duplicar páginas ou criar tabs não aprovadas.

## 5. Componentes e implementação visual

- MUI é a base de botões, campos, diálogos, menus, tabelas/listas, navegação, feedback, tema e responsividade.
- Definir tema central MUI com paleta, tipografia, shape, spacing e breakpoints coerentes.
- Não criar wrappers que apenas renomeiem um componente MUI sem acrescentar comportamento/semântica real.
- Não criar dois layouts funcionais independentes para desktop e mobile; adaptar a composição com breakpoints e componentes responsivos.
- Diálogos/forms devem respeitar foco, Escape quando permitido, estado de submissão, erros e scroll em alturas curtas.
- Estados de loading, vazio, erro e sucesso devem ser explícitos, sem dados fictícios.
- O detalhe e os formulários devem reutilizar contratos e validações do servidor. Não duplicar regras de domínio em React.

## 6. QA obrigatório da interface

- Testar 320 px, 360 px, 390 px, tablet, 1024 px, 1025 px e desktop amplo.
- Testar light/dark mode e preferências de movimento reduzido.
- Testar teclado, foco visível, labels, leitura por tecnologia assistiva, ordem de tabulação e alvos de toque.
- Verificar scroll vertical, overflow horizontal, dialogs/popovers/menus e safe areas.
- Verificar que apenas um modo Financeiro está visível/montado de cada vez.
- Testar alternância Movimentos/Rota sem perda inesperada de contexto, sem estado duplicado e sem chamadas desnecessárias que alterem dados.
- Rever ocorrências de `!important` nos estilos alterados.
- A aprovação de uma página isolada não comprova consistência global do shell.

## 7. Histórico

As especificações extensas da aplicação anterior são mantidas no histórico Git e em documentação arquivada quando necessário. Não tratar texto histórico contraditório como requisito vigente desta nova implementação. Requisitos retomados devem ser copiados para as secções atuais, com decisão e estado explícitos.

