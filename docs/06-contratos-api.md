# 06 — Contratos da API

> Contratos de escrita e leitura da API agrupados por domínio. Um contrato novo deve ser acrescentado aqui, não num ficheiro isolado.

---

> Fase 1 autorizada em 2026-11-24. Este contrato cobre apenas contas, categorias, despesas comuns e receitas.


## Registo de cartão e saldo inicial

`POST /api/cards`

Payload:

```json
{
  "name": "Cartão principal",
  "credit_limit": "3000.00",
  "closing_day": 20,
  "due_day": 5,
  "opening_balance": "500.00",
  "distributions": [
    { "invoice_month": "2026-10", "amount": "300.00" },
    { "invoice_month": "2026-11", "amount": "200.00" }
  ],
  "reconstructions": [
    {
      "invoice_month": "2026-12",
      "items": [
        {
          "description": "Ténis",
          "purchase_amount": "200.00",
          "installments_count": 4,
          "current_installment_number": 2,
          "current_amount": "50.00",
          "schedule": [
            { "number": 1, "amount": "50.00" },
            { "number": 2, "amount": "50.00" },
            { "number": 3, "amount": "50.00" },
            { "number": 4, "amount": "50.00" }
          ]
        }
      ]
    }
  ]
}
```

- O endpoint cria o cartão, os ciclos mensais necessários e, quando existe dívida, o registo único de saldo inicial, numa única transação.
- `closing_day` e `due_day` são dias de calendário entre 1 e 31; se o dia não existir num mês, usa-se o último dia desse mês.
- `invoice_month` identifica o mês de fecho da fatura (`YYYY-MM`). O backend calcula o período real, a data de fecho e o vencimento; o cliente não envia IDs de fatura nem datas calculadas.
- `opening_balance` aceita zero ou um valor positivo com até duas casas decimais. Zero não cria operação de saldo inicial e exige distribuição vazia.
- Quando o saldo é positivo, cada mês pode aparecer uma única vez, cada distribuição tem valor positivo e a soma em cêntimos tem de ser **exatamente igual** ao saldo declarado. Distribuições inferiores ou superiores são rejeitadas.
- A distribuição pode abranger apenas faturas fechadas ainda não pagas, a fatura aberta e faturas futuras que contenham prestações ainda em dívida. Faturas fechadas totalmente pagas são excluídas.
- A reconstrução associa apenas a prestação atual ainda em dívida e as prestações futuras. Prestações anteriores à atual não são materializadas como movimentos nem provocam a criação de faturas históricas. A associação atual/futura é metadado sobre a distribuição existente e não cria obrigações adicionais.
- Os valores são informados individualmente por fatura, sem rateio igualitário; a soma deve corresponder exatamente ao saldo inicial declarado.
- Na interface, a classificação de cada mês usa a data atual e o dia de fecho do cartão. Quando o utilizador seleciona uma fatura fechada e informa um valor, a confirmação é obrigatória: se confirmar que o valor continua por pagar, a linha é elegível; se indicar que já foi pago, a linha é removida da distribuição. O valor pago nunca é enviado no payload.
- A confirmação é um diálogo bloqueante, renderizado sobre o formulário; não pode ser ignorada por clique no fundo nem por Escape. A confirmação só é solicitada quando existe um valor positivo numa fatura fechada. Faturas abertas não exigem esta confirmação.

- A dívida é representada por uma única operação `CARD_OPENING_BALANCE` e por obrigações efetivas (`financial_entries` com efeito `DECREASE`) nas faturas indicadas. Não cria despesa operacional nem lançamento numa conta bancária.
- As faturas intermédias entre o primeiro e o último mês distribuído também são criadas, mesmo quando não recebem valor inicial, preservando a sequência mensal.
- A criação é atómica: qualquer erro reverte cartão, faturas, operação e distribuições. O utilizador autenticado é sempre o proprietário do cartão e das faturas.
- Erros de regra financeira são devolvidos como `422 Unprocessable Entity` no campo `financial`.
- `reconstructions` é opcional. O utilizador pode não reconstruir nenhuma fatura, reconstruir uma ou várias e adicionar várias compras por fatura. A reconstrução nunca é requisito para concluir o cadastro.
- Cada reconstrução referencia o `invoice_month` em que está a prestação atual, que deve existir em `distributions`; o backend deriva o mês da primeira prestação a partir da posição atual e resolve os ciclos seguintes.
- `current_amount` representa apenas o montante ainda em dívida da prestação na fatura selecionada. O total das compras identificadas nessa fatura não pode exceder a distribuição declarada.
- `schedule` guarda o calendário completo da compra; a soma deve ser igual a `purchase_amount`. Prestações anteriores à prestação atual são históricas e não criam obrigações. A prestação atual e cada prestação futura são associadas à fatura correspondente através de `card_opening_balance_reconstruction_installments`. Cada prestação futura exige uma distribuição para a respetiva fatura e a soma reconstruída por fatura não pode ultrapassar o valor distribuído. A reconstrução não cria `financial_entries` adicionais. Na interface compacta, cada fatura apresenta apenas o valor da sua prestação e a posição no plano (por exemplo, `3/6`).
- A reconstrução é metadado de proveniência sobre a obrigação agregada existente: não cria uma segunda operação nem uma segunda obrigação. O read model `GET /api/invoices` e as faturas devolvidas em `GET /api/cards` expõem `opening_balance_reconstructions`.
- As distribuições por fatura são a fonte financeira da dívida inicial, incluindo ciclos futuros. A reconstrução identifica a composição dessas distribuições e não pode criar obrigações adicionais nem duplicar valores já distribuídos. A associação detalhada das prestações reconstruídas aos ciclos futuros deve ser validada contra os valores distribuídos em cada ciclo.


O endpoint legado `POST /api/cards/{card}/opening-balance` permanece disponível para cartões existentes, mas também exige distribuição integral exata.
A interface de detalhes do cartão disponibiliza este endpoint quando o cartão foi criado sem saldo inicial. Só pode existir um saldo inicial por cartão; a operação não recria o cartão nem os seus ciclos.


## Gestão do cartão, correções do saldo inicial e reconstruções

### Editar dados do cartão

PATCH /api/cards/{card}

Payload:

~~~json
{
  "name": "Cartão principal",
  "credit_limit": "2500.00",
  "closing_day": 20,
  "due_day": 5
}
~~~

- O formulário de edição reutiliza os campos de criação e permite ajustar o saldo inicial, a distribuição pelas faturas e as reconstruções já registadas, preservando pagamentos e mínimos protegidos.
- A reconstrução usa o mesmo formulário partilhado no editor do cartão e na ação «Identificar valor» da fatura; no editor, as alterações ficam em rascunho até guardar o cartão.
- O limite pode ficar abaixo da dívida utilizada. Nesse caso, available_amount é zero e over_limit_amount expõe o excesso; a dívida não é reduzida.
- Alterar `due_day` recalcula o vencimento da fatura em curso quando ainda existe saldo por pagar e os vencimentos das faturas futuras. Vencimentos históricos são preservados.
- Alterar `closing_day` é permitido mesmo depois de existir atividade financeira. O ciclo em curso e os ciclos históricos preservam os períodos originais; o novo dia aplica-se aos ciclos seguintes, a partir do dia posterior ao fecho do ciclo em curso.
- As faturas futuras mantêm os mesmos IDs e as associações financeiras existentes. O backend recalcula os períodos e vencimentos sem mover lançamentos entre faturas. Se não existir fatura futura, cria o primeiro ciclo com o novo calendário.
- A alteração é transacional e respeita o proprietário do cartão.
- A operação é transacional e respeita o proprietário do cartão.

### Corrigir o saldo inicial e redistribuir

PATCH /api/cards/{card}/opening-balance

Payload:

~~~json
{
  "declared_amount": "120.00",
  "distributions": [
    { "invoice_id": 42, "amount": "70.00" },
    { "invoice_id": 43, "amount": "50.00" }
  ]
}
~~~

- declared_amount representa o total atual pretendido; a soma dos valores enviados deve corresponder exatamente a esse total.
- A edição atua apenas sobre as faturas incluídas na distribuição original. Não cria faturas históricas nem altera a identidade dos ciclos.
- As distribuições e a operação original são imutáveis. A diferença é registada por operações CARD_OPENING_BALANCE_ADJUSTMENT, ligadas à operação original por source_operation_id.
- Uma redistribuição entre faturas cria uma redução na origem (financial_entries.effect = INCREASE) e um aumento no destino (effect = DECREASE), ligados por opening_balance_adjustments.
- Uma correção do total cria o efeito de aumento ou redução necessário, sem alterar a operação original.
- Pagamentos líquidos e prestações reconstruídas são protegidos: a nova distribuição não pode ficar abaixo de qualquer um desses valores. Faturas totalmente pagas não podem ser alteradas.
- A soma das distribuições efetivas é devolvida como opening_balance.current_amount; cada distribuição inclui amount original e current_amount efetivo.
- A resposta de erro de regra financeira é 422, no campo financial.

### Criar reconstrução depois do registo

POST /api/cards/{card}/opening-balance/reconstructions

Payload:

~~~json
{
  "invoice_id": 42,
  "items": [
    {
      "description": "Telemóvel",
      "purchase_amount": "240.00",
      "installments_count": 4,
      "current_installment_number": 2,
      "current_amount": "60.00",
      "schedule": [
        { "number": 1, "amount": "60.00" },
        { "number": 2, "amount": "60.00" },
        { "number": 3, "amount": "60.00" },
        { "number": 4, "amount": "60.00" }
      ]
    }
  ]
}
~~~

- A criação adiciona uma identificação à parte do saldo ainda não identificada, sem criar operação ou obrigação financeira adicional.
- O valor da prestação atual não pode exceder o saldo residual da fatura.
- Cada prestação futura exige distribuição efetiva suficiente na fatura correspondente.
- A soma das identificações por fatura não pode ultrapassar a distribuição efetiva, incluindo correções já registadas.
- A operação é atómica e mantém o isolamento por utilizador.

### Leitura dos saldos por identificar

GET /api/cards e GET /api/invoices incluem opening_balance_summary por fatura:

~~~json
{
  "distributed_amount": "100.0000",
  "identified_amount": "80.0000",
  "unidentified_amount": "20.0000"
}
~~~

unidentified_amount é calculado no backend a partir da distribuição efetiva menos as prestações reconstruídas. Não é persistido nem inferido a partir da página de movimentos carregada pelo frontend.

## Leitura de saldo de contas (read model)

`GET /api/accounts` devolve as contas do utilizador e os campos derivados:
- `current_balance`: saldo efetivo da conta, reconstruído a partir de lançamentos `REALIZED` válidos até ao fim do dia local; pendentes não alteram este valor.
- `meta.total_current_balance`: soma dos saldos calculáveis devolvidos.
- `meta.balance_available`: `true` apenas quando todos os saldos abrangidos são válidos; quando `false`, o cliente não deve apresentar um total parcial como saldo disponível.

