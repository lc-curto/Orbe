# 07 — Política de testes, seeders e QA guiado

> Fonte principal da política de dados de teste, cenários reproduzíveis e validação guiada. Cada cenário deve indicar o que preparar, o que executar e qual resultado é esperado.

## 1. Objetivo

O Orbe deve ser implementado e validado com dados de teste controlados. O QA guiado não pode depender de dados aleatórios, de exemplos improvisados durante a validação ou de tentar descobrir depois qual seria o resultado correto.

Cada funcionalidade com impacto financeiro, funcional ou visual relevante deve ter cenários de QA reproduzíveis, com estado inicial conhecido e resultados esperados definidos antes da validação.

Esta política complementa os testes automatizados. Não os substitui.

## 2. Três níveis de dados e validação

### 2.1 Testes automatizados

- Utilizar factories, builders e fixtures próprios dos testes.
- Cada teste prepara apenas os dados de que necessita.
- Preferir testes isolados, transacionais e repetíveis.
- Verificar resultados por assertions de domínio, API e persistência, não apenas por snapshots de apresentação.
- Não depender de um seeder global para que um teste individual funcione.

### 2.2 Seeders de cenários para QA guiado

- Criar conjuntos de dados intencionais para utilização manual na aplicação.
- Cada seeder representa um cenário ou uma composição de cenários identificados.
- Os dados devem ser determinísticos, sintéticos, pequenos e fáceis de reconhecer.
- O seeder apresenta no terminal o ID do cenário, utilizador QA, entidades criadas, data de referência e passos seguintes.
- A execução deve deixar o sistema num estado conhecido que corresponda exatamente às pré-condições documentadas.
- O seeder prepara o estado inicial; não deve executar silenciosamente as ações que o utilizador precisa validar na interface.

### 2.3 QA guiado

- Seguir o procedimento documentado do cenário.
- Executar as ações na interface real.
- Comparar cada resultado observado com o resultado esperado.
- Registar aprovado, reprovado, bloqueado ou não executado, com evidência suficiente para reproduzir o problema.

## 3. Quando é obrigatório criar ou atualizar um cenário

Criar ou atualizar um cenário de QA quando uma alteração:
- altera regras financeiras, estados ou transições;
- cria, edita, elimina, cancela, confirma, paga, reverte ou reorganiza operações;
- altera saldos, obrigações, prestações, faturas ou a Rota Financeira;
- modifica read models, filtros, pesquisa, paginação ou agregações;
- altera formulários, ações contextuais, detalhes ou fluxos com dependências;
- introduz ou corrige um estado visual que depende de dados reais (vazio, erro, pendente, vencido, parcial, concluído ou cancelado);
- exige QA manual para comprovar consistência entre páginas.

Para alterações puramente internas sem efeito observável, pode ser reutilizado um cenário existente ou indicar N/A com justificação na PR. Não criar seeders apenas para aumentar a quantidade de fixtures.

## 4. Formato obrigatório dos cenários

Cada cenário recebe um ID estável, por exemplo `QA-MOV-001`, `QA-CARD-002` ou `QA-ROUTE-003`.

Cada cenário contém:

1. **Objetivo e requisitos:** o que pretende validar e quais os IDs/regras cobertos.
2. **Ambiente e data de referência:** aplicação/ambiente, moeda, timezone e data-base quando relevantes.
3. **Pré-condições:** utilizador, contas, cartões, faturas, categorias e estado inicial necessários.
4. **Preparação:** seeder a executar ou instruções exatas para inserir os dados manualmente. Se nada for necessário, declarar “Sem preparação adicional”.
5. **Dados exatos:** entidades, valores, datas, estados e relações. Datas relativas devem declarar a data-base e os deslocamentos usados.
6. **Passos curtos:** sequência de ações na interface, com um resultado esperado imediatamente após cada passo.
7. **Verificações negativas:** o que não pode acontecer, como duplicação, alteração indevida de saldo, pagamento automático ou perda de histórico.
8. **Limpeza e repetição:** comando existente ou procedimento seguro para voltar ao estado inicial.
9. **Resultado e evidência:** aprovado, reprovado, bloqueado ou não executado; commit/build testado e evidência relevante.

### Regra obrigatória — passos curtos

- Cada passo contém **uma única ação principal na interface** e **um resultado esperado verificável**.
- Um passo não pode juntar operações distintas através de “e depois”.
- Cada cenário deve ter, como referência, **3 a 7 passos**.
- Se forem necessários mais de 7 passos, dividir em cenários menores com IDs próprios ou numa sequência de cenários claramente relacionada.
- Não criar passos vagos como “testar o fluxo”, “validar a operação” ou “verificar tudo”.
- O resultado esperado deve ser específico: texto/estado, valor, data, destino, navegação ou alteração de saldo que deve ser observada.
- Quando um resultado depender de cálculo financeiro, documentar o cálculo ou os valores esperados antes da execução.
- Os passos devem ser executáveis por alguém que não participou no desenvolvimento, sem depender de conhecimento implícito.

### Modelo de cenário

