# 00 — Guia de documentação e decisões

> Índice obrigatório para agentes, colaboradores e responsáveis de produto. Explica onde procurar cada decisão, qual documento é a fonte principal e como manter a documentação coerente.

## 1. Objetivo

A documentação do Orbe é a referência de produto, regras financeiras, experiência, arquitetura e contratos. Não basta encontrar uma frase num documento: é necessário verificar se está vigente, aprovada e coerente com a fonte principal daquele assunto.

Este guia não cria requisitos funcionais nem substitui os documentos de domínio. Define a organização e a governação da documentação.

## 2. Documentos e fontes principais

| Ficheiro | Fonte principal para | Não deve ser usado para |
|---|---|---|
| `AGENTS.md` | Processo obrigatório, gates, segurança, regras para agentes e colaboradores | Definir requisitos de produto ou contratos de domínio |
| `README.md` | Introdução, stack resumida, pré-requisitos, instalação, execução e índice documental | Repetir especificações detalhadas |
| `docs/01-produto-e-funcionalidades.md` | Objetivos, âmbito, funcionalidades, requisitos, critérios de aceitação e decisões de produto | Definir detalhes de implementação interna ou duplicar regras financeiras |
| `docs/02-regras-financeiras.md` | Invariantes financeiras, cálculos, semântica de saldos, lançamentos, obrigações e projeções | Definir layout ou contratos HTTP |
| `docs/03-interface-e-formularios.md` | Navegação, estrutura de páginas, modos, componentes visuais, formulários, estados de interface, acessibilidade e QA visual | Alterar silenciosamente regras financeiras |
| `docs/04-arquitetura-modelo-e-auditoria.md` | Stack, arquitetura, fronteiras dos módulos, modelo ER/UML, persistência, segurança, desempenho e auditorias | Decidir experiência de produto sem aprovação |
| `docs/05-estado-e-plano.md` | Estado atual, decisões pendentes, cronograma, fases, PRs, CI, QA e registo histórico | Ser fonte alternativa de requisitos ou contrariar os documentos de origem |
| `docs/06-contratos-api.md` | Endpoints, payloads, validações HTTP, respostas, erros, idempotência e contratos de leitura/escrita | Ser fonte independente de regras financeiras ou de UI |

## 3. Precedência e resolução de conflitos

A precedência depende do assunto:
1. Processo de trabalho e segurança: `AGENTS.md`.
2. Requisitos e âmbito do produto: `docs/01`.
3. Semântica e invariantes financeiras: `docs/02`.
4. Comportamento e apresentação da interface: `docs/03`.
5. Arquitetura e tecnologia: `docs/04`.
6. Contratos técnicos HTTP: `docs/06`.
7. Estado, sequência e cronograma: `docs/05`.

Um documento secundário não pode redefinir a matéria cuja fonte principal está noutro documento. Exemplo: uma descrição histórica em docs/05 não altera uma regra financeira aprovada em docs/02; um payload em docs/06 não altera por si só a semântica financeira do campo.

Se duas fontes principais do mesmo assunto entrarem em conflito:
- não escolher silenciosamente a frase mais conveniente ou mais recente;
- identificar os requisitos em conflito e os documentos/linhas envolvidos;
- registar a pendência em docs/05 com impacto e critério de decisão;
- suspender apenas a implementação afetada até aprovação explícita;
- após decisão, atualizar a fonte principal, os documentos dependentes e marcar a especificação anterior como substituída.

## 4. Estados de decisão

Usar termos consistentes:
- **Proposto:** sugestão ainda não aprovada.
- **Em análise:** está a ser avaliado; não autoriza implementação definitiva.
- **Pendente de decisão:** exige decisão explícita do responsável de produto.
- **Aprovado:** decisão explícita registada na fonte principal.
- **Substituído:** deixou de vigorar; manter referência para rastreabilidade.
- **Implementado:** existe código na branch indicada; ainda não significa integração.
- **Integrado:** código incorporado na branch de referência.
- **CI aprovado:** workflows exigidos passaram no commit referido.
- **QA aprovado:** critérios manuais/funcionais/visuais aplicáveis foram verificados e aprovados.
- **Concluído:** critérios de implementação, integração, CI e QA exigidos foram satisfeitos.