A leitura é fornecida pelo serviço comum `AccountBalanceService`. O saldo do Dashboard usa as contas ativas; a Rota Financeira usa o mesmo cálculo restringido às contas ativas BANK/CASH/WALLET. Cartões de crédito não integram o saldo de caixa. A Rota acrescenta separadamente os efeitos pendentes na projeção; não os grava nem os inclui no saldo efetivo.

Este contrato documenta a resposta implementada; não autoriza cache persistente de saldo nem mutação direta de saldos nas contas.

## Entidades — operações base

### Conta financeira

`financial_accounts` mantém `user_id`, `name`, `account_type` e `status`. Os tipos mínimos são `BANK`, `CASH` e `WALLET`. Apenas contas `ACTIVE` podem receber novos efeitos.

### Categoria

`categories` mantém `user_id`, `name`, `nature`, `classification`, `is_system` e `status`. A natureza é `EXPENSE` ou `INCOME`; uma operação só pode usar categoria da mesma natureza. A classificação é `FIXED` ou `VARIABLE` e pertence à categoria, nunca à operação ou à recorrência.

- `classification` é obrigatória na criação de categorias personalizadas.
- `classification = null` é aceite apenas para categorias legadas existentes, até serem classificadas pelo utilizador. Não inferir classificação a partir do nome, recorrência ou histórico.
- `is_system` e `system_key` são definidos pelo servidor e identificam a origem/identidade estável das categorias padrão; não impedem a gestão pelo utilizador.
- `GET /api/categories` devolve categorias ativas e inclui contagens de referências em operações, programações/ocorrências de recorrência e planos de prestações (`operations_count`, `recurrence_schedules_count`, `recurrence_occurrences_count`, `installment_plans_count`).
- `PATCH /api/categories/{category}` permite alterar `name` e/ou `classification` apenas quando a categoria não tem qualquer referência financeira. Categorias utilizadas respondem com HTTP 409.
- `DELETE /api/categories/{category}` elimina categorias sem utilização. Se houver referências, arquiva a categoria e preserva o histórico. Categorias padrão eliminadas sem utilização mantêm um registo interno `DELETED` para não serem recriadas no próximo início de sessão.
- `GET /api/categories?include_archived=true` inclui categorias ativas e arquivadas para gestão; por omissão devolve apenas as ativas. Categorias `DELETED` não são expostas.
- A classificação não altera, por si só, a fórmula nem os valores de projeção da Rota Financeira.
- No registo e no início de sessão, o servidor provisiona idempotentemente 13 categorias padrão: oito despesas e cinco receitas. As categorias padrão já provisionadas não são recriadas quando renomeadas, arquivadas ou eliminadas.

A unicidade é por utilizador, nome e natureza.

### Operação base

Uma operação de despesa ou receita mantém:

- `operation_type`: `EXPENSE` ou `INCOME`;
- `amount`: positivo e persistido em `DECIMAL(19,4)`;
- `account_id`: destino da operação quando `REALIZED`; omitido/nulo enquanto `PENDING`. Nesta Fase 1, a realização de gasto/ganho comum exige uma conta ativa. Cartão/fatura e outros destinos só podem ser usados quando existir contrato próprio para o fluxo;
- `planned_account_id`: referência opcional de conta prevista, permitida apenas em gasto `PENDING`; nunca cria lançamento nem altera saldo. A conta efetiva continua em `account_id` após confirmação;
- `transaction_at`: data do gasto/compra, distinta de `planned_at` (data prevista) e `effective_at` (data de liquidação/realização);
- `category_id`: categoria da mesma natureza e utilizador;
- `description`: opcional, até 500 caracteres;
- `state`: `REALIZED` ou `PENDING` nesta fase;
- `effective_at` para operações realizadas;
- `planned_at` para operações pendentes;
- `idempotency_key` opcional, única por utilizador quando informada.

Uma operação `REALIZED` cria exatamente um `financial_entry` dirigido à conta. Despesa usa efeito `DECREASE`; receita usa `INCREASE`. Uma operação `PENDING` não tem destino financeiro associado, não apresenta nem exige conta/cartão/fatura e não cria lançamento efetivo. A confirmação como realizado exige fornecer e validar uma conta ativa antes de criar o lançamento, uma única vez. Na Fase 1, este contrato cobre apenas operações comuns por conta; cartão/fatura ou outros destinos exigem contrato específico.

## Endpoints — operações base

Todos exigem Sanctum e isolamento pelo utilizador autenticado:

- `GET /api/accounts`
- `POST /api/accounts` com `name` e `account_type`
- `GET /api/categories?nature=EXPENSE|INCOME`
- `POST /api/categories` com `name` e `nature`
- `POST /api/expenses`
- `POST /api/incomes`
- `PATCH /api/operations/{operation}` edita apenas os dados do gasto/rendimento comum; não deve ser usado para confirmar ou reverter pagamento.\n- `POST /api/operations/{operation}/confirm` confirma um movimento pendente.\n- `POST /api/operations/{operation}/reverse-payment` reverte o lançamento efetivo de um gasto/rendimento simples e cria a substituição pendente.

O payload de criação de despesa/receita contém `amount`, `category_id`, `state`, `effective_at` ou `planned_at`, e opcionalmente `description`, `idempotency_key`, `transaction_at` e `planned_account_id`. `account_id` é omitido/nulo para `PENDING` e obrigatório para `REALIZED`. `planned_account_id` só é permitido em gasto pendente, deve pertencer ao utilizador e estar ativo, e não é destino efetivo. O endpoint de confirmação recebe `account_id` e `effective_at`, valida a conta ativa e cria o lançamento uma única vez, preservando `planned_account_id` e `transaction_at`. O PATCH de edição aceita dados editáveis do movimento (valor, categoria, descrição, data prevista/conta prevista quando pendente e data de origem `transaction_at` quando aplicável). Por compatibilidade, clientes anteriores podem continuar a enviar `state`, `account_id` e `effective_at` como fotografia do estado atual; o domínio só aceita esses valores se forem exatamente iguais aos já persistidos e nunca os atualiza. O frontend novo não os envia. Qualquer tentativa de mudar estado, conta efetiva ou data efetiva é rejeitada; pagamento/recebimento e reversão usam exclusivamente os endpoints próprios. O serviço de domínio reforça a mesma regra: movimentos pendentes permanecem pendentes; em movimentos realizados, o valor também é imutável. Pagamento/recebimento e reversão usam exclusivamente os endpoints próprios. Cartões/faturas não estão cobertos por este contrato comum.

## Reversão de pagamento de despesa/receita simples

`POST /api/operations/{operation}/reverse-payment` exige autenticação Sanctum, propriedade do movimento e payload `{ "idempotency_key": "..." }`. Só aceita operações `EXPENSE` ou `INCOME` em `REALIZED`, sem plano de prestações nem ocorrência recorrente, com exatamente um lançamento financeiro efetivo. A chave é idempotente e fica vinculada ao ID da operação original.

Em sucesso, a operação original passa a `SUPERSEDED` e o seu lançamento passa a `CANCELLED`. O endpoint cria uma nova operação `PENDING` com os dados do movimento original, `source_operation_id` apontado à origem, sem `account_id`, sem `effective_at` e sem `financial_entry`. A data prevista é recuperada da operação original (ou da data efetiva quando não existia previsão). Não é criado um lançamento compensatório: o efeito de caixa original é invalidado e a obrigação volta à Rota como pendente. Tentativas incompatíveis devolvem erro de validação sem alterar o movimento.

Prestações por conta usam `POST /api/installments/{installment}/reverse-payment`; pagamentos de fatura usam o contrato compensatório próprio. Estes fluxos não podem ser confundidos.

## Limites desta fase

O contrato base não implementa eliminação destrutiva nem gestão de cartões/faturas. Transferências, recorrências e pagamentos especializados mantêm os respetivos contratos próprios.

---

> Fase 2 autorizada em 2026-11-24.

Uma transferência é uma única `operation` de tipo `TRANSFER` com exatamente duas `transfer_legs`: uma `OUT` e uma `IN`. Ambas têm o mesmo valor, contas diferentes e pertencem ao mesmo utilizador.

Cada perna mantém `account_id`, `direction`, `amount`, `state`, `planned_at` e `effective_at`. Os estados permitidos são `PENDING`, `REALIZED` e `CANCELLED`; nesta fase, a criação aceita `PENDING` ou `REALIZED` e a confirmação transforma uma perna pendente em realizada. Uma perna realizada cria exatamente um `financial_entry`: `OUT` usa `DECREASE`, `IN` usa `INCREASE`. Pernas pendentes não criam efeitos.

O estado da operação é derivado das duas pernas: ambas pendentes resultam em `PENDING`, ambas realizadas em `REALIZED`, ambas canceladas em `CANCELLED` e qualquer combinação intermédia em `PARTIAL`. Transferências parciais não são convertidas em receita ou despesa.

## Endpoints — transferências

- `POST /api/transfers` cria a operação e as duas pernas.
- `POST /api/transfers/{operation}/cancel` cancela uma transferência integralmente realizada, preservando a operação, as pernas e os lançamentos em estado `CANCELLED`.
- `POST /api/operations/{operation}/transfer-legs/{leg}/confirm` confirma uma perna pendente.

O payload de criação contém `amount`, opcionalmente `description` e `idempotency_key`, e `legs.out`/`legs.in` com `account_id`, `state` e a data correspondente. A criação é atómica e adquire os locks das contas por ordem crescente de ID para reduzir deadlocks concorrentes.

O sistema rejeita a mesma conta nas duas pernas, contas de outro utilizador, contas inativas, estados sem a data correspondente e valores não positivos. O cancelamento é idempotente para uma transferência já cancelada; valida a correspondência das duas pernas com os lançamentos realizados e bloqueia a reversão se o saldo atual da conta de destino for inferior ao valor a retirar. A repetição da mesma chave de idempotência devolve a operação original.\n\nA edição de transferência é atómica: a operação anterior passa a `SUPERSEDED`, as pernas anteriores passam a `CANCELLED` e os lançamentos realizados anteriores a `CANCELLED`; a nova transferência é criada com `source_operation_id` apontando para a origem. A API de leitura omite a operação substituída. Antes da correção, o serviço valida a correspondência de cada perna realizada com um lançamento realizado da mesma conta, direção/efeito e valor; lançamentos extra ou divergências bloqueiam a edição sem alterações parciais. Datas efetivas de pernas realizadas não podem ser futuras.

---

> Fase 3 autorizada em 2026-11-24.

## Entidades — recorrências

