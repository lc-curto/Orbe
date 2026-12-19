# 04 — Arquitetura, modelo e auditoria

> Documento consolidado. Arquitetura, modelo de dados e auditoria técnica são tratados neste domínio; não criar documentos separados por módulo ou etapa.

---

**Estado:** stack Web aprovada; MySQL 8.4/InnoDB aprovado; monólito modular Laravel aprovado; ARC-001 e ARC-002 aprovados como decisões de domínio. O modelo físico de módulos ainda não implementados permanece sujeito à respetiva especificação e testes.

## 1. Stack tecnológica aprovada

| Camada | Tecnologia | Estado |
|---|---|---|
| Backend | Laravel 13 + PHP | Aprovado |
| ORM | Eloquent ORM | Aprovado |
| Integração Web | Laravel React Starter Kit + Inertia.js 3 | Aprovado |
| Frontend Web | React 19 + TypeScript + Vite | Aprovado |
| Sistema visual Web | Material UI 9 + Emotion | Aprovado |
| Persistência | MySQL 8.4 LTS + InnoDB | Aprovado |
| Mobile futuro | React Native + Expo + TypeScript | Aprovado como direção, implementação posterior |

A fundação Web deve partir do Laravel React Starter Kit oficial. Inertia integra as páginas Laravel e React e fornece navegação Web sem transformar a aplicação numa SPA independente com React Router.

A Web utiliza componentes nativos MUI e o tema MUI central. Não reutilizar o Design System antigo do Orbe, primitives próprias anteriores, Bootstrap ou shadcn/ui como fundação visual. Não criar um sistema paralelo de abstrações sobre MUI sem necessidade concreta.

A API REST permanece como fronteira para clientes mobile e integrações que necessitem de contratos independentes. Não manter uma API HTTP paralela apenas para a comunicação interna da Web quando Inertia cobre o fluxo.

## 2. Organização lógica

A estrutura física da aplicação deve respeitar as convenções do Starter Kit. A organização por funcionalidades é uma forma de agrupar páginas, componentes e lógica de apresentação, não autorização para criar um segundo framework.

Estrutura lógica orientadora:
```text
Orbe/
├── app/
│   ├── Actions/
│   ├── Domain/             # quando a complexidade de domínio o justificar
│   ├── Http/
│   ├── Models/
│   └── ...
├── database/
│   ├── migrations/
│   ├── factories/
│   └── seeders/
├── resources/
│   ├── js/
│   │   ├── components/
│   │   ├── hooks/
│   │   ├── layouts/
│   │   ├── pages/
│   │   ├── types/
│   │   ├── lib/
│   │   └── features/
│   │       ├── movements/
│   │       ├── financial/
│   │       ├── accounts/
│   │       ├── cards/
│   │       ├── invoices/
│   │       ├── installments/
│   │       ├── recurrences/
│   │       ├── reports/
│   │       └── settings/
│   └── views/
├── routes/
├── tests/
├── docs/
├── AGENTS.md
└── README.md
```

A estrutura exata deve ser ajustada ao Starter Kit real. Não criar diretórios vazios, camadas de serviços genéricas, repositórios para encapsular Eloquent por princípio, nem estado global sem necessidade demonstrada. Controllers/Actions devem orquestrar casos de uso; invariantes financeiras vivem no domínio/serviços apropriados e não na UI.

## 3. Fronteiras e responsabilidades

- **Apresentação Web:** páginas Inertia, React e MUI; responsável por recolher intenção, apresentar estados e encaminhar ações.
- **Aplicação:** autenticação, autorização, validação, orquestração de casos de uso e transações.
- **Domínio financeiro:** operações, lançamentos, contas, cartões, faturas, obrigações, prestações, transferências, recorrências e regras financeiras.
- **Persistência:** MySQL/InnoDB, FKs, constraints, índices e migrations.
- **Integrações:** API REST para mobile/integrações externas; tarefas agendadas ou assíncronas apenas quando justificadas.

O domínio não depende de React, Inertia ou MUI. Regras financeiras não podem ser replicadas nos clientes.

## 4. Decisões arquiteturais aprovadas

