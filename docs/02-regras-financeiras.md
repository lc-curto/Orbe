# 02 — Regras financeiras

Estas invariantes são obrigatórias. Uma implementação que as viole está incorreta mesmo que a interface pareça funcionar.

## Fonte de verdade
- Existe um motor financeiro único.
- Lançamentos financeiros válidos são a fonte de verdade dos efeitos efetivos sobre contas, faturas e dívidas.
- Operação representa o acontecimento de negócio; lançamento representa um efeito financeiro num destino específico.
- Uma operação pode originar vários lançamentos, inclusive efeitos em destinos diferentes.
- Um efeito sobre uma fatura/dívida pode reconhecer uma obrigação sem representar uma saída de dinheiro de uma conta.
- Apenas lançamentos realizados com destino a conta alteram o saldo de caixa dessa conta.
- Saldos agregados podem ser armazenados como otimização se forem reconstruíveis.
- Rota Financeira é simulação sobre o motor central, não um segundo motor.

## Princípio fundamental da Rota Financeira

**Saldo projetado do dia = saldo projetado do dia anterior + entradas planeadas − saídas planeadas.**

A Rota Financeira representa a evolução acumulada do cenário financeiro e mantém uma linha temporal dinâmica, incluindo compromissos pendentes vencidos. Cada fluxo pendente afeta a projeção na sua data original, mesmo que essa data já tenha passado; o vencimento não o transforma num pagamento/recebimento realizado, não altera o saldo efetivo da conta e não cria um reagendamento automático. O saldo diário resulta do saldo do dia anterior acrescido das entradas e deduzido das saídas previstas/realizadas elegíveis para essa data. O saldo efetivo de referência representa o dinheiro realmente existente nas contas; o saldo diário da Rota representa o cenário após considerar compromissos ainda pendentes. Por isso, o saldo da Rota para hoje pode ser inferior ao saldo efetivo de referência quando existem obrigações vencidas por liquidar. O resumo de vencidos é informativo e não pode voltar a somar ao saldo os valores já refletidos na linha diária.

Este cálculo é uma projeção, não um saldo efetivo nem uma nova regra de negócio. A Rota consulta e calcula exclusivamente a partir dos dados, entidades, efeitos e regras financeiras comuns do Orbe, na mesma base de dados que alimenta as restantes páginas. Não cria uma base de dados, um motor financeiro, operações ou regras exclusivas.

Quando uma operação planeada é realizada, o seu efeito projetado correspondente é substituído pelo efeito efetivo na data efetiva, sem duplicação. Alterações e cancelamentos válidos recalculam a projeção segundo as regras centrais do sistema.

### Janela temporal, histórico e atualização da projeção

- A abertura padrão usa o mês local atual como início da janela. A interface mostra 3 meses consecutivos no desktop e um mês no mobile; pré-carrega, respetivamente, os 3 meses seguintes ou o mês seguinte.
- No desktop, a navegação desloca a janela em blocos de 3 meses; no mobile, mês a mês. Meses anteriores são carregados sob demanda e continuam consultáveis.
- A janela acompanha o mês local atual quando está nesse modo; a seleção manual de outro período é preservada. A cache mensal tem TTL de 60 segundos e é invalidada quando o read model de operações/faturas é atualizado. A API mantém 24 meses como default compatível, mas a interface não carrega/renderiza 24 meses no arranque.
- Meses anteriores não são apagados nem convertidos em projeções fixas. Permanecem consultáveis através da navegação mensal e refletem os efeitos efetivos registados.
- A edição, realização ou cancelamento de uma operação histórica válida atualiza os dados financeiros comuns e provoca novo cálculo do read model. O futuro é recalculado a partir do saldo de referência atualizado e dos efeitos ainda não incorporados nele.
- Um efeito realizado já incluído no saldo de referência não pode ser aplicado novamente. Operações pendentes vencidas continuam pendentes/vencidas e mantêm o impacto projetado na data original; não são automaticamente realizadas nem reagendadas.
- Quando uma operação vencida é paga/recebida posteriormente, o valor realizado deixa de afetar a data prevista original e passa a afetar a data efetiva. A Rota recalcula a sequência diária, incluindo dias anteriores, para substituir a previsão pelo efeito realizado sem duplicação.
- Num pagamento parcial, apenas a parcela paga é transferida da data original para a data efetiva. O remanescente continua pendente e mantém o impacto na data original. O remanescente não é automaticamente deslocado nem eliminado.
- A linha temporal da Rota é uma reconstrução dinâmica do cenário à luz do estado atual das operações; não é um extrato bancário histórico imutável. Para dias anteriores à data de referência, reconstrói o saldo revertendo os efeitos realizados posteriores ao dia e aplicando os compromissos ainda pendentes na data original. O saldo efetivo das contas continua a derivar exclusivamente de lançamentos realizados.

## Dados partilhados entre Movimentos e Rota Financeira