`recurrence_schedules` representa a programação. Mantém utilizador, natureza (`EXPENSE` ou `INCOME`), valor `DECIMAL(19,4)`, conta/destino opcional enquanto as ocorrências forem pendentes, categoria, descrição, periodicidade, primeira ocorrência, estado, data de fim opcional e chave de idempotência. Não exigir nem apresentar conta/cartão/meio de liquidação para ocorrências pendentes; o destino é recolhido na confirmação/materialização como realizado.

As periodicidades mínimas são `DAILY`, `WEEKLY` e `MONTHLY`. Não são suportados calendários complexos, dias úteis ou exceções nesta fase. Os estados da programação são `ACTIVE`, `PAUSED` e `ENDED`; apenas `ACTIVE` gera novas ocorrências.

`recurrence_occurrences` representa cada ocorrência individual. Mantém data prevista, valor, destino financeiro opcional enquanto `PENDING`, categoria, descrição resolvida, estado, operação materializada opcional e data efetiva. Uma ocorrência realizada exige destino válido; a materialização deve receber esse destino quando não estiver definido. Os estados mínimos são `PENDING`, `REALIZED` e `CANCELLED`.

Existe uma unicidade por programação e data prevista. Uma ocorrência pode referenciar no máximo uma operação, protegida por unicidade na coluna `operation_id`.

## Geração

A criação de uma programação cria a primeira ocorrência. A geração adicional é feita com uma data limite explícita através de `POST /api/recurrences/{schedule}/generate`. A geração é idempotente, incremental e não duplica ocorrências: começa após a última ocorrência já gerada, respeita a data final da programação e rejeita limites além do horizonte máximo de 24 meses a partir do mês atual. O endpoint GET de listagem/leitura é puro e nunca cria ocorrências.

Ocorrências `PENDING` não têm destino financeiro e não criam `financial_entries`. A materialização/confirmacão como realizada é explícita, exige destino válido (conta ativa nesta Fase 1) e reutiliza o serviço de despesas/receitas existente, numa transação. A chave `recurrence-occurrence-{id}` impede a criação de duas operações para a mesma ocorrência.

## Alterações e cancelamento

`PATCH /api/recurrence-occurrences/{occurrence}` altera apenas uma ocorrência pendente futura, incluindo valor, categoria, descrição e data prevista. A nova data não pode colidir com outra ocorrência da mesma programação.

`PATCH /api/recurrence-occurrences/{occurrence}/and-following` atualiza a programação e a ocorrência selecionada, bem como todas as ocorrências seguintes que ainda estejam `PENDING`. Aceita `scheduled_at` como nova data de referência; as datas pendentes seguintes são recalculadas segundo a frequência original (diária, semanal ou mensal), preservando horário e fim da programação. Ocorrências anteriores, `REALIZED` e `CANCELLED` são preservadas. A geração posterior continua a partir da nova referência; colisões e alterações que quebrem a ordem cronológica são rejeitadas.

`POST /api/recurrence-occurrences/{occurrence}/cancel` cancela apenas a ocorrência selecionada e não a programação inteira.

`POST /api/recurrence-occurrences/{occurrence}/cancel-and-following` cancela a ocorrência selecionada e todas as ocorrências futuras pendentes, ajusta `end_at` da programação para imediatamente antes da data selecionada e preserva ocorrências anteriores, realizadas e canceladas.

Ocorrências realizadas ou passadas não podem ser reescritas. Todas as operações exigem Sanctum e respeitam o isolamento por utilizador.

## Payloads de recorrência — destino na materialização

`POST /api/recurrences` cria uma programação pendente e não recebe `account_id`; as ocorrências geradas também ficam sem destino e sem lançamentos financeiros. `POST /api/recurrence-occurrences/{occurrence}/materialize` recebe `account_id` e `effective_at`; a conta é validada como pertencente ao utilizador e ativa antes de criar a operação realizada e o lançamento. O destino é gravado na ocorrência realizada para manter o histórico. As alterações de ocorrência pendente não permitem atribuir conta.

## Endpoints — recorrências

- `POST /api/recurrences`
- `GET /api/recurrences`
- `POST /api/recurrences/{schedule}/generate`
- `GET /api/recurrences/{schedule}/occurrences` (somente leitura; não aceita parâmetro que provoque geração)
- `POST /api/recurrence-occurrences/{occurrence}/materialize`
- `PATCH /api/recurrence-occurrences/{occurrence}`
- `PATCH /api/recurrence-occurrences/{occurrence}/and-following`
- `POST /api/recurrence-occurrences/{occurrence}/cancel`
- `POST /api/recurrence-occurrences/{occurrence}/cancel-and-following`

## Formulário de gasto — contratos de escrita (atualizado 2026-12-07)

Esta secção consolida os contratos de escrita aprovados. Conta/Imediato e Conta/Data futura usam os fluxos existentes; prestações por Conta e compras de Cartão seguem os contratos específicos abaixo. As regras financeiras e os read models documentados continuam a ser a fonte de verdade.

### Conta — imediato
- Criar gasto realizado com conta efetiva e data efetiva.
- A conta é uma conta ativa do utilizador; o pagamento e o reconhecimento da despesa são atómicos e idempotentes.

### Conta — data futura
- Criar gasto pendente com `planned_account_id` (conta ativa) e `due_at`.
- Não enviar `account_id` como destino efetivo; não criar `financial_entries` realizados nem alterar saldo atual.
- A leitura deve devolver conta prevista e data prevista para formulário, Movimentos e Rota Financeira.
- A confirmação posterior como pago recebe conta efetiva e `effective_at`, cria o lançamento e preserva a previsão/histórico conforme regras de auditoria.

### Conta — prestações por conta (implementado na PR #29)
- Criar plano por POST /api/installment-plans com total, quantidade, categoria e primeiro vencimento; não existe conta prevista obrigatória no plano.
- Opcionalmente, criar a primeira prestação já paga com account_id e paid_at. A criação do plano e o pagamento inicial são transacionais e idempotentes.
- Cada prestação tem uma operação EXPENSE individual, com valor próprio e estado pendente/realizado.
- Pagamentos posteriores usam POST /api/installments/{installment}/pay e escolhem a conta efetiva em cada pagamento.
- Reversões usam POST /api/installments/{installment}/reverse-payment.
- Alterações do plano usam PATCH /api/installment-plans/{plan}; recalculam todas e apenas as prestações PENDING, incluindo as vencidas ainda não pagas. As prestações PAID e os lançamentos efetivos são imutáveis; as CANCELLED permanecem no histórico e não entram no total atual. Cada alteração fica em installment_plan_changes e installment_plan_change_items.
- A leitura expõe estado e vencimento por prestação; Movimentos gere o fluxo no detalhe da operação, sem página própria.
- O endpoint de detalhe `GET /api/installment-plans/{plan}` devolve apenas agregados por estado, sem carregar a coleção de prestações. Os endpoints de escrita mantêm o formato de resposta anterior (plano com relações carregadas) para compatibilidade com os consumidores existentes.

### Cartão — compra única/parcelada (implementado na PR #22)
- `POST /api/purchases` recebe `card_id`, `amount` (valor em euros com precisão de cêntimos), `purchased_at` (`Y-m-d`), `installments_count` (inteiro positivo), `category_id`, e opcionalmente `description`, `notes` e `idempotency_key`.
- O cliente não envia `allocations`, `invoice_id`, vencimentos nem valores individuais das prestações. O backend valida cartão ativo, categoria ativa de despesa e propriedade do utilizador, calcula o ciclo e cria as faturas necessárias.
- O dia de fecho é inclusivo: compra no dia de fecho entra na fatura desse ciclo; compra no dia seguinte entra no ciclo seguinte.
- A primeira prestação é atribuída ao ciclo calculado pela data da compra; cada prestação seguinte usa o ciclo mensal seguinte. Dia de fecho/vencimento inexistente no mês é ajustado para o último dia desse mês.
- O vencimento é a próxima ocorrência do dia de vencimento estritamente posterior ao fecho. Sem ajuste de fim de semana/feriado.
- `installments_count = 1` representa compra única. O cálculo é feito em cêntimos inteiros; o resto é distribuído deterministicamente pelas primeiras prestações e a soma é exatamente igual ao valor original. Valores com fração de cêntimo e prestações de valor zero são rejeitados. O total é persistido no núcleo financeiro `DECIMAL(19,4)`.
- Não existe limite fixo comercial nem limite operacional arbitrário de quantidade. O backend calcula e persiste as alocações incrementalmente, dentro da transação, sem materializar um array de todas as prestações. Cada prestação deve ser positiva em cêntimos; por isso, a quantidade não pode exceder o total em cêntimos. A leitura/detalhe usa paginação e os recursos de execução/armazenamento continuam sujeitos aos limites naturais da plataforma.
- A compra e todas as alocações/lançamentos de obrigação são atómicos. Não criam lançamento de caixa nem liquidam a fatura.
- O modelo já admite `PURCHASE_REFUND` e `PURCHASE_REVERSAL` ligados à compra original por `source_operation_id`; lançamentos `INCREASE` na fatura reduzem a obrigação e são abatidos às despesas, não classificados como rendimento.
- `POST /api/purchases/{purchase}/cancel` regista cancelamento integral de uma compra ainda não liquidada. Requer autenticação e chave de idempotência recomendada; devolve a operação compensatória `PURCHASE_REVERSAL` com `source_operation_id` para a compra original.
- O cancelamento simples só é permitido quando todas as faturas envolvidas estão `OPEN` ou `PLANNED`, com período ainda não encerrado, e nenhuma prestação tem pagamento alocado. A transação cria um lançamento `INCREASE` por alocação original, na mesma fatura, com o mesmo `purchase_allocation_id`; não cria movimento de caixa nem rendimento. A compra e os lançamentos originais permanecem imutáveis.
- O mesmo pedido idempotente devolve a reversão já criada; chave reutilizada com outro pedido é rejeitada. Uma compra só pode ter um cancelamento integral.
- Faturas fechadas, compras parcialmente devolvidas e compras com qualquer pagamento alocado são rejeitadas neste endpoint; exigem o fluxo avançado de crédito/reembolso, que deve preservar pagamentos históricos e encaminhar o crédito conforme a obrigação atual.
- A mesma chave de idempotência e payload devolve a operação original; reutilizar a chave com payload diferente é rejeitado.

### Cancelamento integral de compra antes da liquidação (PR #27)
`POST /api/purchases/{purchase}/cancel`

Body:
- `idempotency_key`: string opcional (máximo 191 caracteres); recomendada para evitar duplicação em retries.