- Monólito modular Laravel.
- Motor financeiro único.
- Operação representa o acontecimento de negócio; lançamento representa um efeito financeiro. Relação 1:N.
- Estados e transições controlados pelas regras de domínio.
- Integridade e rastreabilidade financeira obrigatórias.
- ARC-001: cada lançamento tem exatamente um destino através de referência específica com FK própria.
- ARC-002: modelo ER conceptual aprovado como especificação de domínio; aprovação não autoriza migrations para módulos futuros sem desenho físico próprio.
- ARC-003: precisão monetária aprovada conforme a secção 8 deste documento.
- Web utiliza Laravel React Starter Kit + Inertia 3; Mobile é cliente posterior.
- Material UI 9 + Emotion é o sistema visual da Web.
- Não reutilizar o Design System antigo do Orbe.
- Área Financeiro mostra uma única vista ativa (Movimentos ou Rota Financeira); a exclusividade é uma regra de composição da UI, não um domínio financeiro separado.

## 5. ARC-001 — destino dos lançamentos financeiros

**Estado: aprovado. Alternativa A — referências específicas.**

Cada lançamento financeiro identifica exatamente um destino através de uma referência específica à entidade correspondente.

Destinos considerados no modelo atual:
- Conta financeira: `account_id`
- Fatura: `invoice_id`
- Dívida/obrigação: `debt_id`

Integridade obrigatória:
- FK para a respetiva tabela.
- Exatamente uma referência de destino preenchida por lançamento.
- Regra protegida por `CHECK` constraint no MySQL 8.4, acompanhada de testes.
- Índices necessários às FKs e consultas.
- Impedir referências cruzadas entre utilizadores, através de FKs compostas ou validação transacional no domínio.
- Preservar histórico financeiro; evitar eliminação em cascata de destinos com lançamentos associados.

Uma operação pode originar vários lançamentos, cada um com o próprio destino. Não colocar vários destinos no mesmo lançamento. Não usar associação polimórfica (`destination_type + destination_id`) para os destinos centrais do motor financeiro.

## 6. Consistência e concorrência

- Operações com vários lançamentos devem ser confirmadas numa única transação.
- Pagamento multi-fatura: uma saída total na conta, reduções por fatura e respetivas alocações são atómicas; cada redução/alocação pertence à fatura correspondente.
- Compra parcelada: operação, alocações de compra e lançamentos de obrigação são confirmados em conjunto.
- Saldo inicial de cartão: operação original única por cartão, distribuição integral por faturas e lançamentos de obrigação confirmados em conjunto.
- Saldo inicial de conta: operação original única por conta e lançamento realizado na própria conta; não é receita/despesa nem saldo manual mutável.
- Redistribuição e reversão: efeitos corretivos e relações de rastreabilidade são atómicos; não alteram lançamentos confirmados.
- Validações que abrangem várias linhas exigem lógica de domínio/transação.
- Bloqueios seguem ordem consistente; valores disponíveis são recalculados dentro da transação. Tratar deadlocks com repetição segura.
- Chaves de idempotência e constraints de unicidade impedem repetição de pagamentos, materialização de ocorrências e confirmação de compras.
- Tarefas assíncronas não podem quebrar a atomicidade dos efeitos financeiros imediatos.

## 7. Persistência, desempenho e infraestrutura

- MySQL 8.4 LTS com InnoDB é a base de dados principal, tanto para desenvolvimento como para produção e testes financeiros críticos. Não manter SQLite como default de referência para os testes que dependem de semântica MySQL (constraints, índices, locks, concorrência).
- Índices devem ser orientados a consultas reais; evitar N+1 e aplicar paginação adequada.
- Saldos derivados podem ser armazenados como otimização apenas se forem reconstruíveis e reconciliáveis. Não introduzir cache persistente de saldo sem garantia de consistência financeira.
- Não introduzir Redis, Elasticsearch, microserviços ou orquestração de monorepo sem necessidade demonstrada e decisão aprovada.
- Scheduler, filas, backups, recuperação e observabilidade serão definidos após auditoria dos requisitos operacionais, sem antecipar infraestrutura não necessária.

## 8. Precisão monetária — ARC-003