- Movimentos e Rota Financeira partem do mesmo conjunto de operações e efeitos financeiros válidos; a Rota não mantém um registo financeiro paralelo.
- A diferença é de finalidade e agregação: Movimentos apresenta as operações individualmente; a Rota apresenta a evolução projetada do saldo, agregando os efeitos por data.
- O saldo de referência da Rota é a soma dos efeitos realizados válidos dirigidos a contas bancárias, dinheiro e carteiras digitais (WALLET tratada como equivalente de caixa); cartões de crédito ficam excluídos. O limite de crédito não é saldo próprio.
- A data de referência é a data local do pedido de projeção. O read model calcula o saldo no backend, dentro de uma transação de leitura, somando lançamentos de conta em estado REALIZED com data efetiva até essa referência. Se um efeito realizado necessário ao saldo tiver valor, destino ou data inválidos, o saldo é apresentado como indisponível, não estimado.
- A associação de um gasto ou ganho pendente a uma conta não é condição para o incluir na projeção. A operação entra na Rota com base no seu valor, natureza, estado e data prevista, mesmo sem conta associada.
- Operações já realizadas e refletidas no saldo de referência não podem ser novamente aplicadas como saídas/entradas projetadas. A projeção futura acrescenta apenas efeitos ainda pendentes e faturas ainda por pagar.
- Canceladas não permanecem projetadas. Pendentes não alteram o saldo efetivo das contas.
- A listagem de Movimentos é um histórico com limite temporal: só consulta operações `REALIZED` e nunca apresenta datas posteriores à data local atual. A navegação mensal não permite selecionar meses futuros; no mês atual, a API também aplica o limite diário para impedir que registos com data futura sejam apresentados.

A separação operação/lançamentos (1:N) está aprovada. O destino de cada lançamento também está decidido: referência específica a uma conta, fatura ou dívida, com exatamente um destino por lançamento (ARC-001). O modelo conceptual e as relações entre entidades estão detalhados em [07 — Modelo ER](04-arquitetura-modelo-e-auditoria.md); o esquema físico continua por validar.

## Realizado, pendente e projetado
- Pago/recebido é realizado; por pagar/receber é pendente.
- Gasto ou ganho pendente pode ser guardado sem destino financeiro: não exige nem apresenta conta, cartão, fatura ou outro meio de liquidação.
- Gasto ou ganho realizado exige selecionar o destino/instrumento adequado ao fluxo antes de guardar. Se a operação estava pendente, essa associação é recolhida ao confirmá-la como realizado.
- Data prevista não confirma pagamento ou recebimento.
- Uma operação só pode ser registada como realizada quando o pagamento/recebimento já ocorreu: a data efetiva é hoje ou uma data passada, nunca futura.
- A data efetiva do pagamento determina quando o efeito ocorreu. Se for anterior ou igual à data de referência do saldo atual, o efeito já está refletido no saldo atual e não pode ser novamente projetado; se for hoje, a Rota considera-o no dia efetivo, sem o deslocar para o vencimento.
- Pendentes e projeções não alteram saldos efetivos.
- Cancelamento preserva histórico e retira a operação da projeção.
- Apenas a Rota Financeira apresenta projeções.

## Receitas, despesas e cartões
- Compra e pagamento são eventos diferentes quando ocorrem em momentos distintos.
- Receita prevista só é realizada após confirmação explícita.
- Compra no cartão reconhece a despesa uma única vez, na data da compra, e aumenta a obrigação do cartão; não reduz imediatamente o saldo de uma conta bancária.
- Na compra parcelada, as alocações das parcelas são criadas na confirmação da compra e associadas aos respetivos períodos de faturação, mesmo que estejam em estado `PLANNED`.
- Cada alocação de compra produz no máximo um lançamento de obrigação dirigido à respetiva fatura/período. A abertura operacional da fatura não cria novos lançamentos.
- Os períodos `PLANNED` podem conter obrigações efetivas já reconhecidas; não são projeções nem faturas abertas na interface.
- Movimentos apresenta as compras/lançamentos do cartão individualmente, incluindo as parcelas individuais que pertencem à operação.
- A Rota Financeira não projeta cada compra do cartão como uma saída individual. Para cada fatura, projeta uma única saída consolidada pelo valor total a pagar da fatura: para fatura aberta, o total acumulado até ao momento; para fatura fechada, o total final. O estado aberto/fechado não determina se a fatura é incluída na projeção.
- A projeção consolidada é colocada na data prevista de pagamento/vencimento da respetiva fatura. A mesma fatura não pode ser projetada mais de uma vez, nem em conjunto com as compras individuais que a compõem.
- O total projetado da fatura deve refletir reduções de obrigação por pagamentos efetivamente confirmados. O pagamento confirmado é refletido como saída realizada na conta e redução da fatura; o mesmo valor não pode continuar projetado como pagamento futuro.
- Planos de pagamento e parcelas de projeção devem ser reconciliados com o total da fatura: podem distribuir a projeção por datas quando existir plano válido, mas a soma projetada não pode exceder nem duplicar o montante ainda por pagar da fatura. Sem plano válido, projetar o montante por pagar na data prevista da fatura.
- A projeção de pagamentos futuros é separada dos lançamentos de obrigação. Só a confirmação do pagamento cria os efeitos efetivos na conta e na fatura.
- Pagamento da fatura é uma operação distinta: cria saída na conta e redução da obrigação da fatura; não cria uma segunda despesa.
- O pagamento registado pela API da fatura é uma operação realizada `INVOICE_PAYMENT`: um lançamento `DECREASE` na conta selecionada e alocações explícitas às obrigações da fatura, todos atómicos. O valor não entra no total de despesas porque a compra original já reconheceu a despesa.
- O fluxo por fatura admite pagamento total ou parcial, apenas por conta ativa, com data efetiva hoje ou passada e valor até ao saldo em aberto. A operação é idempotente por chave + hash do payload; concorrência não pode permitir sobrepagamento.
- Estado financeiro da fatura é derivado: `Em aberto` sem pagamento líquido; `Parcial` com pagamento líquido e saldo positivo; `Paga` quando o saldo em aberto é zero. Este estado não substitui nem altera o estado do ciclo (aberta/fechada/prevista).
- Reversão de pagamento é compensatória: entrada na conta e crédito à obrigação, com ligação ao pagamento/alocação original. Reversão integral ainda reversível é atómica e idempotente; não apagar operação ou lançamento de origem.
- A redução de cada fatura é alocada explicitamente a um ou mais lançamentos de obrigação dessa mesma fatura, sem exceder o saldo de cada obrigação.
- Um único pagamento pode abranger várias faturas: uma saída total na conta e uma redução por fatura; todos os efeitos e alocações são atómicos.
- Reembolsos mantêm ligação à operação de origem e o respetivo destino é determinado pelos lançamentos ARC-001.
- Crédito/estorno de uma compra no cartão deve reproduzir o lançamento real do emissor: reduzir a obrigação da fatura/ciclo em que o crédito foi efetivamente aplicado pelo emissor. Não aplicar automaticamente o crédito à fatura mais antiga nem escolher um ciclo por regra interna do Orbe.
- Se o emissor mantiver o valor como crédito disponível no cartão, registá-lo como crédito do cartão e transportá-lo/compensá-lo nas faturas seguintes conforme o extrato e as regras reais do emissor; não criar entrada fictícia numa conta bancária.
- Se o emissor devolver o valor à conta bancária, registar a entrada nessa conta pela data efetiva da devolução. A origem do reembolso permanece ligada à compra original. A Rota reflete o destino e a data efetivos, sem duplicar a despesa original.