Comportamento:
- Isolar compra, utilizador, prestações, faturas e lançamentos dentro de uma transação; serializar por utilizador e bloquear as entidades financeiras relevantes.
- Aceitar apenas operação original `PURCHASE` realizada, com alocações e lançamentos válidos que totalizem exatamente o valor original.
- Todas as faturas precisam estar `OPEN` ou `PLANNED`, com `period_end` igual ou posterior à data atual; nenhuma prestação pode ter alocação de pagamento.
- Criar uma operação `PURCHASE_REVERSAL` realizada, com `source_operation_id` apontando à compra original e hash de payload para idempotência.
- Criar lançamento compensatório `INCREASE` em cada fatura, associado à alocação original. O read model da fatura reduz a obrigação; a conta e a caixa não são alteradas.
- Não alterar nem apagar a compra original, as alocações ou os lançamentos originais. Uma segunda reversão integral é rejeitada.

Respostas e erros:
- `201`: operação compensatória e lançamentos associados.
- `422`: compra inválida, fatura fechada/vencida, pagamento alocado, total inconsistente ou chave idempotente incompatível.
- `403`: compra pertencente a outro utilizador.

Fora deste endpoint: devolução parcial, crédito de fatura fechada/paga, reembolso em conta e reversão de pagamentos. Esses casos exigem contratos e alocações próprias; não devem ser representados como cancelamento simples.

### UI de cancelamento — PR #27

- Em Movimentos, o menu contextual de uma compra de cartão realizada apresenta «Cancelar compra» quando `has_purchase_reversal=false`.
- `GET /api/operations/page` devolve `has_purchase_reversal` como boolean, calculado no backend com `withExists` a partir de operações `PURCHASE_REVERSAL` relacionadas por `source_operation_id`. O read model evita voltar a apresentar a ação para uma compra já cancelada, independentemente do mês de prestação.
- A UI envia `POST /api/purchases/{purchase}/cancel` com `idempotency_key`; não envia valores de crédito, invoice IDs nem efeitos financeiros calculados no cliente.
- A confirmação é integral; comunica que a compra original permanece no histórico e que não há reembolso para a conta. A elegibilidade é validada exclusivamente pelo backend.
- Em sucesso, o frontend atualiza os read models já existentes de Movimentos, Dashboard, Cartões/Faturas e Rota. Em 422 apresenta uma mensagem de regra de negócio; 403/404 são tratados sem expor stack traces.
- O modal usa o container responsivo existente e tokens do Design System; suportar tema claro/escuro e larguras mobile/tablet/desktop, sem overflow horizontal.

### Consulta paginada de prestações (implementado na PR #22)
- `GET /api/installments?card_id=&invoice_id=&purchase_operation_id=&page=&per_page=` lista alocações de prestações; os filtros de cartão e fatura são opcionais e limitados ao utilizador autenticado.
- Paginação server-side por `page`/`per_page`; `per_page` default 25, máximo 100.
- Ordenação determinística por vencimento da fatura e ID da alocação.
- Eager loading de operação/categoria e fatura/cartão; sem consultas N+1.
- `meta.total_amount` e `meta.total_items` são agregados sobre todos os resultados filtrados, independentemente da página. A paginação nunca limita os totais financeiros.

### Erros e validação
- Rejeitar conta/cartão de outro utilizador ou inativo, modalidade incompatível com método, número de prestações inválido, datas impossíveis e payload com destino previsto confundido com destino efetivo.
- Respostas de leitura devem permitir distinguir explicitamente `planned_account` de `effective_account`/lançamento, e `transaction_at`, `due_at` e `effective_at`.
- A compra por cartão é reconhecida como operação única em Movimentos; cada prestação é uma alocação de obrigação à fatura correspondente. Pagamentos continuam separados e são tratados no contrato de liquidação de faturas. A consulta de prestações deve usar o endpoint paginado; totais financeiros nunca são calculados no cliente a partir da página visível.

---


## Extensões dos formulários de gastos e ganhos (interface implementada; implementação parcial)

### Estado de implementação verificado em 2026-11-28
- `POST /expenses` e `POST /incomes` já suportam criação base `REALIZED` ou `PENDING`; operação pendente exige `planned_at`, não aceita `account_id` e não cria lançamento realizado. Cobertura em `BasicOperationsApiTest`.
- O formulário web integra gasto imediato e rendimento pendente/recebido. Nesta branch, gasto por conta em data futura também passa a enviar `planned_account_id` e `transaction_at`; a migration, validação de conta prevista e read model foram acrescentados. `account_id` efetivo permanece nulo até confirmação.
- Prestações, compras de cartão e persistência de notas continuam pendentes conforme a especificação abaixo; a interface mostra bloqueio explícito.
- Dados de QA são preparados por `DatabaseSeeder` → `QaFinancialDataSeeder`. Os casos `qa:pending:confirm-expense` e `qa:pending:confirm-income` são operações pendentes sem `account_id` e sem `financial_entries`; o seeder usa somente chaves idempotentes QA, não reutiliza movimentos comuns por descrição e, ao reexecutar, limpa apenas efeitos das fixtures pendentes para as repor. Teste de regressão verifica criação e reset.


Esta secção separa o que já foi implementado do que permanece pendente para tornar funcionais todas as opções desenhadas no formulário.

### 1. Gasto por Conta — imediato
- Reutilizar o contrato existente de `POST /expenses` com `state=REALIZED`, `account_id` e `effective_at`.
- Conta ativa e pertencente ao utilizador; criação da operação e lançamento na mesma transação.
- O formulário não deve enviar uma conta prevista neste caso.

### 2. Gasto por Conta — data futura — implementado nesta branch
- `POST /expenses` aceita `planned_account_id`, `planned_at` e `transaction_at` com `state=PENDING`.
- `planned_account_id` é uma FK para conta ativa do mesmo utilizador e referência de previsão, não destino efetivo: não cria `financial_entries` realizados nem altera saldo.
- `account_id`/lançamento efetivo permanece ausente até confirmação do pagamento.
- `transaction_at` guarda a data do gasto separada de `planned_at` (vencimento previsto) e `effective_at` (pagamento real).
- O endpoint de leitura de operações devolve `planned_account` carregada; o frontend mostra essa conta no movimento pendente.
- A confirmação futura recebe conta efetiva e `effective_at`; não deve inferir conta efetiva a partir da prevista.

### 3. Gasto por Conta — prestações
Contrato proposto para criação atómica:
- Dados do gasto: descrição, valor total, categoria, data do gasto e notas opcionais.
- Plano: `planned_account_id`, `installments_count` (2–120) e `first_due_at`.
- Pagamento inicial opcional: `first_installment_payment.account_id` e `first_installment_payment.effective_at`.
- Backend calcula prestações em aritmética decimal ARC-003, atribui o resíduo de arredondamento de forma determinística e cria calendário/obrigações.
- Se primeira prestação paga, liquida exatamente essa prestação, cria o efeito realizado na conta escolhida e reduz a obrigação; não cria uma segunda despesa.
- A conta efetiva inicial pode diferir da conta prevista do plano.
- Plano, prestações, operação original e pagamento inicial devem ser atómicos e idempotentes. Repetir a mesma chave não pode gerar novas prestações ou lançamentos.
- Read model expõe estado, valor, vencimento, valor pago/em aberto e relação com a operação original.

### 4. Compra de Cartão — única ou parcelada
- Alterar o contrato atual de `POST /purchases`, que hoje exige alocações de fatura fornecidas pelo cliente.
- Novo input de domínio: `card_id`, `purchased_at`, valor total, descrição/categoria/notas e `installments_count` (1 para compra única; >1 para parcelada), mais chave de idempotência.
- Backend valida cartão ativo/do utilizador, determina ciclo de cada prestação e calcula as alocações para faturas; não exigir `invoice_id`, vencimentos ou montantes de alocação manuais ao utilizador.
- Persistir compra e alocações numa transação; devolve a distribuição calculada para informação.
- Não aceitar `first_installment_paid` neste formulário. Liquidação de fatura é comando separado com conta e data efetiva.
- Compra reconhecida uma vez em Movimentos; Rota Financeira projeta o total de cada fatura uma única vez, sem projetar simultaneamente compras individuais dessa fatura.

### Estado do contrato de compra de cartão — próxima entrega da Fase 2 (2026-11-30)

**Estado: especificação a fechar; não implementar até aprovação explícita das regras de ciclo.** Os requisitos de domínio acima são a base existente, não um contrato de API já implementado.

Decisões/requisitos a fechar na especificação:
- A compra é criada com cartão, data de compra, valor total, descrição/categoria/notas e quantidade de prestações; a compra única usa `installments_count=1`.
- O backend determina as faturas de destino de cada prestação usando o ciclo/configuração do cartão. O cliente não escolhe manualmente fatura, vencimento nem valor de alocação.
- A compra e todas as alocações são persistidas atomicamente e com idempotência. A distribuição decimal segue ARC-003; a soma das prestações deve corresponder exatamente ao total, com resíduo de arredondamento atribuído de forma determinística.
- A compra aparece uma vez em Movimentos. A Rota projeta apenas o total em aberto de cada fatura na respetiva data, sem duplicar a compra individual.
- Liquidação de fatura é um fluxo separado da criação da compra, com conta efetiva e data de pagamento; não aceitar `first_installment_paid` no formulário da compra.

**Decisão bloqueante — compra no dia de fecho:** a regra de alto nível aprovada diz que a compra segue o ciclo do cartão e a fatura efetivamente atribuída pelo sistema, mas falta um critério de fronteira testável para uma compra cuja data coincide com o dia de fecho. Definir, antes da implementação, se a data de fecho é inclusiva/exclusiva para o ciclo que encerra e qual a referência de data/timezone usada. Não inferir a regra no frontend nem permitir que o cliente envie `invoice_id` para contornar o cálculo.

Casos mínimos de aceitação para a decisão:
- Compra no dia anterior, no dia e no dia seguinte ao fecho.
- Compra no último dia do mês, fevereiro/ano bissexto e ciclos que atravessam o ano.
- Compra parcelada que atravessa vários ciclos, verificando fatura e vencimento de cada prestação.
- Repetição idempotente do pedido, sem compra/alocação duplicada.
- Soma exata das prestações e invariantes de Movimentos, Cartões/Faturas, Contas e Rota.

### 5. Notas e ganhos
- Adicionar campo opcional `notes` ao contrato de gasto e rendimento e persistir no modelo/read model, com limite validado e sanitização adequada.
- Ganhos mantêm o fluxo atual: pendente sem conta efetiva; recebido exige conta + `effective_at`. Não adicionar método Conta/Cartão.
- Confirmar `planned_at` para rendimento pendente e `effective_at` para recebido; expor sem confundir as duas datas.

### 6. Integridade e testes obrigatórios
- Autorizar todas as referências por utilizador e estado ativo.
- Rejeitar quantidade inválida, datas incompatíveis, plano sem conta prevista e pagamento inicial incompleto.
- Transações DB, idempotência, concorrência e constraints adequadas.
- Testar cálculo decimal e última prestação, pagamento inicial, repetição de requests, faturas no dia de fecho (regra de ciclo pendente de decisão), conta prevista sem impacto no saldo, e invariantes de Movimentos/Contas/Cartões/Rota.
- Atualizar OpenAPI/exemplos, DTOs/requests, services, migrations, resources/read models e testes correspondentes.