**Estado: aprovado para o núcleo financeiro.** Todos os valores monetários persistidos usam `DECIMAL(19,4)`. A aplicação usa aritmética decimal exata; `float` e `double` são proibidos em cálculos financeiros.

- Quatro casas decimais são a escala canónica persistida.
- Valores com mais de quatro casas são rejeitados; não há truncamento silencioso.
- Somatórios, saldos, alocações, pagamentos e reversões são calculados sem arredondamento intermédio.
- Operação multi-linha só é confirmada quando as somas coincidem exatamente na escala canónica.
- Divisões não exatas distribuem o resto em unidades de `0,0001`, por ordem determinística.
- Apresentação monetária a duas casas usa arredondamento half-up, sem alterar valores persistidos/cálculos.

## 9. Segurança e isolamento

- Toda leitura/escrita de dados financeiros é limitada ao utilizador autenticado.
- Validar autorização no servidor; não confiar em identificadores enviados pela UI.
- Dados bancários e credenciais não entram em logs, fixtures públicas, screenshots ou documentação.
- Segredos vivem em variáveis de ambiente/secret stores, nunca no Git.
- Endpoints de mutação financeira exigem validação, transação e idempotência quando aplicável.
- Autenticação Web e tokens API mobile serão verificados na fundação; não presumir que o fluxo de sessão Web e o fluxo de API são idênticos.

## 10. Testes, factories, seeders e QA

- Testes automatizados usam factories/builders/fixtures isolados; não dependem de seeders manuais globais.
- Seeders de QA guiado são separados dos seeders comuns, determinísticos, sintéticos, idempotentes e executáveis apenas em ambientes/base de dados próprios para QA.
- Os cenários manuais têm pré-condições e resultados esperados calculados a partir das regras aprovadas antes da implementação.
- Um cenário contém 3–7 passos curtos como referência; cada passo tem uma ação principal e um resultado esperado. Cenários mais longos são divididos.
- A política completa e o formato obrigatório estão em [07 — Política de testes, seeders e QA guiado](07-politica-testes-seeders-qa.md).
- Nunca executar seeders de QA nem resets destrutivos numa base de produção ou com dados reais.

## 11. Auditoria técnica

Antes de alterar uma área:
- Inspecionar o módulo e os seus consumidores, não apenas o ficheiro pedido.
- Identificar duplicação, estado derivável, acoplamento, responsabilidades misturadas, APIs obsoletas, acessibilidade, segurança e violações da stack.
- Corrigir problemas locais relacionados e de baixo risco; registar os restantes como findings.
- Testar invariantes e regressões relevantes, além do lint/build.
- Rever o diff final e documentar comandos/resultados reais.

A conformidade documental não substitui verificação no código. Um modelo ER aprovado não prova que migrations e constraints correspondam; confirmar sempre no código e testes.

## 12. Referências técnicas oficiais

- [Laravel 13 — documentação](https://laravel.com/docs/13.x)
- [Laravel React Starter Kit](https://laravel.com/docs/13.x/starter-kits)
- [Inertia.js — documentação](https://inertiajs.com/)
- [React — documentação](https://react.dev/)
- [Material UI — documentação](https://mui.com/material-ui/getting-started/)
- [MySQL 8.4 — documentação](https://dev.mysql.com/doc/refman/8.4/en/)
- [MySQL 8.4 — Foreign Key Constraints](https://dev.mysql.com/doc/refman/8.4/en/create-table-foreign-keys.html)
- [MySQL 8.4 — CHECK Constraints](https://dev.mysql.com/doc/refman/8.4/en/create-table-check-constraints.html)

Consultar documentação correspondente à versão efetivamente instalada sempre que existir dúvida sobre uma API, compatibilidade ou prática.

## 13. Itens pendentes de validação arquitetural

- Autenticação/sessões Web com Inertia e autenticação por token para clientes API/mobile.
- Alojamento, deploy, ambientes, domínio e pipeline.
- Versões patch e lockfiles PHP/Node, após criação do Starter Kit.
- Scheduler/filas para recorrências e outros processos que comprovadamente exijam execução assíncrona.
- Estratégia de backup, restauração e observabilidade.
- Estratégia de snapshots/checkpoints de saldo apenas quando métricas demonstrem necessidade.