### Saldo inicial de cartões
- O saldo já utilizado antes da entrada no Orbe é registado por uma operação própria, sem natureza de receita/despesa e sem saída de conta.
- Saldo inicial zero não exige distribuição; saldo inicial positivo exige distribuição integral por faturas/ciclos, com soma exatamente igual ao valor informado.
- A distribuição do saldo inicial representa a dívida total já contraída ao longo dos ciclos: pode abranger faturas anteriores, a fatura atual e faturas futuras quando estas contêm prestações ainda por vencer. Cada mês recebe o valor efetivo informado; não existe divisão igualitária automática. A soma de todas as distribuições deve corresponder exatamente ao saldo declarado.

- Cada efeito de reconhecimento aponta diretamente para uma fatura (`invoice_id`); não existe parcela por distribuir nem novo destino financeiro.
- A operação original é única por cartão. Distribuições iniciais são históricas e imutáveis; redistribuições posteriores são operações corretivas com efeitos de redução na fatura de origem e aumento na fatura de destino.
- Distribuição histórica, correções e obrigação em aberto são grandezas distintas. A obrigação em aberto é sempre derivada dos lançamentos financeiros válidos; as estruturas de distribuição apenas preservam proveniência e rastreabilidade.
- A distribuição efetiva por fatura é a distribuição histórica acrescida dos efeitos das operações corretivas `CARD_OPENING_BALANCE_ADJUSTMENT`. A operação original e os valores históricos não são atualizados diretamente.
- A redistribuição entre faturas cria, na mesma operação corretiva, uma redução da obrigação na origem (`INCREASE`) e um aumento no destino (`DECREASE`), ligados por `opening_balance_adjustments`. Uma correção do total cria apenas o efeito líquido necessário, sempre ligado à operação original por `source_operation_id`.
- O saldo por identificar é derivado no read model: distribuição efetiva da fatura menos prestações reconstruídas. Nunca é persistido como movimento nem calculado a partir da página de resultados carregada no frontend.
- Só pode ser redistribuída a obrigação ainda não liquidada e não comprometida por correções anteriores.
- A reconstrução da origem das compras é opcional e independente da distribuição obrigatória: pode abranger nenhuma, uma ou várias faturas, com múltiplas compras por fatura.
- Uma compra reconstruída é detalhe de proveniência da obrigação agregada, não uma nova despesa nem uma nova obrigação. A soma dos valores ainda em dívida identificados numa fatura não pode exceder a respetiva distribuição.
- Para compras parceladas, o calendário completo e o índice da prestação na fatura reconstruída são guardados. Prestações anteriores são apenas históricas e nunca geram lançamentos. O valor da prestação atual é o valor ainda em dívida, podendo ser inferior ao valor previsto quando houve pagamento parcial.
- O calendário futuro é informativo nesta versão e não cria lançamentos financeiros adicionais. A obrigação agregada distribuída continua a ser a única fonte de valores em aberto; materializar prestações futuras exige reconciliação explícita com as distribuições das faturas correspondentes para impedir duplicação.



## Cartões, faturas e projeções

### Compra e reconhecimento da obrigação
- Uma compra com cartão reconhece a despesa uma única vez na confirmação da compra.
- Uma compra parcelada cria, na mesma confirmação, as alocações correspondentes aos períodos de faturação. Cada alocação gera no máximo um lançamento de obrigação, dirigido à fatura/período correspondente.
- Um período `PLANNED` é um período interno de faturação que já pode receber obrigações efetivas. A transição `PLANNED → OPEN` altera o ciclo operacional e a apresentação, mas não cria lançamentos adicionais.
- A obrigação do cartão e o saldo de caixa são grandezas diferentes: a compra aumenta a primeira, mas não reduz a conta bancária.

### Pagamento e alocação
- Um pagamento pode abranger uma ou várias faturas. Quando parte de uma conta, gera uma saída total na conta e uma redução por cada fatura abrangida.
- Cada lançamento tem um único destino ARC-001. A saída aponta para a conta; cada redução aponta para a respetiva fatura.
- `payment_allocations` relaciona cada redução com lançamentos de obrigação da mesma fatura. A regra de mesma fatura aplica-se a cada par de alocação, não à operação inteira.
- A soma das reduções por fatura corresponde à saída total; as alocações correspondem a cada redução e não podem exceder o saldo restante das obrigações.
- A saída, todas as reduções e todas as alocações são confirmadas na mesma transação. Repetições devem ser idempotentes.
- Reversões de pagamento usam rastreabilidade própria ligada às alocações originais; `payment_allocations` não é reutilizada para representar reversões.