```markdown
## QA-MOV-001 — Confirmar despesa pendente

**Objetivo:** validar a confirmação explícita de uma despesa pendente.
**Preparação:** executar o seeder [comando real do projeto].
**Data de referência:** [data e timezone].
**Estado inicial:** despesa de 45,00 € pendente; conta QA com saldo de 500,00 €.

### Passos

1. Abrir Financeiro > Movimentos.
   **Esperado:** a despesa aparece como Pendente e o saldo efetivo da conta continua em 500,00 €.

2. Abrir o detalhe da despesa.
   **Esperado:** o detalhe identifica inequivocamente uma despesa pendente de 45,00 €.

3. Acionar “Confirmar” no detalhe.
   **Esperado:** o formulário de confirmação fica aberto e solicita a conta efetiva.

4. Selecionar a conta QA.
   **Esperado:** a conta QA fica selecionada como destino do pagamento.

5. Indicar a data efetiva prevista no cenário.
   **Esperado:** o formulário apresenta a data escolhida e não permite uma data futura.

6. Confirmar a operação.
   **Esperado:** a despesa passa a Realizada e o saldo efetivo diminui para 455,00 €.

### Não pode acontecer
- Criar uma segunda despesa.
- Alterar o saldo antes da confirmação.
- Manter o compromisso pendente projetado depois de realizada.

**Repetição:** executar o reset documentado do cenário.
**Resultado QA:** Não executado.
```

O modelo é ilustrativo. Os valores e passos de um cenário real devem derivar da regra funcional vigente, não deste exemplo.

## 5. Política de implementação dos seeders

### Organização e isolamento

- Seeders de QA ficam separados dos seeders normais de desenvolvimento e de produção, por exemplo em `database/seeders/QA/`, respeitando as convenções Laravel.
- Cada classe tem nome inequívoco, prefixo `Qa` e referência ao ID do cenário.
- Factories podem ser partilhadas, mas os valores críticos do cenário devem ser explícitos.
- Um cenário composto pode reutilizar seeders-base; evitar um seeder global monolítico com dezenas de cenários não relacionados.
- `DatabaseSeeder` não executa cenários QA implicitamente.
- Usar base de dados local/teste dedicada a QA, separada de produção e de quaisquer dados reais.
- Os seeders devem recusar execução em produção, mesmo que seja passado `--force`. A proteção deve validar o ambiente e a configuração da base de dados.
- Um reset global destrutivo (por exemplo, `migrate:fresh`) só pode ser executado numa base descartável explicitamente identificada. Nunca usar esse comando numa base com dados reais ou partilhados.
- Cada cenário deve limpar/recriar apenas os seus próprios dados, salvo se a instrução declarar de forma inequívoca que o reset elimina toda a base descartável.
- Seeders devem ser idempotentes ou falhar de forma explícita perante dados incompatíveis; não acumular duplicações a cada execução.

### Dados e segurança

- Utilizar exclusivamente pessoas, empresas, descrições, contas e valores fictícios.
- Identificar claramente o utilizador e os dados de QA, sem introduzir marcadores na UI de produção que alterem a semântica do produto.
- Não usar dados bancários reais, emails pessoais, documentos de identificação ou credenciais reais.
- Credenciais de utilizador QA, quando necessárias, ficam em configuração local ignorada pelo Git; nunca em código, seeder, documentação versionada ou logs.
- Não colocar segredos, tokens ou passwords em screenshots ou evidências.

### Determinismo e resultados

- Definir valores, estados, relações e datas explicitamente.
- Quando o cenário depender de “hoje”, declarar a data de referência e timezone. O seeder deve imprimir a data-base usada.
- O mesmo cenário e a mesma data-base devem produzir o mesmo estado e os mesmos resultados esperados.
- Os resultados esperados são calculados a partir de docs/01 e docs/02 antes da execução da funcionalidade. Não copiar simplesmente o resultado atual da aplicação.
- Seeders não implementam regras financeiras em duplicado; apenas criam pré-condições válidas através de factories/models/serviços apropriados.
- O seeder não deve corrigir saldos ou criar operações artificiais para fazer o resultado coincidir com o esperado.

## 6. Cobertura mínima de QA

A seleção depende do âmbito da alteração, mas os cenários relevantes devem cobrir:
- caminho normal;
- limites e validações;
- estados pendentes, realizados, vencidos, parciais e cancelados, quando aplicáveis;
- repetição/idempotência e falha sem efeitos parciais;
- coerência entre Movimentos, Contas, Cartões/Faturas, Dashboard e Rota, quando afetados;
- responsividade, foco e estados visuais relevantes para alterações de interface.

Não é necessário testar todos os domínios em todas as PRs. É obrigatório testar o domínio afetado e as integrações que possam sofrer regressão.

## 7. Registo do resultado

Para cada cenário, registar:
- ID e versão/commit testado;
- ambiente, data de referência e comando do seeder;
- resultado de cada passo;
- estado final: **Aprovado**, **Reprovado**, **Bloqueado** ou **Não executado**;
- evidência (screenshot, log ou resposta técnica) quando relevante;
- defeitos encontrados e respetivo item de trabalho.

Não declarar QA aprovado quando apenas os testes automatizados passaram. Não declarar teste automatizado executado quando só houve validação manual.

