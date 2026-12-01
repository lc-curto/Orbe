import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

const app = await readFile(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
const header = await readFile(new URL('../src/shared/components/PageHeader.tsx', import.meta.url), 'utf8')
const modal = await readFile(new URL('../src/shared/components/PageHelpModal.tsx', import.meta.url), 'utf8')
const helpCss = await readFile(new URL('../src/shared/components/page-help.css', import.meta.url), 'utf8')
const dashboard = await readFile(new URL('../src/features/dashboard/pages/DashboardPage.tsx', import.meta.url), 'utf8')
const mobileDashboard = await readFile(new URL('../src/features/dashboard/components/MobileDashboard.tsx', import.meta.url), 'utf8')
const movements = await readFile(new URL('../src/features/movements/pages/MovementsPage.tsx', import.meta.url), 'utf8')
const reports = await readFile(new URL('../src/features/reports/pages/ReportsPage.tsx', import.meta.url), 'utf8')
const monthSelector = await readFile(new URL('../src/shared/components/MonthSelector.tsx', import.meta.url), 'utf8')

test('contextual help reuses PageHeader info control across desktop and mobile pages', () => {
  assert.ok(header.includes('{onHelpClick ? <button className="orbe-page-header-info"'))
  assert.ok(dashboard.includes('onHelpClick={onHelpClick}'))
  assert.ok(mobileDashboard.includes('onHelpClick={onHelpClick}'))
  assert.ok(movements.includes('onHelpClick={onHelpClick}'))
  assert.ok(reports.includes('onHelpClick={onHelpClick}'))
  assert.ok(app.includes('<PageHelpModal page={helpPage} onClose={closePageHelp} />'))
})

test('page help explains purpose, functionality, KPIs and relevant states in concise sections', () => {
  for (const phrase of [
    "title: 'Dashboard'",
    "title: 'Movimentos'",
    "title: 'Relatórios'",
    'Soma do saldo atual das contas ativas',
    'Rendimentos realizados no mês selecionado',
    'Ganhos menos gastos',
    'Pesquisa e filtros',
    '25 movimentos por página',
    'Pendente',
    'Realizado',
    'Cancelado',
    'Ativa cria ocorrências; pausada fica suspensa',
    'até cinco categorias',
    'A compra usa a categoria escolhida no registo',
    'contabilizada uma vez pelo valor total',
    'O pagamento da fatura não duplica a despesa',
    'Meses futuros ficam bloqueados',
  ]) assert.ok(modal.includes(phrase), `Missing help copy: ${phrase}`)
  assert.ok(modal.includes('content.sections.map'))
  assert.ok(helpCss.includes('.page-help-section'))
  assert.ok(modal.includes("event.key === 'Escape'"))
  assert.ok(modal.includes('aria-modal="true"'))
  assert.ok(modal.includes('event.target === event.currentTarget'))
})

test('reports are capped at current month and future month navigation has explanatory feedback', () => {
  assert.ok(reports.includes('maxMonth={currentMonth}'))
  assert.ok(reports.includes('nextDisabledReason="Os relatórios só estão disponíveis até ao mês atual."'))
  assert.ok(reports.includes('const isFutureMonth = month > currentMonth'))
  assert.ok(reports.includes('Relatório ainda indisponível'))
  assert.ok(reports.includes('Os relatórios estão disponíveis até'))
  assert.ok(monthSelector.includes('disabled={!canGoNext}'))
  assert.ok(monthSelector.includes('title={!canGoNext ? nextDisabledReason : undefined}'))
  assert.ok(app.includes('if (value > currentMonth)'))
  assert.ok(app.includes('Os relatórios só estão disponíveis até ao mês atual'))
})