### Planos de pagamento e Rota Financeira
- Um plano de pagamento é uma intenção/projeção, não um lançamento efetivo.
- A projeção explícita reserva apenas a parcela da obrigação que lhe está associada. A liquidação residual automática cobre apenas o valor não reservado.
- Um plano não confirmado até à data prevista passa a vencido; mantém a saída projetada na data original e continua a afetar o acumulado a partir dessa data, sem ser tratado como pagamento realizado.
- Não existe débito automático na Rota Financeira. O sistema não presume execução nem cria reagendamento automático; o utilizador deve registar a ação efetiva de pagamento. Até essa confirmação, a obrigação permanece vencida e afeta a projeção na data original.
- A Rota mantém o item vencido na data original, identificado como vencido, e inclui o valor pendente nos fluxos diários e no acumulado a partir dessa data. O resumo separado de obrigações vencidas é apenas informativo e não pode duplicar esse impacto. O item continua pendente: não altera o saldo efetivo atual da conta, não é marcado como realizado e não é reagendado automaticamente.
- A data de uma compra no cartão segue a regra e a configuração do ciclo do próprio cartão. A Rota utiliza a fatura à qual a compra foi efetivamente alocada pelo sistema, sem impor uma regra universal para compras no dia do fecho.
- Um pagamento confirmado substitui o valor correspondente da projeção por lançamentos efetivos, sem duplicação.
- Pagamento realizado não pode ter data efetiva futura. A data efetiva é a data real em que o pagamento aconteceu (hoje ou no passado); a Rota considera essa data, nunca uma data futura prevista nem o vencimento como se fossem pagamento.
- O valor projetado para uma fatura nunca pode contar duas vezes a mesma parcela da obrigação.

### Ciclos de faturação
- Podem existir várias faturas de ciclos anteriores com obrigações pendentes.
- A regra de unicidade aplica-se à fatura cujo estado de ciclo é `OPEN`, não a todas as faturas com saldo em dívida.
- Abertura e fecho do ciclo não alteram por si só o valor da obrigação.
- O utilizador pode alterar o dia de fecho e o dia de vencimento depois de existirem movimentos.
- Alterar o dia de fecho preserva integralmente o ciclo em curso e todos os ciclos históricos. O novo dia passa a definir os ciclos seguintes, a partir do dia posterior ao fecho do ciclo em curso.
- As faturas futuras mantêm os seus IDs e as respetivas associações financeiras; apenas os limites dos períodos e os vencimentos são recalculados. Se ainda não existir uma fatura futura, é criado o primeiro ciclo após o ciclo em curso.
- Alterar o dia de vencimento recalcula o vencimento da fatura em curso quando ainda existe saldo por pagar e os vencimentos dos ciclos futuros. Não altera ciclos históricos.

## Transferências e contas
- Transferência tem saída e entrada associadas.
- Valor e associação são coerentes; as duas pernas pertencem à mesma operação.
- O formulário de Movimentos regista apenas transferências efetivamente realizadas: a submissão confirma a execução, cria ambas as pernas como REALIZED e usa a mesma data efetiva automática (data do registo).
- O formulário não permite programar transferências, criar pernas pendentes nem definir datas/estados independentes. A capacidade técnica/API de estados e datas por perna mantém-se para compatibilidade com operações já existentes e fluxos fora deste formulário; não deve ser exposta como programação de transferência na interface.
- O formulário contém valor, conta de origem, conta de destino e observações opcionais (description). Origem e destino têm de ser contas distintas.
- Transferência não é receita nem despesa.
- No fluxo normal do Orbe, a transferência é liquidada integralmente no momento da criação: as duas pernas são realizadas na mesma data e não existe confirmação posterior nem estado pendente na interface.
- O detalhe da transferência apresenta uma única ação: «Cancelar transferência». O cancelamento preserva a operação e os lançamentos para auditoria, marcando as pernas e os lançamentos como CANCELLED; não cria receita, despesa ou operação compensatória.
- O cancelamento só é permitido quando a transferência está integralmente realizada e a conta de destino ainda dispõe do valor transferido. Se o saldo disponível já não permitir a reversão, a operação permanece intacta e o backend devolve erro de regra de negócio.

### Saldo inicial de conta
- Ao criar uma conta no Orbe, o utilizador informa o saldo que essa conta já tinha no início da sua utilização no Orbe. O saldo inicial é uma posição de abertura, não uma receita ou despesa.
- O saldo inicial é reconhecido por uma operação própria, de natureza `ACCOUNT_OPENING_BALANCE`, com um lançamento realizado dirigido à conta. A operação não participa na DRE nem nos KPIs de receitas/despesas.
- A data efetiva da abertura corresponde à data de início de utilização da conta no Orbe. O saldo informado funciona como posição de partida; movimentos históricos anteriores não são importados nem somados automaticamente.
- Valor positivo gera efeito `INCREASE`; valor negativo, quando permitido pelo tipo de conta, gera efeito `DECREASE`. O valor do lançamento permanece positivo e o efeito define a direção. Saldo inicial zero não gera lançamento nem operação de abertura.
- Existe no máximo uma operação original de saldo inicial por conta. O saldo da conta é sempre reconstruído a partir dos lançamentos realizados válidos, incluindo o lançamento de abertura e os movimentos posteriores.
- O saldo inicial não é um campo de saldo editável depois da criação. Qualquer correção posterior deve ser rastreável, preservar a abertura original e criar efeitos corretivos; não pode sobrescrever ou apagar o lançamento original.
- A criação da conta, a operação de abertura e o lançamento correspondente devem ser atómicos e idempotentes: repetição não pode duplicar o saldo inicial.