Não usar “feito”, “resolvido” ou “concluído” como sinónimos de especificado ou implementado parcialmente.

## 5. Como registar uma decisão

Toda decisão material deve:
1. Ter um ID estável quando fizer sentido.
2. Descrever contexto/problema e decisão em linguagem testável.
3. Identificar estado, data e responsável/aprovação.
4. Registar impacto em produto, interface, domínio, arquitetura, API, dados, testes e migração.
5. Atualizar a fonte principal e todos os documentos dependentes.
6. Registar em docs/05 o estado e a evidência; não criar atas por conversa.
7. Marcar explicitamente a decisão antiga como substituída, preservando o histórico.

Sugestões técnicas devem ser identificadas como propostas até aprovação. Não converter recomendações do agente em decisões de produto por omissão.

## 6. Manutenção e sincronização

Uma alteração aprovada em requisito, regra financeira, UI, arquitetura ou contrato exige atualização documental na mesma PR ou no mesmo conjunto de alterações, antes da conclusão:
- fonte principal;
- docs/05 com estado/validação;
- README ou AGENTS se a alteração afetar onboarding ou regras de trabalho;
- demais documentos com referências dependentes.

A documentação deve ser revista contra o código, os testes e os workflows do checkpoint indicado. Não afirmar que uma funcionalidade está integrada com base em registo histórico se o commit de referência não a contém.

Os documentos devem privilegiar uma definição vigente por tema. O histórico é permitido quando está claramente identificado como histórico, com data, PR/commit e indicação de substituição.

## 7. Leitura obrigatória antes de implementar

Antes de alterar qualquer ficheiro:
1. Ler integralmente `AGENTS.md` e `README.md`.
2. Consultar este guia.
3. Consultar `docs/05-estado-e-plano.md` para baseline, estado e decisões pendentes.
4. Ler os documentos de origem dos requisitos afetados.
5. Consultar contratos API e arquitetura quando houver impacto.
6. Confirmar no repositório se os estados de implementação e versões continuam atuais.

Se algum documento estiver ausente, desatualizado ou contraditório, registar a lacuna e não inventar o requisito.

## 8. Índice

- [01 — Produto e funcionalidades](01-produto-e-funcionalidades.md)
- [02 — Regras financeiras](02-regras-financeiras.md)
- [03 — Interface e formulários](03-interface-e-formularios.md)
- [04 — Arquitetura, modelo e auditoria](04-arquitetura-modelo-e-auditoria.md)
- [05 — Estado e plano](05-estado-e-plano.md)
- [06 — Contratos da API](06-contratos-api.md)
- [07 — Política de testes, seeders e QA guiado](07-politica-testes-seeders-qa.md)
- [AGENTS.md](../AGENTS.md)
- [README.md](../README.md)


## 9. Estado da consolidação documental — 2026-12-19

Foi publicada uma posição atualizada de arquitetura e cronograma em docs/05 e as fontes principais de produto, regras financeiras, interface e arquitetura foram alinhadas com a nova direção Laravel React Starter Kit + Inertia + MUI.

Esta atualização não significa que toda a documentação histórica de docs/05 e docs/06 tenha sido auditada linha por linha nem que todos os fluxos funcionais estejam prontos para implementação. Antes da Fase 1:
- completar a revisão dos contratos API contra o código que existe no checkpoint;
- resolver a especificação funcional consolidada de Movimentos em docs/01/03;
- rever docs/06 para separar contratos vigentes, contratos históricos e propostas antigas;
- confirmar a organização física e autenticação depois de criar a fundação Starter Kit;
- atualizar o README e AGENTS sempre que a nova estrutura real divergir das referências de arquitetura.