## Rota Financeira — read model diário

**Implementado e integrado na `main` pelo PR #13.** O endpoint é somente de leitura, exige autenticação Sanctum e aplica isolamento pelo utilizador autenticado.

- `GET /api/financial-route?month=YYYY-MM&months=N`
- `month` é opcional; por omissão usa o mês atual do backend. Quando informado, deve respeitar `YYYY-MM`; valor inválido retorna `422`.
- `months` é opcional, inteiro entre 1 e 24; por omissão é 24 para compatibilidade. O read model devolve exatamente a quantidade solicitada de meses consecutivos a partir do mês indicado. A web pede 3 meses visíveis no desktop e 1 no mobile; faz um segundo pedido cancelável em segundo plano para pré-carregar respetivamente mais 3 ou 1 mês. A cache é por mês, TTL 60 s, invalidada quando os dados financeiros são atualizados.
- O read model não é persistido. É calculado pelo `FinancialRouteReadService` em transação de leitura, com base nos lançamentos realizados elegíveis, operações pendentes e valores ainda por pagar das faturas. Os lançamentos realizados são materializados apenas no intervalo solicitado; saldo de referência e saldo de abertura são agregados em SQL. Operações pendentes e faturas são limitadas ao horizonte e vencidos relevantes. React apenas apresenta os valores e resolve os IDs para detalhes carregados. Os agregados de saldo ainda percorrem o histórico elegível no banco; snapshots/checkpoints transacionais são uma evolução necessária antes de históricos muito grandes, não uma funcionalidade já implementada. Limitação adicional: `GET /api/operations` ainda devolve todas as operações do utilizador, sem cursor/paginação, e o loader financeiro partilhado depende desse conjunto. A paginação por cursor, filtros aplicados no SQL e read models por ecrã são requisitos da próxima etapa de escala; não estão incluídos neste endpoint da Rota.

Campos da resposta `data`:

- `reference_date`: data local de referência (`YYYY-MM-DD`).
- `reference_balance`: saldo efetivo agregado das contas elegíveis, como string decimal; `null` quando não é possível determinar um saldo válido.
- `months[]`: `month` (`YYYY-MM`), `days[]`, `totals`, `opening_balance` e `ending_balance`. Cada dia contém `date`, `income`, `expenses`, `balance` (string decimal ou `null`), `operation_ids[]`, `invoice_ids[]` e `occurrence_ids[]`. Valores monetários são strings DECIMAL, sem conversão para `number` no frontend.
- `operations[]`, `invoices[]` e `occurrences[]` contêm os detalhes associados aos IDs diários. A coleção `occurrences[]` contém apenas ocorrências pendentes elegíveis na janela consultada.
- `overdue_items[]`: operações, faturas e ocorrências vencidas ou sem data válida, com tipo, IDs, data, descrição, valor e natureza.
- `overdue_total`: total das saídas vencidas, como string decimal.

A projeção começa no saldo de referência e não reaplica efeitos realizados já incluídos nele. Pendentes vencidas permanecem no resumo de vencidos; não são realizadas nem reagendadas automaticamente. Faturas são agregadas pelo serviço comum de resumo e projetadas uma única vez.



### Confirmação de operação pendente — integração frontend (2026-11-28)

O contrato `POST /api/operations/{operation}/confirm` recebe `account_id` e `effective_at`. A interface oferece a ação apenas para operações comuns `EXPENSE`/`INCOME` em estado `PENDING`; a confirmação exige conta ativa e data efetiva **hoje ou anterior**. A API valida `before_or_equal:today` e o serviço de domínio repete a invariável para chamadas internas; o frontend limita o date input com `max` à data local atual. Uma data futura é rejeitada com 422 sem alterar operação, conta ou lançamentos. A confirmação é transacional e cria um único `financial_entry`; o saldo é reconstruído a partir desse lançamento e a Rota Financeira materializa o efeito na data efetiva dentro da janela pedida. Não reutilizar este endpoint genérico para transferências ou destinos de cartão/fatura.

## Contas — read model de saldos atuais

`GET /api/accounts` devolve cada conta com `current_balance` (`DECIMAL` como string ou `null`) calculado pelo `AccountBalanceService`. O saldo inclui apenas lançamentos `REALIZED` dirigidos à conta, com `effective_at` até ao dia atual do calendário aplicado pelo backend. Atualmente a preferência de timezone por utilizador ainda não está implementada; UTC é fallback técnico. O lançamento de saldo inicial está incluído pela sua data efetiva. Pendentes/vencidos não entram neste saldo.

A resposta inclui `meta.total_current_balance` e `meta.balance_available`. O total agrega todas as contas do utilizador, ativas e encerradas; o filtro da interface não altera o total. Se algum lançamento realizado impedir um cálculo seguro, o saldo afetado e o total são `null` (indisponível), nunca zero presumido.

A Rota Financeira usa o mesmo serviço para obter o saldo efetivo de referência. A partir desse saldo, calcula separadamente a projeção: movimentos pendentes, incluindo vencidos, afetam o saldo projetado na data planeada, mas não o saldo atual de Contas nem o estado real da operação.


### Datas financeiras e timezone — 2026-11-29

- Backend e instantes técnicos usam UTC. Não definir timezone global da aplicação como `Europe/Lisbon`; timezone é uma preferência por utilizador, não uma configuração global.
- Timestamps são persistidos em UTC e formatados pelo frontend com o timezone do utilizador.
- `effective_at` é uma data de calendário (`YYYY-MM-DD`), sem conversão UTC/local. A validação “hoje ou passado” deve usar o timezone associado ao utilizador autenticado; a API não deve depender do timezone global PHP.
- O perfil do utilizador ainda não expõe timezone. Até existir essa preferência, UTC é fallback para validação server-side; não representa o timezone de apresentação do utilizador. Não aceitar um timezone arbitrário para alterar regras financeiras sem validação/normalização.
- Depois de adicionar a preferência de timezone ao perfil, aplicá-la uniformemente no limite de data, resumo de saldos, Rota Financeira e formatação frontend.

## Operações paginadas — Movimentos e detalhe diário da Rota

`GET /api/operations/page` fornece operações para a listagem de Movimentos e para os detalhes de um dia da Rota Financeira. Exige Sanctum e restringe os resultados ao utilizador autenticado. Operações com estado `SUPERSEDED` são omitidas.

Parâmetros opcionais:
- `month=YYYY-MM`: restringe a mês civil.
- `date=YYYY-MM-DD`: restringe a um dia civil. Não pode ser usado junto com `month`.
- `state`: `PENDING|REALIZED|CANCELLED`.
- `type`: `EXPENSE|INCOME|TRANSFER|PURCHASE|PURCHASE_REFUND|PURCHASE_REVERSAL`.
- `account_id`, `category_id`: IDs para filtrar por conta/categoria.
- `search`: pesquisa por descrição, categoria ou conta, incluindo contas de lançamentos e pernas de transferência.
- `page`: página 1 por omissão; inteiro >= 1.
- `per_page`: 25 por omissão, máximo 100.

`month` e `date` são mutuamente exclusivos. Filtros e pesquisa são aplicados na query SQL antes da paginação. A ordenação é determinística por data financeira descendente e ID descendente. Para `month`, compras de cartão entram somente quando existe uma alocação cuja fatura tem `period_end` dentro do mês solicitado; a data original da compra não determina o mês de apresentação. Uma compra continua a ser uma única operação e não é duplicada por prestação.

A resposta segue o envelope `data` e contém `items` e `meta`: `current_page`, `last_page`, `per_page`, `total`, `from` e `to`. A implementação usa paginação numerada Laravel (`paginate()`), não cursor pagination.

Frontend:
- Movimentos usa 25 operações por página; ao mudar mês/filtros/pesquisa, a página efetiva volta a 1.
- O detalhe diário da Rota usa 20 operações por página e consulta a data selecionada diretamente à API; não depende de paginar apenas o array global carregado.
- Totais e projeção diária da Rota são independentes da página visível e não devem ser calculados a partir de `items`.
- `GET /api/operations` continua a existir como leitura completa usada pelo loader financeiro partilhado. A paginação deste endpoint de ecrã não significa que o carregamento global/projeção esteja totalmente escalável; a migração do loader para read models por ecrã/cursor permanece trabalho separado.


## Read models por ecrã — Dashboard e Movimentos (PR #17)

Todos os endpoints exigem Sanctum e isolam os dados pelo utilizador autenticado. Valores monetários são devolvidos como strings DECIMAL, sem conversão para float no backend.

### Dashboard

`GET /api/dashboard?month=YYYY-MM`

Devolve:
- `income` e `expenses`: soma de operações `REALIZED` de tipo `INCOME`/`EXPENSE`, filtradas por `effective_at` no mês civil solicitado.
- `categories`: até cinco categorias de despesa, agregadas por nome e ordenadas pelo valor descendente; operações sem categoria são agrupadas em `Sem categoria`. `percentage` é inteiro arredondado half-up para apresentação.
- `recent_operations`: até quatro operações não `SUPERSEDED`, com as relações necessárias para a apresentação. Compras com prestação alocada ao mês solicitado têm prioridade; dentro de cada grupo, ordena por `effective_at`, `planned_at` e ID descendentes. O Dashboard apresenta o valor da alocação desse mês e a posição cronológica da prestação (ex.: `2/3`), não o total original.

O Dashboard não calcula totais ou categorias a partir de `GET /api/operations`.

### Resumo financeiro de Movimentos

`GET /api/operations/summary?month=YYYY-MM`

Devolve `income` e `expenses` agregados no SQL para operações `REALIZED` de tipo `INCOME`/`EXPENSE` e alocações de compras de cartão do mês. O mês das compras é determinado por `card_invoices.period_end`; para operações regulares mantém-se `COALESCE(transaction_at, effective_at, planned_at)`. Transferências e pendentes são excluídas.

A lista continua a usar `GET /api/operations/page`; o resumo não é calculado a partir dos itens da página.

### Carregamento do conjunto completo

`GET /api/operations` continua disponível para Cartões, Rota e Relatórios enquanto esses ecrãs ainda exigirem as relações históricas completas. O frontend só solicita esse conjunto quando um desses ecrãs está ativo. Dashboard e Movimentos não devem chamar esse endpoint.

## Contrato de compra de cartão e prestações — aprovado (2026-11-30)

**Preparação de QA local:** `php artisan db:seed --class=QaCardDataSeeder` cria o cartão `QA — Cartão Crédito` e uma fatura aberta para o ciclo atual. É apenas fixture de desenvolvimento; não é endpoint de criação/gestão de cartões. O seeder não apaga compras nem desloca faturas QA que já tenham alocações.