## Dívidas e pagamentos
- Dívida representa obrigação.
- Pagamentos parciais são registos individuais ligados à obrigação.
- Pagamentos podem partir de contas diferentes.
- Prestações são agenda/afetação de pagamentos, não uma segunda dívida.
- Reverter um pagamento parcial não reverte os restantes.

## Recorrências

- A programação (recurrence_schedules) define a série; cada ocorrência (recurrence_occurrences) representa uma data prevista individual. Frequências suportadas: diária, semanal e mensal. Só programações ACTIVE geram projeções.
- Criar uma programação cria a primeira ocorrência pendente. Ocorrências pendentes não têm destino financeiro, não criam operações nem financial_entries e não alteram saldos efetivos.
- A Rota Financeira calcula as ocorrências da programação diretamente para a janela consultada, sem persistir dados nem criar operações durante a leitura. A programação e as substituições persistidas das ocorrências determinam data, valor e descrição.
- Ocorrências canceladas ou já materializadas não são projetadas. Quando uma ocorrência é materializada, a operação realizada e o lançamento efetivo substituem a projeção; a data efetiva passa a determinar o efeito de caixa. Não apresentar a ocorrência e a operação como dois eventos.
- A materialização é explícita e exige uma conta ativa do utilizador e uma data efetiva não futura. A operação de despesa/receita e o lançamento são criados atomicamente pelo serviço financeiro existente; a ocorrência guarda a ligação e o destino efetivo.
- “Apenas esta ocorrência” altera apenas a ocorrência selecionada. “Esta e todas as seguintes” atualiza a programação e todas as ocorrências futuras ainda pendentes a partir da selecionada.
- Só ocorrências pendentes futuras podem ser editadas ou canceladas. Ocorrências passadas, realizadas ou canceladas são preservadas. Cancelar uma ocorrência não termina a programação.
- A geração persistida de ocorrências adicionais é um comando explícito POST com data limite. A geração é idempotente, retoma após a última ocorrência existente e inclui a data limite completa; GET de ocorrências é apenas leitura.
- Reutilizar uma chave de idempotência com payload diferente é rejeitado. Todas as operações respeitam isolamento por utilizador e transações atómicas.
- A Rota Financeira recalcula após alterações válidas; a projeção não é apresentada como realizado em Movimentos, Dashboard ou Relatórios.

## Correções e conferência
- Operações com efeitos confirmados não são apagadas.
- Na edição de um movimento realizado, a operação original passa a `SUPERSEDED`; os lançamentos antigos passam a `CANCELLED` (estado permitido pelo CHECK da base) e uma operação substituta, ligada por `source_operation_id`, contém os efeitos corrigidos. A leitura normal omite a operação substituída e os lançamentos cancelados não integram saldo nem projeção.
- Alterações financeiras relevantes exigem correção rastreável.
- A ação chama-se **Reverter**: preserva original e cria efeito contrário associado.
- Cancelamento preserva motivo e data.
- Logs técnicos não aparecem nas listas normais.
- Conferência compara saldo calculado com saldo real informado, regista diferença/data e não cria movimentos nem altera o saldo calculado.


## Classificação para estimativas da Rota

A classificação fixa/variável/excluída serve a estimativa de despesas variáveis na Rota Financeira; não altera a natureza económica da operação nem os seus efeitos nos saldos ou relatórios.

- A categoria fornece a classificação predefinida.
- Uma programação pode substituir o padrão da categoria.
- Uma ocorrência pode substituir a classificação da programação.
- A operação pode definir a classificação final.
- A precedência é: operação → ocorrência → programação → categoria → não classificada.
- A classificação resolvida deve ficar preservada na operação para que alterações posteriores à categoria/programação não reescrevam o histórico.
- `EXCLUDED` significa excluída da estimativa variável, não excluída dos movimentos, saldos ou relatórios.
- `UNCLASSIFIED` significa classificação desconhecida; não deve ser silenciosamente tratada como zero nem como despesa variável.
- Transferências, liquidações de fatura/dívida e efeitos técnicos não entram na estimativa variável por natureza.

A fórmula, janela histórica, distribuição diária e tratamento visual de estimativas incompletas continuam dependentes de decisão de produto.
## Precisão e invariantes de teste
Valores monetários exigem aritmética decimal exata; o núcleo financeiro persiste `DECIMAL(19,4)` e nunca usa `float/double`. Valores com mais de quatro casas são rejeitados. Somatórios e alocações não fazem arredondamento intermédio; divisões distribuem o resto em unidades de `0,0001` por ordem determinística para preservar a soma. A apresentação a duas casas usa arredondamento half-up e não altera o valor persistido. Esta decisão é o ARC-003 aprovado para o núcleo financeiro.

Testar sempre:
- pendentes não alteram saldo efetivo;
- canceladas não alteram saldo nem permanecem projetadas;
- pagamento de fatura não duplica despesa;
- pagamento de dívida reduz obrigação sem duplicá-la;
- transferência não altera património líquido;
- reversão compensa o efeito sem apagar origem;
- pagamentos parciais e saldo em aberto são coerentes;
- recorrências não duplicam ocorrências;
- saldos agregados correspondem aos lançamentos válidos.

## Formulário de gasto — regras de modalidade, conta prevista e liquidação (decisão 2026-11-27)

Esta decisão complementa e, nos casos indicados, substitui a regra anterior que proibia qualquer destino numa operação pendente. A distinção obrigatória passa a ser entre **destino previsto** e **destino efetivo**.

