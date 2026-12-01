import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

const app = await readFile(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
const header = await readFile(new URL('../src/shared/components/PageHeader.tsx', import.meta.url), 'utf8')
const modal = await readFile(new URL('../src/shared/components/PageHelpModal.tsx', import.meta.url), 'utf8')
const dashboard = await readFile(new URL('../src/features/dashboard/pages/DashboardPage.tsx', import.meta.url), 'utf8')
const mobileDashboard = await readFile(new URL('../src/features/dashboard/components/MobileDashboard.tsx', import.meta.url), 'utf8')
const movements = await readFile(new URL('../src/features/movements/pages/MovementsPage.tsx', import.meta.url), 'utf8')
const reports = await readFile(new URL('../src/features/reports/pages/ReportsPage.tsx', import.meta.url), 'utf8')
const monthSelector = await readFile(new URL('../src/shared/components/MonthSelector.tsx', import.meta.url), 'utf8')

test('contextual help reuses PageHeader info control across desktop and mobile pages', () => {
  assert.match(header, /\\{onHelpClick \\? <button className="orbe-page-header-info"/)
  assert.match(dashboard, /onHelpClick={onHelpClick}/)
  assert.match(mobileDashboard, /onHelpClick={onHelpClick}/)
  assert.match(movements, /onHelpClick={onHelpClick}/)
  assert.match(reports, /onHelpClick={onHelpClick}/)
  assert.match(app, /<PageHelpModal page={helpPage} onClose={closePageHelp} \/>/)
})

test('help content gives a short, plain-language purpose for each requested page', () => {
  for (const phrase of [
    "title: 'Dashboard'",
    "title: 'Movimentos'",
    "title: 'Relatórios'",
    'Acompanhe o saldo disponível',
    'Consulte e organize os seus gastos',
    'Veja o que já aconteceu num mês',
    'categoria escolhida no registo',
    'o pagamento da fatura não conta como uma nova despesa',
  ]) assert.ok(modal.includes(phrase), `Missing help copy: ${phrase}`)
  assert.match(modal, /event.key === 'Escape'/)
  assert.match(modal, /aria-modal="true"/)
  assert.match(modal, /event.target === event.currentTarget/)
})

test('reports are capped at current month and future month navigation has explanatory feedback', () => {
  assert.match(reports, /maxMonth={currentMonth}/)
  assert.match(reports, /nextDisabledReason="Os relatórios só estão disponíveis até ao mês atual."/)
  assert.match(reports, /const isFutureMonth = month > currentMonth/)
  assert.match(reports, /Relatório ainda indisponível/)
  assert.match(reports, /Os relatórios estão disponíveis até/)
  assert.match(monthSelector, /disabled={!canGoNext}/)
  assert.match(monthSelector, /title=\\{!canGoNext \\? nextDisabledReason : undefined\\}/)
  assert.match(app, /if (value > currentMonth)/)
  assert.match(app, /Os relatórios só estão disponíveis até ao mês atual/)
})