Esta secção consolida as decisões do documento de fecho de regras de cartão de crédito fornecido pelo produto. A regra do dia de fecho está aprovada: **o dia de fecho pertence à fatura atual**. Não é uma decisão bloqueante.

### Regra de atribuição da fatura

Considerando a data civil da compra e o ciclo do cartão:
- Compra antes do dia de fecho → fatura atual.
- Compra no dia de fecho → fatura atual (fecho inclusivo).
- Compra depois do dia de fecho → fatura seguinte.

O backend determina a fatura; o cliente não envia `invoice_id`, vencimentos nem valores de prestação.

### Compra parcelada

- Compra única: `installments_count=1`.
- Compra parcelada: qualquer inteiro positivo tecnicamente suportado; **sem limite funcional fixo**.
- A primeira prestação entra na fatura atribuída à data da compra.
- Cada prestação seguinte entra num ciclo mensal seguinte.
- **Data apresentada da prestação:** calcular a partir da data civil original da compra, avançando um mês por prestação (1ª = data da compra; 2ª = compra + 1 mês, etc.). Preservar o dia da compra; se o mês de destino não tiver esse dia, usar o último dia do mês (31/01 → 28/02 → 31/03). A linha mostra somente a data calculada e o índice `n/m`; não repetir a data original nem rotular “data da prestação”.
- A data de apresentação calculada não altera a fatura/ciclo atribuído pelo backend nem substitui o vencimento da fatura.
- O vencimento de cada prestação é herdado da fatura correspondente.
- O backend rejeita valores não positivos, tipo inválido, overflow ou entrada que exceda limites operacionais documentados. Limite operacional não é regra comercial.
- A compra e todas as prestações/alocações são criadas atomicamente numa transação.
- Não editar diretamente uma compra parcelada já gerada. Alterar data, valor ou quantidade exige reversão da operação original e criação de uma nova, preservando histórico.
- Cancelamento reverte a compra e prestações futuras ainda não liquidadas; não apagar efeitos financeiros históricos.

### Cálculo monetário

- Representar valores em cêntimos inteiros (ou decimal exato equivalente); nunca usar float/double.
- Distribuir o valor total pelas prestações com arredondamento determinístico em cêntimos.
- A diferença de arredondamento é atribuída às primeiras prestações.
- A soma das prestações deve ser exatamente igual ao valor original.

Exemplo: 100,00 € em 3 prestações → 33,34 €, 33,33 €, 33,33 €.

### Calendário de fecho e vencimento

Cada cartão tem dia de fecho e dia de vencimento configurados pelo utilizador, validados no backend (1–31). Se o dia configurado não existir no mês, usar o último dia desse mês. Não ajustar automaticamente vencimentos por fins de semana ou feriados.

O vencimento é a próxima ocorrência do dia de vencimento **estritamente posterior** à data de fecho. Rejeitar cartão sem configuração válida e qualquer calendário que produza vencimento anterior ou igual ao fecho. A data de compra é tratada como data financeira civil; seguir as regras de datas financeiras/timezone já definidas neste documento, sem timezone global novo.

### Pagamento e liquidação da fatura

- Pagamento parcial permitido; reduz saldo em aberto.
- Pagamento superior ao saldo em aberto rejeitado.
- Pagamento repetido/duplicado protegido por idempotência.
- Pagamento cancelado exige reversão explícita e histórico preservado.
- Pagamento associado à fatura e à conta utilizada.
- Reduz simultaneamente saldo da conta e obrigação do cartão; não cria uma segunda despesa.
- Estado da fatura: aberta, parcialmente paga, paga ou vencida; manter valor total, total pago e saldo em aberto.
- Para rastreabilidade, pode distribuir o pagamento pelas prestações mais antigas; saldo da fatura é a referência principal.

### Cancelamentos, devoluções e reembolsos — princípios de domínio aprovados

- Nunca apagar nem reescrever a compra original que produziu efeitos financeiros. A compra permanece no histórico e a devolução/reembolso é uma operação compensatória ligada por `source_operation_id`.
- Devolução não é rendimento comum. A compensação deve manter a categoria/atribuição de despesa original quando aplicável, para que os relatórios representem o gasto líquido e não um rendimento operacional.
- Distinguir **cancelamento operacional** de **devolução/reembolso**:
  - Cancelamento operacional integral antes da liquidação: contrato específico `POST /api/purchases/{purchase}/cancel` da PR #27; anula créditos elegíveis nas faturas e não cria movimento de caixa.
  - **UX minimalista:** a compra cancelada deixa de aparecer nas listas normais de Movimentos, no Dashboard e nos itens de compra das faturas. Não mostrar linhas técnicas de reversão/crédito nem badges de auditoria no fluxo principal. O utilizador vê apenas feedback breve e claro de que a compra foi cancelada e os totais atualizados.
  - **Não projetar compras canceladas como prestações ativas em meses seguintes.** Remover todas as alocações canceladas das listas ativas e das faturas futuras; não repetir a compra em meses posteriores.
  - Preservar compra original, alocações e reversão no backend para integridade e auditoria técnica. Não exigir que o utilizador navegue num histórico técnico para compreender o saldo. Se futuramente houver uma área de histórico de cancelamentos, será secundária/opcional e não faz parte do fluxo principal.
  - Implementação dos read models: `operationsPage` exclui compra com `PURCHASE_REVERSAL` associado e exclui a operação técnica `PURCHASE_REVERSAL`; `installments` exclui alocações cuja compra foi revertida. `DashboardReadService` mantém os totais financeiros líquidos por mês da fatura, mas não inclui compra/reversão cancelada na atividade recente nem nas categorias. Os registos permanecem na base de dados.
  - O total da fatura, valor pago e valor em aberto devem refletir os efeitos líquidos corretos; os detalhes da interface não precisam expor os lançamentos compensatórios internos. Feedback de sucesso/erro deve ter contraste acessível e ser legível em light/dark mode.
  - Devolução/reembolso: evento posterior à compra, total ou parcial, que regista apenas o valor efetivamente devolvido e o destino real do crédito.
- O destino do crédito determina o efeito:
  - Crédito aplicado pelo emissor à fatura/cartão: lançamento compensatório `INCREASE` na obrigação do cartão/fatura, reduzindo o valor em aberto.
  - Reembolso efetivamente recebido numa conta: lançamento compensatório `INCREASE` na conta de destino. Não criar esse efeito antes da receção do dinheiro.
  - Não transferir automaticamente crédito de cartão para conta bancária, nem alocar crédito à fatura mais antiga por conveniência. O read model deve refletir o ciclo/conta em que o crédito foi efetivamente liquidado.
- Pagamentos históricos permanecem imutáveis. O crédito não pode apagar nem alterar retroativamente pagamento ou alocações já liquidadas; deve preservar rastreabilidade entre compra, devolução, crédito e eventual reembolso.
- Devolução parcial compensa apenas o montante devolvido. Devolução total não deve exceder o valor líquido ainda não devolvido da compra. Validar cumulativamente devoluções/reversões para impedir crédito superior ao valor original.
- Em compras parceladas, não presumir cancelamento automático de prestações futuras. Registar cancelamentos de prestações somente quando confirmados pelo comerciante/emissor; o crédito realmente recebido/aplicado deve ser representado no destino/ciclo correspondente.
- Antes de implementar o fluxo avançado, especificar e testar: crédito em fatura aberta, fechada e paga; compra parcialmente/totalmente liquidada; devolução parcial/total; crédito superior ao saldo futuro; crédito de cartão que deixa saldo credor; destino bancário; e eventual reembolso ainda esperado. Não inventar a distribuição do crédito entre prestações futuras e já pagas.
- Idempotência, isolamento por utilizador, transação atómica, locks de concorrência, integridade referencial, valores decimais exatos e testes de read models são obrigatórios. Não usar soft delete como substituto de compensação financeira.

### Paginação e escala

Qualquer endpoint que liste prestações deve usar paginação server-side:
- Ordenação estável/determinística.
- Cursor/keyset preferido para listas grandes; offset pode manter-se onde já é padrão e adequado.
- Limite de página configurado no backend e validação de parâmetros.
- Filtros por utilizador, cartão e fatura; isolamento pelo utilizador autenticado.
- Índices alinhados com filtros/ordenação; evitar N+1.
- Paginação é apenas consulta/apresentação: não limita prestações geradas, valores de obrigação nem cálculo de fatura/Rota.
- Totais financeiros são agregados no backend sobre o conjunto completo, nunca a partir dos itens da página.

### Idempotência, concorrência e persistência

- Chave de idempotência com restrição única no contexto do utilizador.
- Mesmo pedido repetido → devolver resultado original.
- Mesma chave com payload diferente → rejeitar.
- Falha na geração de qualquer prestação → rollback.
- Controlar concorrência na liquidação para impedir pagamentos duplicados ou saldo negativo por race condition.
- Chaves estrangeiras entre compra, prestações, faturas, cartão e utilizador; índices compostos adequados.
- Avaliar bulk insert dentro da transação para quantidades elevadas, sem perder atomicidade.
- Não usar soft delete como substituto de reversão financeira.

### Consistência entre módulos

- Movimentos: mostrar a compra como uma operação única na data da compra, com descrição e informação de parcelamento. Na linha, resumo mensal e Dashboard, apresentar a alocação da fatura correspondente ao mês selecionado — nunca o total original nem sempre a primeira prestação. O total original permanece no detalhe.
- Cartões/Faturas: mostrar cada prestação na fatura correspondente; os movimentos dentro de uma fatura exibem o valor alocado àquela fatura, não o total original da compra.
- Detalhe da compra: total original, quantidade e alocações por fatura paginadas (5 por página); não renderizar uma lista ilimitada de prestações.
- Contas: mostrar apenas pagamentos efetivamente realizados.
- Rota Financeira: projetar a obrigação em aberto das faturas uma única vez; no detalhe diário da Rota, não repetir a compra no dia da compra, apenas a fatura na data de vencimento.
- Nunca somar simultaneamente compra individual, prestações futuras e total da fatura.
- Quando a fatura é paga, substituir a projeção da obrigação pelo efeito realizado na conta, sem duplicação.
- Paginação não altera totais nem projeção; a Rota não pode depender da página carregada.

### Sequência de implementação aprovada

1. **PR de domínio/API:** compra única/parcelada, cálculo de prestações, alocação às faturas, vencimento, validações, idempotência e paginação.
2. **PR de liquidação:** pagamentos parciais, saldo em aberto e estados da fatura.
3. **PR de integração:** consistência entre Movimentos, Cartões, Contas e Rota Financeira.
4. **PR de devoluções/cancelamentos avançados:** créditos, reversões e compras já liquidadas.