- Método de pagamento é **Conta** ou **Cartão**. «A prazo» não é método; é uma modalidade de pagamento por Conta.
- Para Conta, as modalidades são Imediato, Data futura e Prestações.
- `planned_account_id` (ou campo semântico equivalente) identifica a conta escolhida como previsão de liquidação. Pode ser associado a operação pendente e serve apenas para informação/projeção. Não cria `financial_entries` realizados e não altera saldo efetivo.
- `account_id`/destino efetivo é registado apenas quando existe pagamento realizado. Não inferir o destino efetivo a partir da conta prevista.
- Imediato exige conta e data efetiva; a operação é criada como realizada com o efeito financeiro correspondente.
- Data futura exige conta prevista e data de vencimento; a operação permanece pendente, sem lançamento realizado. A Rota projeta o fluxo na data prevista.
- Prestações por Conta exige total, número de prestações e vencimento da primeira. O plano não guarda conta prevista; cada pagamento seleciona a conta efetiva individualmente. O backend gera operações/prestações com calendário e valores consistentes.
- Se a primeira prestação já foi paga, a criação inclui a liquidação efetiva da primeira prestação com conta real e data efetiva. A despesa é reconhecida uma única vez; o pagamento reduz a obrigação e afeta a conta, sem criar despesa duplicada. Prestação restantes continuam pendentes.
- A conta efetiva da primeira prestação é registada apenas quando a primeira prestação é marcada como paga. Não existe conta prevista associada às restantes prestações.
- As contas disponíveis no formulário são as contas financeiras ativas existentes no módulo Contas; não oferecer cartão de crédito neste seletor.
- Cartão é fluxo distinto: compra reconhecida uma vez na data do lançamento, `card_id` obrigatório, compra única ou parcelada. O sistema aloca prestações às faturas segundo o ciclo do cartão; o formulário não recebe vencimentos manuais nem estado de pagamento de primeira prestação.
- Liquidação de fatura é evento separado, alocado à fatura e à conta de pagamento; nunca reconhecer a compra como nova despesa.
- A Rota parte dos saldos atuais e inclui apenas fluxos futuros ainda não refletidos. Conta prevista pode identificar a conta cujo saldo projetado será afetado na data de vencimento, mas não altera saldo atual. Se a conta prevista não puder ser usada no cálculo, manter o fluxo na projeção global e sinalizar a falta de alocação, sem inventar uma conta.

### Integridade e idempotência
- Criar gasto parcelado e, se aplicável, liquidar a primeira prestação deve ser transacional: ou persistem a operação, plano/alocações e pagamento inicial, ou não persiste nenhum deles.
- Repetição de submit não pode duplicar gasto, prestações ou pagamento inicial; aplicar idempotência ao comando de criação.
- Validar pertença do utilizador e estado ativo de conta/cartão; valores positivos; número de prestações válido; datas coerentes; e arredondamento monetário conforme ARC-003.

---


## Saldo atual das contas — cálculo central

- O saldo atual de cada conta é reconstruído exclusivamente a partir de `financial_entries` da própria conta, em estado `REALIZED`, com `effective_at` até ao fim do dia local de referência.
- Cada lançamento `INCREASE` soma o valor; cada `DECREASE` subtrai. O valor armazenado deve ser não negativo; a direção pertence ao campo `effect`.
- O saldo inicial da conta é um lançamento normal `ACCOUNT_OPENING_BALANCE` e participa uma única vez no saldo desde a sua data efetiva.
- Operações pendentes, vencidas e projeções não alteram o saldo atual. Só entram na Rota Financeira.
- Transferências afetam cada conta pela sua perna efetiva; no total consolidado das contas, as pernas de transferência anulam-se.
- A conta é apresentada como indisponível, não como zero, se existir lançamento realizado sem data efetiva ou com valor/efeito inválido. O total consolidado também fica indisponível se algum saldo de conta necessário não puder ser determinado.
- `AccountBalanceService` é a fonte de cálculo partilhada pela API de Contas e pelo saldo de referência da Rota. Não duplicar fórmulas de saldo nos controllers ou componentes frontend.
- O total apresentado em Contas soma todas as contas do utilizador, incluindo contas encerradas; o filtro de estado altera apenas a lista, não o total patrimonial.

### Datas financeiras e timezone — 2026-11-29

- A aplicação/backend e os instantes persistidos usam UTC como referência técnica. Não configurar o timezone global do servidor para Lisboa nem para um utilizador específico.
- Timestamps (instantes) são armazenados em UTC e apresentados no frontend no timezone configurado pelo utilizador.
- Datas de negócio como `effective_at` são valores de calendário (`YYYY-MM-DD`), não instantes UTC; não devem sofrer conversão de fuso ao gravar ou exibir.
- A regra “não posterior a hoje” depende do timezone do utilizador. O timezone deve vir de uma preferência de utilizador persistida ou contexto autenticado validado; o backend deve aplicar essa zona à validação sem mudar o timezone global. Até existir essa preferência, UTC é o fallback técnico, não uma afirmação de que todos os utilizadores vivem em UTC.
- Movimentos realizados com data futura legada não são alterados automaticamente; corrigir a data real por fluxo auditável.

## PR #28 — regra operacional de devolução e crédito excedente

