import assert from 'node:assert/strict'
import test from 'node:test'
import { dashboardCardSummary } from '../src/features/dashboard/utils.ts'
import { readFile } from 'node:fs/promises'

const appSource = await readFile(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
const sectionsSource = await readFile(new URL('../src/features/dashboard/components/DashboardSections.tsx', import.meta.url), 'utf8')

const card = (id, name, status = 'ACTIVE') => ({ id, name, status, credit_limit: '1000.0000', summary: { used_amount: '0.0000', available_amount: '1000.0000' } })
const invoice = (id, cardId, periodEnd, openAmount, cycleState = 'OPEN') => ({
  id, card_id: cardId, period_start: periodEnd.slice(0, 7) + '-01', period_end: periodEnd, due_date: periodEnd,
  cycle_state: cycleState, summary: { obligation_amount: openAmount, paid_amount: '0.0000', open_amount: openAmount },
})

test('dashboard card summary totals only current-month invoices for active cards', () => {
  const result = dashboardCardSummary(
    [card(1, 'Cartão A'), card(2, 'Cartão B'), card(3, 'Cartão C'), card(4, 'Cartão encerrado', 'CLOSED')],
    [
      invoice(11, 1, '2026-12-31', '10.1000'),
      invoice(12, 1, '2027-01-31', '90.0000'),
      invoice(13, 2, '2026-12-31', '0.0000', 'PAID'),
      invoice(14, 3, '2026-12-31', '5.2500'),
      invoice(15, 3, '2026-12-31', '25.0000', 'CANCELLED'),
      invoice(16, 4, '2026-12-31', '50.0000'),
    ],
    '2026-12',
  )
  assert.deepEqual(result.cards.map((row) => row.card.name), ['Cartão A', 'Cartão B', 'Cartão C'])
  assert.deepEqual(result.cards.map((row) => row.openAmount), ['10.1000', '0.0000', '5.2500'])
  assert.equal(result.totalOpenAmount, '15.3500')
  assert.equal(result.openInvoiceCount, 2)
  assert.equal(result.cards[0].invoices.length, 1)
  assert.equal(result.cards[2].invoices.length, 1)
})

test('dashboard card summary uses integer money arithmetic for sums', () => {
  const result = dashboardCardSummary([card(1, 'A'), card(2, 'B')], [
    invoice(1, 1, '2026-12-31', '0.1000'),
    invoice(2, 2, '2026-12-31', '0.2000'),
  ], '2026-12')
  assert.equal(result.totalOpenAmount, '0.3000')
})

test('dashboard receives all cards and renders a capped multi-card summary', () => {
  assert.equal((appSource.match(/cards=\{dashboardCards\} invoices=\{dashboardInvoices\}/g) ?? []).length, 2)
  assert.match(sectionsSource, /dashboardCardSummary\(cards, invoices, periodMonth\)/)
  assert.match(sectionsSource, /cardSummary\.cards\.slice\(0, 3\)/)
  assert.match(sectionsSource, /cardSummary\.totalOpenAmount/)
  assert.match(sectionsSource, /cardSummary\.openInvoiceCount/)
})
