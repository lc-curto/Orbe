# Orbe — Gestão financeira pessoal

O Orbe é uma aplicação de gestão financeira pessoal. Este repositório preserva o domínio financeiro, o código anterior e a documentação necessária à reconstrução controlada da aplicação Web.

## Estado atual

- Baseline de código escolhido: commit `519319cca7b4e278da6048bb3145491204bf18dc`, após a PR #37.
- A branch `main` recebeu posteriormente commits de consolidação documental.
- O repositório ainda contém a implementação anterior dividida em `backend/` e `web/`. A Web antiga é referência para auditoria e reaproveitamento seletivo, não a arquitetura-alvo.
- A nova Web baseada no Laravel React Starter Kit ainda não foi criada.
- Não copiar o frontend antigo integralmente nem assumir que o backend atual está automaticamente pronto para ser transplantado.

## Stack aprovada para a nova implementação

| Camada | Tecnologia |
|---|---|
| Backend | Laravel 13, PHP, Eloquent ORM |
| Web | Laravel React Starter Kit, Inertia.js 3, React 19, TypeScript, Vite |
| UI | Material UI 9 + Emotion |
| Persistência | MySQL 8.4 LTS + InnoDB |
| Precisão monetária | DECIMAL(19,4), aritmética decimal exata |
| Mobile futuro | React Native + Expo + TypeScript |

A Web utiliza Inertia/Laravel para páginas e navegação. A API REST permanece para clientes mobile e integrações que precisem de contratos independentes. MUI é o sistema visual da nova Web; não reutilizar o Design System antigo, Bootstrap ou shadcn/ui.

## Direção do produto

A área Financeiro apresenta uma única visualização de cada vez:
- **Movimentos**
- **Rota Financeira**

A alternância é feita por um seletor deslizante de dois estados nomeados. Nunca apresentar ambas as visualizações simultaneamente. As duas continuam a usar o mesmo motor financeiro.

## Antes de qualquer trabalho

1. Ler integralmente [AGENTS.md](AGENTS.md).
2. Ler este README e [docs/00 — Guia de documentação](docs/00-guia-de-documentacao.md).
3. Consultar [docs/05 — Estado e plano](docs/05-estado-e-plano.md).
4. Ler os documentos de origem do requisito afetado.
5. Para testes e QA, seguir [docs/07 — Política de testes, seeders e QA guiado](docs/07-politica-testes-seeders-qa.md).

## Documentação

| Documento | Conteúdo |
|---|---|
| [00 — Guia de documentação](docs/00-guia-de-documentacao.md) | Fontes principais, precedência, estados de decisão e sincronização |
| [01 — Produto e funcionalidades](docs/01-produto-e-funcionalidades.md) | Âmbito, requisitos, funcionalidades e critérios de aceitação |
| [02 — Regras financeiras](docs/02-regras-financeiras.md) | Invariantes, cálculos, estados financeiros e projeções |
| [03 — Interface e formulários](docs/03-interface-e-formularios.md) | Navegação, área Financeiro, modos, páginas e formulários |
| [04 — Arquitetura, modelo e auditoria](docs/04-arquitetura-modelo-e-auditoria.md) | Stack, arquitetura, dados, integridade e auditoria técnica |
| [05 — Estado e plano](docs/05-estado-e-plano.md) | Baseline, decisões, cronograma, fases, pendências e validações |
| [06 — Contratos da API](docs/06-contratos-api.md) | Contratos HTTP e de leitura/escrita |
| [07 — Política de testes, seeders e QA guiado](docs/07-politica-testes-seeders-qa.md) | Seeders de teste, cenários reproduzíveis, passos curtos e resultados esperados |

## Execução e comandos

Os comandos de instalação, execução, migração e CI da nova aplicação serão documentados após a criação da fundação Laravel React Starter Kit e a fixação das versões reais de PHP, Node e dependências. Não assumir que os comandos da antiga separação `backend/` + `web/` representam a arquitetura nova.