- A devolução é uma operação `PURCHASE_REFUND` compensatória ligada à compra original; não altera a compra nem os pagamentos já registados.
- A soma acumulada de devoluções é limitada ao valor original da compra.
- O utilizador indica o destino real: fatura do mesmo cartão onde o emissor aplicou o crédito, ou conta ativa onde o reembolso foi efetivamente recebido.
- Crédito de cartão é lançado na fatura exata selecionada. Não é distribuído artificialmente pelas prestações da compra nem atribuído à fatura mais antiga.
- Se o crédito exceder o saldo dessa fatura, o saldo em aberto fica negativo e representa crédito disponível. O Orbe não cria uma entrada bancária nem transporta automaticamente esse excedente para outra fatura. Se o extrato mostrar o crédito aplicado a um ciclo posterior, registar o destino real nesse ciclo.
- Reembolso em conta cria lançamento `INCREASE` na conta pela data efetiva de recebimento. Não é rendimento operacional e não deve aumentar os KPIs de receitas.
- O crédito de fatura reduz os gastos do mês da fatura; o reembolso em conta reduz os gastos do mês em que o dinheiro foi recebido. Ambos mantêm a categoria da compra original para análise líquida.
- Não cancelar prestações futuras sem confirmação real do comerciante/emissor. Compra com devolução registada não pode ser cancelada posteriormente como cancelamento operacional integral.
- Idempotência, locks, transação atómica, isolamento por utilizador e precisão decimal exata são obrigatórios.
- UX contextual: apresentar apenas uma ação de resolução por compra. "Cancelar compra" apenas quando todas as prestações estão em faturas abertas/previstas dentro do prazo e não existe devolução; caso a janela de cancelamento tenha terminado ou exista devolução parcial, apresentar "Registar devolução" enquanto houver valor devolvível. O backend valida sempre a regra.
- O formulário de devolução pré-preenche a data com hoje e sugere a fatura pelo período da data efetiva; o utilizador pode corrigir a fatura para corresponder ao extrato do emissor. Se existir apenas uma conta ativa, pré-selecioná-la como destino quando escolhido reembolso em conta.
- O Orbe regista apenas devoluções efetivas: crédito já aplicado à fatura ou dinheiro efetivamente recebido numa conta. Não há fluxo financeiro de devolução pendente.



## Reversão de pagamento de fatura — operação agregada
- A reversão integral de um pagamento de fatura é uma única operação financeira visível, ligada ao pagamento original por `source_operation_id`.
- O montante da operação é o total revertido; não criar uma operação visível por compra/alocação da fatura.
- As alocações e os lançamentos de conta/fatura permanecem individualizados em `payment_reversal_allocations` e `financial_entries` para rastreabilidade e cálculo da obrigação.
- A reversão recompõe o saldo da conta de origem e reabre a obrigação da fatura, sem criar despesa nem receita operacional.
- Repetir a mesma reversão com a mesma chave de idempotência não pode criar outro efeito.


## Ajustes do plano de prestações após devolução — PR #28

- Ao registar uma devolução, o utilizador declara o resultado efetivo comunicado pelo comerciante/emissor: KEEP (prestações mantidas), REDUCED (valor das prestações futuras reduzido) ou CANCELLED (prestações futuras canceladas).
- O reembolso e o ajuste do plano são uma única operação atómica. O utilizador não precisa de voltar ao Orbe para uma segunda confirmação.
- Só podem ser ajustadas prestações futuras e sem pagamentos líquidos associados. Prestações pagas ou parcialmente pagas permanecem intactas.
- REDUCED: o backend distribui automaticamente o valor pelas prestações futuras elegíveis, de forma equilibrada. O resto de cêntimos é distribuído deterministicamente, e a soma das reduções corresponde exatamente ao valor efetivamente devolvido.
- CANCELLED: o backend percorre as prestações futuras elegíveis por ordem cronológica, começando pela mais próxima. Cancela prestações completas e, se o valor restante não completar a prestação seguinte, reduz essa prestação parcialmente. A soma dos cancelamentos e reduções corresponde exatamente ao reembolso.
- O utilizador não informa quantidades nem valores por prestação. A interface apresenta uma simulação; o backend recalcula e valida o mesmo resultado dentro da transação. Não confiar em valores calculados pelo cliente.
- KEEP: não altera as prestações; o crédito é lançado no destino efetivo indicado (fatura ou conta).
- REDUCED/CANCELLED: o efeito sobre a obrigação é registado nas faturas das prestações afetadas. Se o dinheiro foi recebido numa conta, registar também a entrada de caixa. Não criar um segundo crédito na fatura selecionada pelo mesmo valor.
- O plano atual apresentado é atualizado, mas cada ajuste guarda os valores anteriores e posteriores por prestação em purchase_plan_adjustment_items; a compra, pagamentos e lançamentos originais permanecem preservados.
- A idempotência inclui a escolha de ajuste e os dados efetivos da devolução. Uma repetição igual devolve a operação existente; a mesma chave com pedido diferente é rejeitada.
- O ajuste não pode aumentar o valor de uma prestação. Valores monetários são processados com BCMath e persistidos com precisão decimal exata.
- A distribuição suporta prestações de valores irregulares e diferenças de cêntimos; o backend usa aritmética decimal/inteira e rejeita apenas quando o total elegível é insuficiente.


## Prestações por conta — regras financeiras

