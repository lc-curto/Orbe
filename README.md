# Orbe — Gestão financeira pessoal

O Orbe é uma aplicação de gestão financeira pessoal, organizada num monorepo. Este repositório contém atualmente o backend Laravel, a aplicação web React e a documentação funcional e técnica. A aplicação mobile está prevista na arquitetura aprovada, mas ainda não faz parte do código disponível neste repositório.

## Estrutura

- `backend/` — aplicação Laravel, domínio financeiro, persistência e testes. A estrutura Web final será consolidada com o Laravel React Starter Kit.
- `resources/js/` — destino da aplicação React/Inertia na fundação Laravel, organizado por funcionalidades segundo a estrutura oficial do Starter Kit.
- `docs/` — decisões de produto, regras financeiras, interface, arquitetura, estado, contratos API e governação documental.
- `AGENTS.md` — regras de trabalho e desenvolvimento do projeto.

## Estado do projeto

- O checkpoint de referência da `main` é o commit `519319cca7b4e278da6048bb3145491204bf18dc`, após a PR #37.
- A nova Web ainda está em fase de consolidação documental/fundação; não tratar a antiga SPA React/Vite como arquitetura vigente.
- As regras financeiras e implementações do domínio anterior são ativos a auditar e reaproveitar seletivamente, não autorização para copiar todo o frontend/backend sem revisão.
- A aplicação mobile está prevista para fase posterior e não faz parte da fundação Web inicial.

A posição detalhada, pendências e cronograma estão em [docs/05 — Estado e plano](docs/05-estado-e-plano.md).

## Regra de desenvolvimento — refatoração oportuna

A refatoração local segura e a conformidade com as boas práticas da stack são obrigatórias em toda alteração. Não perpetuar duplicação, estado derivável, padrões obsoletos ou estilos contraditórios apenas porque não foram mencionados no pedido. Aplicar os Gates A/B/C de [AGENTS.md](AGENTS.md), os padrões da arquitetura ([docs/04](docs/04-arquitetura-modelo-e-auditoria.md)) e as regras de UI ([docs/03](docs/03-interface-e-formularios.md)). Mudanças estruturais ou de comportamento devem ser separadas, justificadas e registadas; findings relevantes não corrigidos impedem declarar a tarefa concluída.

## Requisitos de desenvolvimento

- PHP `^8.3` e Composer.
- Node.js e npm compatíveis com as dependências Vite/TypeScript do projeto.
- Base de dados suportada pela configuração Laravel. O `.env.example` do backend usa SQLite por omissão; também é possível configurar MySQL.

## Executar localmente

### 1. Backend

No PowerShell, a partir da raiz do repositório:

```powershell
cd backend
composer install

if (-not (Test-Path .env)) {
    Copy-Item .env.example .env
}

if (-not (Select-String -Path .env -Pattern '^APP_KEY=base64:.+' -Quiet)) {
    php artisan key:generate
}
```

Confirma a configuração de base de dados em `backend/.env`. Com a configuração SQLite por omissão, cria o ficheiro se ainda não existir (a partir de `backend/`):

```powershell
if (-not (Test-Path database/database.sqlite)) {
    New-Item -ItemType File database/database.sqlite | Out-Null
}
```

Se usares MySQL, define `DB_CONNECTION=mysql`, host, porta, nome da base de dados, utilizador e palavra-passe.

Executa as migrations e inicia a API:

```powershell
php artisan migrate
php artisan serve
```

A API fica normalmente disponível em `http://127.0.0.1:8000/api`.

### 2. Aplicação web

Abre outro terminal na raiz do repositório:

```powershell
cd web

if (-not (Test-Path .env)) {
    Copy-Item .env.example .env
}

npm install
npm run dev
```

O `web/.env.example` define `VITE_API_BASE_URL=http://127.0.0.1:8000/api`. Ajusta-o se a API estiver noutro endereço. A aplicação Vite fica normalmente em `http://localhost:5173`.

## Testes e validação

Backend, a partir de `backend/`:

```powershell
php artisan test
./vendor/bin/pint --test
```

Web, a partir de `web/`:

```powershell
npm run lint
npm run build
```

O Pint global pode identificar problemas de estilo preexistentes fora dos ficheiros de uma alteração. Para validar um conjunto de alterações sem formatar código não relacionado, executa `pint --test` apenas nos ficheiros modificados.

## Documentação

Ler [AGENTS.md](AGENTS.md) e [docs/00 — Guia de documentação](docs/00-guia-de-documentacao.md) antes de qualquer alteração. O guia identifica a fonte principal de cada requisito e a precedência documental.

| Documento | Conteúdo |
|---|---|
| [00 — Guia de documentação](docs/00-guia-de-documentacao.md) | Fontes principais, precedência, estados de decisão e sincronização |
| [01 — Produto e funcionalidades](docs/01-produto-e-funcionalidades.md) | Âmbito, requisitos, funcionalidades e critérios de aceitação |
| [02 — Regras financeiras](docs/02-regras-financeiras.md) | Invariantes, cálculos, estados financeiros e projeções |
| [03 — Interface e formulários](docs/03-interface-e-formularios.md) | Navegação, área Financeiro, modos, páginas e formulários |
| [04 — Arquitetura, modelo e auditoria](docs/04-arquitetura-modelo-e-auditoria.md) | Stack, arquitetura, dados, integridade e auditoria técnica |
| [05 — Estado e plano](docs/05-estado-e-plano.md) | Baseline, decisões, cronograma, fases, pendências e validações |
| [06 — Contratos da API](docs/06-contratos-api.md) | Contratos de operações, transferências, cartões, faturas e recorrências |
| [07 — Política de testes, seeders e QA](docs/07-politica-testes-seeders-qa.md) | Seeders de teste, cenários reproduzíveis e QA guiado com passos curtos e resultados esperados |

A documentação é a referência do projeto. Atualizar a fonte principal e as referências afetadas na mesma PR; não criar documentos paralelos por página, contrato ou etapa.