Critérios mínimos da primeira PR: compra com qualquer quantidade tecnicamente válida de prestações; atribuição correta no dia de fecho; soma exata; vencimentos calculados pelo backend; paginação estável; totais independentes da página; testes de datas-limite, arredondamento, meses curtos/ano bissexto, idempotência, concorrência e CI verde.



### Cartões — apresentação touch-first (PR #22)

A experiência de cartão/fatura segue a referência mobile aprovada:
- A página Cartões apresenta cartões visuais, resumo de dívida em aberto e utilização/disponibilidade do cartão.
- O detalhe do cartão apresenta limite, saldo disponível/utilizado, dia de fecho e vencimento, com campos ausentes no read model indicados como indisponíveis (não inferidos).
- O detalhe de fatura tem resumo superior e carrossel horizontal de cards com snap, cards adjacentes parcialmente visíveis e seleção sincronizada por toque/scroll.
- A seleção da fatura atualiza o resumo, o valor pago/em aberto e a lista de operações da fatura.
- O painel separa compras a pronto e compras parceladas. A lista permanece paginada/limitada conforme os contratos dos read models; o frontend não cria uma lista completa de prestações.
- Estados do ciclo: fechada, aberta e previsão. O estado financeiro do pagamento (em aberto, parcial, paga) é apresentado separadamente e deriva do saldo líquido; faturas futuras são apresentadas como previsão e não como abertas.
- O carrossel usa scroll nativo touch (overflow-x, scroll-snap, -webkit-overflow-scrolling) sem dependência adicional; faturas ordenadas por `period_end` crescente (anteriores à esquerda, futuras à direita), a fatura selecionada inicia centralizada e o scroll horizontal não bloqueia o scroll vertical; respeita prefers-reduced-motion.
- Ações por estado: fatura fechada → «Pagar fatura»; fatura aberta → «Adiantar pagamento»; fatura prevista → sem ação de pagamento. O fluxo real permite pagamento total ou parcial, escolha de conta ativa e data não futura, revisão antes de confirmar, histórico e reversão integral do pagamento ainda reversível.
- O painel mostra movimentos apenas nas abas «Compras a pronto» e «Parcelamentos»; não apresenta ação duplicada para consultar Movimentos nem menu genérico de opções de pagamento.


## Devoluções e reembolsos de compras com cartão — PR #28

### Registar devolução total ou parcial

`POST /api/purchases/{purchase}/refunds`

Payload:

```json
{
  "amount": "30.00",
  "destination_type": "INVOICE",
  "destination_id": 42,
  "refunded_at": "2026-12-02",
  "idempotency_key": "uuid"
}
```

`destination_type` aceita:
- `INVOICE`: crédito efetivamente aplicado pelo emissor. `destination_id` identifica a fatura exata do mesmo cartão da compra original.
- `ACCOUNT`: dinheiro efetivamente recebido. `destination_id` identifica uma conta ativa do utilizador.

Regras:
- `amount` deve ser positivo, com até duas casas decimais.
- `refunded_at` usa `Y-m-d`, não pode estar no futuro e representa a data real do crédito/recebimento.
- O utilizador autenticado deve ser proprietário da compra e do destino.
- A soma de todas as devoluções da compra não pode exceder o valor original.
- A compra original não é alterada; cria-se operação `PURCHASE_REFUND` ligada por `source_operation_id`, com categoria original e lançamento compensatório `INCREASE`.
- Crédito de fatura é registado na fatura selecionada, não distribuído artificialmente pelas prestações da compra. Se exceder o saldo em aberto, a fatura mantém saldo credor negativo, apresentado como crédito disponível. Não há transporte automático para outra fatura.
- Reembolso em conta cria lançamento `INCREASE` na conta selecionada e não é classificado como rendimento operacional. O efeito de caixa começa na data efetiva.
- Prestações futuras não são canceladas automaticamente. O cancelamento operacional integral da compra fica bloqueado se já existir qualquer devolução.
- A mesma chave/payload devolve a operação já criada; a reutilização da chave com outro payload é rejeitada. O serviço é transacional e serializa alterações financeiras por utilizador.

Resposta de sucesso: `201 Created`, com a operação compensatória e o lançamento de destino em `data`. Erros de regra de negócio são devolvidos como `422 Unprocessable Entity` no campo `financial`.

### Devoluções efetivadas apenas\n\nNão existem endpoints para criar, confirmar ou cancelar devoluções pendentes. `PURCHASE_REFUND` só é criado quando o crédito já foi aplicado à fatura ou o dinheiro já foi recebido numa conta.\n\n## Liquidação de faturas de cartão

O pagamento de uma fatura liquida uma obrigação já reconhecida pelas compras do cartão. **Não cria uma segunda despesa** nem altera a data/competência da compra original.

### Leitura do histórico

`GET /api/invoices/{invoice}/payments`

- Requer Sanctum e valida que a fatura pertence ao utilizador autenticado.
- Devolve alocações de pagamentos da fatura, com operação de pagamento, data, conta, valor alocado, valor revertido e valor ainda reversível.
- Os valores são derivados de `payment_allocations` e `payment_reversal_allocations`; o histórico não é editável nem apagado.

### Registar pagamento total ou parcial

`POST /api/invoices/{invoice}/payments`

Payload:

```json
{
  "account_id": 12,
  "amount": "75.00",
  "paid_at": "2026-12-01",
  "idempotency_key": "uuid"
}
```

Regras:
- `account_id` tem de pertencer ao utilizador e estar `ACTIVE`.
- `amount` é positivo, decimal com até duas casas e não pode exceder o saldo em aberto atual.
- `paid_at` usa `Y-m-d` e não pode ser posterior à data local atual.
- Pagamentos parciais são permitidos; o saldo remanescente é recalculado pelo read model.
- O serviço bloqueia o utilizador/fatura durante a operação e grava, numa única transação, a operação `INVOICE_PAYMENT`, o lançamento `DECREASE` da conta e as alocações às obrigações da fatura.
- A chave de idempotência guarda um hash do payload. Repetir a mesma chave e payload devolve a operação existente; reutilizar a chave com payload diferente é rejeitado.
- A operação de pagamento não é classificada como `EXPENSE`; a despesa permanece na compra original. O lançamento da conta reduz o saldo de caixa e as alocações reduzem o saldo da obrigação.

### Reverter um pagamento

`POST /api/invoices/{invoice}/payments/{payment}/reversal`

Payload:

```json
{
  "idempotency_key": "uuid"
}
```

- Reverte, atomicamente, o valor ainda reversível das alocações desse pagamento na fatura.
- Cria operação e lançamentos compensatórios: entrada na conta e crédito de volta à obrigação da fatura. Não elimina o pagamento original.
- Requer chave de idempotência; repetições não duplicam os efeitos.
- A reversão aumenta o saldo em aberto e devolve o valor à conta. A fatura não passa a «paga» até o saldo em aberto ser zero.

### Estados

O estado do ciclo (`OPEN`, `CLOSED`, `PLANNED`, etc.) é independente do estado financeiro:
- `Em aberto`: ainda não há valor pago líquido.
- `Parcial`: existe pagamento líquido e saldo em aberto positivo.
- `Paga`: saldo em aberto igual ou inferior a zero, com obrigação positiva.

Não persistir um estado de pagamento duplicado; derivá-lo de `obligation_amount`, `paid_amount` e `open_amount` do resumo da fatura. Não permitir pagamento de fatura cancelada ou sem saldo em aberto.


## Integração dos read models após liquidação de faturas — PR em revisão (2026-12-01)

- `GET /api/financial-route?month=YYYY-MM&months=N` mantém os IDs por dia e passa também a devolver `operations` e `invoices` limitados às entidades referenciadas pelo read model da projeção. O cliente resolve os IDs com estes detalhes, não com `GET /api/operations` global.
- `GET /api/installments?invoice_id=&page=&per_page=` permanece paginado. Cada item inclui `installment_number`, calculado por compra e ordenação cronológica da fatura, para que o número da prestação não dependa da página/filtro solicitado.
- Relatórios usa `GET /api/operations/page?month=YYYY-MM&page=&per_page=100` e percorre todas as páginas do mês. A paginação limita cada resposta; o relatório agrega o conjunto completo do mês, não apenas os itens visíveis.
- O frontend deixa de carregar `GET /api/operations` global para Cartões, Rota ou Relatórios. O endpoint permanece por compatibilidade, mas não é o contrato de leitura destas páginas.
- A regra financeira permanece: compra é despesa original; pagamento/reversão da fatura altera caixa e obrigação, nunca cria despesa adicional. A Rota projeta apenas o saldo em aberto da fatura.

## Rota Financeira — detalhe diário e ajustes

- O saldo projetado segue a continuidade diária: saldo projetado do fim do dia anterior + entradas planeadas para o dia − saídas planeadas para o dia. Os lançamentos realizados até à data de referência já integram o saldo de referência e não podem ser aplicados uma segunda vez.
- O saldo inicial de conta é um efeito patrimonial, não uma receita/despesa. É imutável diretamente após a criação; correções posteriores devem ser operações de ajuste rastreáveis.
- ACCOUNT_OPENING_BALANCE deve ser consultável em GET /api/operations/page pelo filtro type=ACCOUNT_OPENING_BALANCE. O endpoint aceita esse tipo na validação.
- A Rota inclui o ID do saldo inicial no dia da sua data efetiva para que o detalhe diário apresente a origem do saldo. O tipo não entra nos totais income nem expenses.
- Os filtros do detalhe são Todos, Receitas, Gastos fixos, Gastos variáveis e Ajustes. Todos não envia filtro de tipo e representa a união de operações do dia; Ajustes consulta o saldo inicial de conta. A correção manual do saldo de conta exige endpoint/fluxo rastreável próprio, ainda não exposto, e não pode ser implementada como edição direta.
- O modal diário usa as operações associadas a operation_ids[] no read model da Rota; filtros e paginação são aplicados localmente sobre essa lista. GET /api/operations/page sem type continua a ser uma leitura geral que deve devolver todos os tipos da data, sem exclusão implícita de receitas/despesas.


## Ajuste do plano de prestações no registo de devolução — PR #28

O endpoint existente POST /api/purchases/{purchase}/refunds aceita os campos adicionais:

```json
{
  "amount": "200.00",
  "destination_type": "INVOICE",
  "destination_id": 42,
  "refunded_at": "2026-12-05",
  "idempotency_key": "uuid",
  "installment_plan_action": "REDUCED",
  "new_installment_amount": "50.00"
}
```

installment_plan_action:
- KEEP (omissão mantém compatibilidade): mantém o plano original e lança o crédito no destino efetivo.
- REDUCED: o backend distribui automaticamente o valor de forma equilibrada pelas prestações futuras elegíveis.
- CANCELLED: o backend percorre as prestações futuras por ordem cronológica, começando pela mais próxima; cancela prestações completas e reduz parcialmente a seguinte se necessário.