- Um plano por conta gera uma operação EXPENSE e um registo de prestação por cada vencimento. O valor da operação é sempre o valor individual da prestação.
- A soma inicial das prestações tem de ser exatamente igual ao total do plano. A distribuição é feita em cêntimos com BCMath/aritmética inteira; por exemplo, 100,00 € em 3 prestações resulta em 33,34 € + 33,33 € + 33,33 €.
- Para prestações por Conta, o total tem de permitir pelo menos 0,01 € por prestação; quantidade admitida: 2 a 120.
- As datas são mensais e preservam o dia de referência. Se o mês não tiver esse dia, usa-se o último dia do mês sem deslocar a âncora: 31 jan → 28 fev → 31 mar.
- O plano persiste o dia de referência (due_day). Reorganizar apenas o valor, sem alterar a próxima data, preserva esse dia mesmo quando o vencimento atual cai no último dia de um mês curto (por exemplo, 28 fev continua para 31 mar).
- A data original da despesa (incurred_at) é guardada no plano separadamente dos vencimentos das prestações e das datas efetivas de pagamento. Não a usar como data de saída de caixa na Rota.
- A primeira prestação pode nascer paga, com uma conta ativa e data efetiva não futura. As restantes nascem pendentes.
- A data efetiva do pagamento inicial não pode ser anterior à data original da despesa nem futura.
- Em cada pagamento posterior, o utilizador escolhe a conta ativa e a data efetiva. O pagamento é integral; não há liquidação parcial nesta modalidade.
- A data efetiva de qualquer prestação paga tem de ser igual ou posterior à data original da despesa e não pode ser futura.
- Pagar atualiza a operação pendente existente para realizada e cria um único lançamento financeiro de saída. Não criar uma segunda despesa. A data efetiva passa a ser a data operacional da prestação paga.
- Pagamento antecipado é permitido. Data efetiva futura é proibida.
- Reverter um pagamento invalida logicamente o lançamento efetivo, preserva a operação original como superseded e cria uma nova operação pendente associada à mesma prestação. Não criar movimento compensatório duplicado.
- Reorganizar um plano altera apenas prestações pendentes com vencimento hoje ou posterior. Prestações pagas e pendentes vencidas não mudam. A quantidade de prestações futuras mantém-se.
- O novo valor restante é distribuído em cêntimos pelas prestações futuras elegíveis; o total do plano é recalculado somando as prestações fixas (pagas/vencidas) e o novo valor restante.
- Cada reorganização guarda o total anterior/novo e os valores/datas antigos e novos por prestação em tabelas de auditoria. Idempotência inclui plano, valor restante e próxima data.
- Em Movimentos, cada prestação é um registo individual. Na Rota, cada prestação pendente entra pela sua data e valor; após pagamento, o efeito pendente desaparece e o lançamento efetivo entra no saldo de referência, sem duplicação.
- Não misturar prestações por conta com compras parceladas em cartão, alocações de fatura, pagamentos de fatura ou reembolsos de cartão.

## Reconstrução de compras do saldo inicial de cartão — invariantes (PR #31)

- A distribuição do saldo inicial por fatura é a fonte financeira da dívida inicial. A reconstrução de compras apenas explica a composição dessa dívida.
- reconstructed_items é informação de leitura/proveniência; não é financial_entries, não altera o saldo em aberto e não pode ser somada à distribuição.
- A reconstrução pode identificar nenhuma, uma ou várias compras por fatura. Cada compra parcelada tem um plano único com calendário e associação das prestações aos ciclos correspondentes.
- Apenas a prestação atual ainda em dívida e as prestações futuras podem ser associadas como obrigação existente. Prestações anteriores são históricas e não são materializadas novamente.
- Por fatura, a soma dos valores ainda em dívida identificados não pode exceder a distribuição de abertura dessa fatura. O limite é validado no backend, em cêntimos e dentro da transação.
- Reconstruções não geram receita, despesa, transferência, lançamento em conta ou nova obrigação; não entram em KPIs nem no saldo de referência.
- A Rota Financeira considera a obrigação agregada da fatura uma única vez. Não adiciona as prestações reconstruídas à obrigação já reconhecida.

## Previsões vencidas e saldos — F-01 (registo histórico, regra substituída)

**A regra de exclusão de vencidos descrita nesta secção foi substituída pela regra vigente no «Princípio fundamental da Rota Financeira» e em «Planos de pagamento e Rota Financeira».** O texto seguinte preserva o racional histórico da F-01, não deve ser usado como contrato funcional atual.

- Uma operação pendente cuja data prevista já passou continua pendente e passa a ser apresentada como obrigação vencida. A data original não é alterada automaticamente.
- Previsões vencidas não são prova de pagamento/recebimento: não criam lançamentos nem alteram o saldo efetivo das contas. Contudo, continuam a afetar a linha temporal projetada na data original.
- O saldo efetivo das contas deriva exclusivamente de efeitos realizados. A Rota reconstrói dinamicamente a linha temporal com os efeitos realizados e os compromissos ainda pendentes, incluindo os vencidos.
- Obrigações vencidas são identificadas com data, natureza, descrição e valor. O resumo de vencidos é informativo; os valores já incluídos nos fluxos diários não podem ser somados novamente.
- A resolução é explícita: confirmar como realizado, corrigir a previsão ou cancelar quando o tipo/estado/dependências permitirem. Cancelamento preserva o registo e a data original em estado `CANCELLED`; nunca elimina fisicamente o histórico.
- Recorrências, prestações e faturas de cartão mantêm os respetivos contratos e ações de domínio; não podem ser canceladas pelo endpoint genérico de operação pendente.


### Movimentos básicos — cancelar e reverter

- Um movimento básico (`INCOME`/`EXPENSE`) pendente, sem lançamentos financeiros, pode ser cancelado com exclusão definitiva. Não é criado estado `CANCELLED` nem histórico de cancelamento.
- Um movimento realizado não pode ser eliminado por esta ação. A ação disponível é `Reverter pagamento`: o lançamento financeiro original passa a `CANCELLED` para preservar a auditoria e o movimento regressa a `PENDING`, sem conta efetiva nem data efetiva. Uma nova confirmação cria um novo lançamento.
- A edição permanece disponível no modal para movimentos básicos pendentes e realizados, respeitando as validações e a preservação de auditoria existentes.