Regras adicionais:
- Só são elegíveis prestações com período de fatura igual ou posterior à data efetiva e sem pagamentos líquidos alocados. Pagamentos existentes nunca são alterados.
- O cliente não envia quantidades nem valores por prestação. O backend calcula e valida os ajustes dentro da transação.
- A simulação do frontend segue as mesmas regras, mas não é fonte de verdade; o servidor recalcula no momento da confirmação.
- Para REDUCED e CANCELLED, a soma das diferenças por prestação tem de ser exatamente igual a amount. O resto de cêntimos é distribuído deterministicamente.
- A operação é rejeitada integralmente (422) se não houver prestações elegíveis suficientes para corresponder ao reembolso.
- Em REDUCED/CANCELLED, o efeito de redução da obrigação é registado nas faturas das prestações afetadas. O destino ACCOUNT regista adicionalmente o recebimento em caixa; não é criado crédito duplicado na fatura de destino.
- purchase_plan_adjustments liga a compra à operação PURCHASE_REFUND; purchase_plan_adjustment_items guarda os valores original/ajustado/diferença e o indicador de cancelamento. financial_entries.purchase_plan_adjustment_item_id liga o efeito financeiro ao item de ajuste.
- O hash de idempotência inclui a escolha de ajuste e os dados efetivos da devolução.
- A resposta inclui planAdjustment.items.allocation.invoice para consulta do ajuste efetuado.


## Planos de prestações por conta — Fase 2

Os planos por conta são uma estrutura interna de Movimentos. Não implicam página própria nem substituem as operações individuais. Cada prestação tem uma operação EXPENSE com o seu valor individual.

### Criar plano

POST /api/installment-plans

~~~json
{
  "total_amount": "100.00",
  "installments_count": 3,
  "first_due_at": "2026-12-15",
  "incurred_at": "2026-12-07",
  "category_id": 12,
  "description": "Equipamento",
  "first_installment_paid": false,
  "idempotency_key": "uuid"
}
~~~

Quando first_installment_paid=true, account_id e paid_at são obrigatórios. A conta tem de pertencer ao utilizador e estar ativa; paid_at tem de ser igual ou posterior a incurred_at e não pode ser uma data futura. first_due_at tem de ser igual ou posterior a incurred_at. Quando a primeira prestação ainda não foi paga, não enviar conta para o plano.

Regras:
- total_amount aceita precisão monetária de duas casas decimais.
- installments_count é inteiro entre 2 e 120.
- total_amount tem de ser pelo menos 0,01 € multiplicado pela quantidade, para impedir prestações com valor zero.
- O backend distribui o total em cêntimos e gera uma operação individual por prestação.
- O plano guarda due_day como âncora mensal; a data limita-se ao último dia do mês quando necessário e regressa ao dia de referência no mês seguinte. Alterar apenas o valor preserva due_day.
- A operação inicial paga cria um único lançamento efetivo; as restantes operações ficam pendentes.
- A idempotência compara o hash do payload completo.

### Consultar plano e prestações

- GET /api/installment-plans?state=&page=&per_page= lista planos paginados.
- GET /api/installment-plans/{plan} devolve o plano e contagens de prestações.
- GET /api/installment-plans/{plan}/installments?state=&page=&per_page= devolve prestações paginadas; per_page máximo 120 para permitir ao detalhe carregar o plano completo (quantidade máxima do plano).

### Pagar prestação

POST /api/installments/{installment}/pay

~~~json
{
  "account_id": 8,
  "paid_at": "2026-12-07",
  "idempotency_key": "uuid"
}
~~~

- A prestação tem de estar pendente e pertencer ao utilizador autenticado.
- Pagamento integral; a conta é escolhida em cada pagamento.
- Pagamento antecipado é permitido; data efetiva futura é rejeitada.
- paid_at tem de ser igual ou posterior a incurred_at do plano.
- Atualiza a operação pendente existente para REALIZED e cria um único financial_entry DECREASE.
- A resposta devolve a prestação, plano e operação/lançamentos associados.

### Reverter pagamento

POST /api/installments/{installment}/reverse-payment

~~~json
{
  "idempotency_key": "uuid"
}
~~~

- Só permite reverter a última prestação de um plano COMPLETED, com confirmação explícita na interface.
- Invalida o lançamento efetivo, preserva a operação original como SUPERSEDED e cria uma nova operação pendente ligada à prestação.
- Não cria uma despesa compensatória nem apaga o histórico.

### Reorganizar prestações pendentes

PATCH /api/installment-plans/{plan}

~~~json
{
  "remaining_amount": "150.00",
  "next_due_at": "2027-01-31",
  "idempotency_key": "uuid"
}
~~~

- remaining_amount é o novo valor agregado de todas as prestações PENDING, não o total original do plano.
- O backend mantém a quantidade de prestações pendentes e distribui o valor em cêntimos.
- Altera todas as prestações PENDING, incluindo as vencidas. Prestações PAID permanecem intactas como histórico realizado; CANCELLED permanecem preservadas e não integram o total atual.
- Recalcula o total do plano somando o total pago já realizado e o novo valor pendente.
- Atualiza apenas as operações correspondentes às prestações pendentes e regista os valores/datas antigos e novos em installment_plan_changes e installment_plan_change_items.
- O detalhe obtém contagens e totais por estado em GET /api/installment-plans/{plan}; para identificar a próxima data, consulta apenas uma prestação PENDING por página, sem descarregar a coleção completa.
- O hash de idempotência inclui plan_id, remaining_amount e next_due_at.

### Filtros de tipo em Movimentos

GET /api/operations/page aceita type:
- EXPENSE: despesas sem relação com installment.
- INCOME: receitas.
- CARD: compras, reversões/cancelamentos, devoluções, saldo inicial e pagamentos/reversões de fatura de cartão.
- TRANSFER: transferências.
- INSTALLMENT: operações EXPENSE ligadas a uma prestação de plano por conta.

Os filtros de tipo são independentes do filtro state. O cliente continua a consumir a paginação server-side; não deve filtrar apenas a página carregada no browser.

## Itens reconstruídos no read model de Movimentos — PR #31

GET /api/operations/page inclui o campo reconstructed_items na representação da operação de abertura do saldo inicial do cartão quando existirem compras reconstruídas associadas.

Contrato semântico:
- reconstructed_items é uma coleção de elementos de proveniência, não uma coleção de operações independentes.
- A coleção identifica as compras reconstruídas e o contexto do respetivo plano/prestações associados aos ciclos. Os valores apresentados não podem ser contabilizados novamente como despesa ou obrigação.
- Quando não existirem reconstruções, devolver coleção vazia.
- Os elementos respeitam o utilizador autenticado e a fatura/ciclo a que cada prestação foi associada.
- O read model não deve criar operações, financial_entries, faturas históricas nem alterar os totais agregados.
- A paginação continua a paginar operações; itens internos de reconstructed_items não contam como operações nem alteram meta.total, from ou to.

### Filtros e agregações

- O filtro de tipo para saldo inicial/reconstruções deve continuar a tratar a operação de abertura como ajuste/cartão, nunca como EXPENSE ou INCOME.
- Resumos de Movimentos, Dashboard e Relatórios excluem o valor dos itens reconstruídos.
- A Rota Financeira não usa reconstructed_items para calcular saldo nem obrigação. A dívida distribuída na fatura é considerada uma única vez pelo read model da fatura.
- A resposta não deve apresentar ações de compra normal nos itens reconstruídos. Ações financeiras permanecem nos fluxos próprios de Cartões/Faturas.


### Integração de recorrências com a Rota Financeira

**Estado nesta branch: contrato implementado; validação automatizada pendente.**

- O horizonte máximo da Rota é de 24 meses a partir do mês de referência. Para cada intervalo consultado, devem estar disponíveis todas as ocorrências elegíveis das programações ativas dentro desse intervalo, respeitando a periodicidade e `end_at`.
- Antes de consultar o read model de cada janela, o cliente consulta as programações e executa `POST /api/recurrences/{schedule}/generate` para cada programação ativa cuja primeira ocorrência não ultrapasse o fim da janela. O payload contém `until` com a última data da janela. A geração é incremental e idempotente.
- `GET /api/financial-route` e `GET /api/recurrences/{schedule}/occurrences` são leituras puras. O GET de ocorrências não aceita nem executa geração através de `until`; a criação de ocorrências pertence exclusivamente à ação explícita de geração.
- Cada dia da Rota inclui `occurrence_ids: number[]`. A resposta inclui `occurrences: RecurrenceOccurrence[]`, limitada às ocorrências pendentes associadas aos dias devolvidos. Cada ocorrência inclui a sua categoria, conta (quando existente) e metadados mínimos da programação (`nature`, `frequency`).
- Ocorrências pendentes entram uma única vez no fluxo projetado, na data prevista, e são apresentadas no detalhe diário como compromissos pendentes comuns, sem etiqueta visual de recorrência. Ocorrências pendentes vencidas também entram em `overdue_items` com `type: "occurrence"` e `occurrence_id`.
- Ocorrências realizadas não integram a coleção de compromissos pendentes. O efeito financeiro vem exclusivamente da operação e dos lançamentos efetivos. A operação expõe a relação `recurrence_occurrence` para rastreabilidade; a origem recorrente é apresentada apenas no modal de detalhe do próprio movimento.
- Ocorrências canceladas não entram na projeção. Materializar uma ocorrência substitui o compromisso pendente pelo efeito efetivo na data real, sem duplicação, mesmo quando a data real difere da prevista.
- Não existe página autónoma de Recorrências/Programações. As regras são configuradas no fluxo de criação da receita/despesa; endpoints e entidades de recorrência são contratos internos de domínio/API.
- A cobertura automatizada adicionada valida ocorrências pendentes, realizadas, canceladas e a ausência de efeitos colaterais no GET de listagem. A execução dos testes e do CI ainda está pendente.


### Resumo e alteração de planos de prestações
- `GET /api/installment-plans/{plan}` devolve contagens de prestações `PAID`, `PENDING` e `CANCELLED`, bem como os totais agregados de valores pagos e pendentes. O detalhe não precisa descarregar a coleção de prestações.
- `GET /api/installment-plans/{plan}/installments?state=PENDING&page=1&per_page=1` pode obter apenas a próxima prestação pendente e o total paginado, sem carregar o histórico completo.
- `PATCH /api/installment-plans/{plan}` recalcula todas e apenas as prestações em estado `PENDING`, incluindo as vencidas. As prestações `PAID` e os respetivos lançamentos financeiros não são alterados; as prestações `CANCELLED` permanecem no histórico e não contribuem para o total atual.
- `POST /api/installments/{installment}/reverse-payment` só aceita a última prestação de um plano `COMPLETED`; exige chave de idempotência e preserva a operação original e o lançamento como histórico.
