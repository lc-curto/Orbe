import assert from 'node:assert/strict'
import test from 'node:test'
import { buildRouteDayDetailItems, hasRouteDayMovements } from '../src/features/financial-route/components/routeDayDetails.ts'

const operation = (id, type = 'EXPENSE', date = '2026-12-10', classification = null) => ({
  id, operation_type: type, transaction_at: date + 'T12:00:00Z',
  category: classification ? { classification } : null,
})
const occurrence = (id, nature = 'EXPENSE', date = '2026-12-10', classification = null) => ({
  id, scheduled_at: date + 'T09:00:00Z', schedule: { nature },
  category: classification ? { classification } : null,
})
const invoice = (id, dueDate = '2026-12-10') => ({
  id, due_date: dueDate, period_end: dueDate, summary: { open_amount: '50.00' },
})

test('unifica e ordena operações, recorrências e faturas por data', () => {
  const items = buildRouteDayDetailItems({
    operations: [operation(1, 'EXPENSE', '2026-12-12'), operation(2, 'INCOME', '2026-12-08')],
    recurrenceOccurrences: [occurrence(3, 'EXPENSE', '2026-12-11')],
    invoices: [invoice(4, '2026-12-10')],
    filter: 'ALL',
  })
  assert.deepEqual(items.map((item) => [item.type, item.id]), [
    ['operation', 1], ['occurrence', 3], ['invoice', 4], ['operation', 2],
  ])
})

test('paginação considera cada tipo uma única vez no total', () => {
  const items = buildRouteDayDetailItems({
    operations: Array.from({ length: 19 }, (_, i) => operation(i + 1)),
    recurrenceOccurrences: [occurrence(20), occurrence(21)],
    invoices: [invoice(22)],
    filter: 'ALL',
  })
  assert.equal(items.length, 22)
  assert.equal(items.slice(0, 20).length + items.slice(20, 40).length, 22)
  assert.equal(new Set(items.map((item) => item.type + ':' + item.id)).size, 22)
})

test('mantém os critérios dos filtros de receitas e ajustes', () => {
  const input = {
    operations: [operation(1, 'INCOME'), operation(2, 'EXPENSE'), operation(3, 'ACCOUNT_OPENING_BALANCE')],
    recurrenceOccurrences: [occurrence(4, 'INCOME'), occurrence(5, 'EXPENSE')],
    invoices: [invoice(6)],
  }
  assert.deepEqual(buildRouteDayDetailItems({ ...input, filter: 'INCOME' }).map((item) => item.id), [1, 4])
  assert.deepEqual(buildRouteDayDetailItems({ ...input, filter: 'ADJUSTMENTS' }).map((item) => item.id), [3])
})

test('dias com apenas recorrências são identificados respeitando o fluxo', () => {
  const day = {
    operations: [], invoices: [], recurrenceOccurrences: [occurrence(1, 'INCOME')],
    overdueItems: [], date: '2026-12-10', income: '100.00', expenses: '0.00', balance: '100.00',
  }
  assert.equal(hasRouteDayMovements(day, 'ALL'), true)
  assert.equal(hasRouteDayMovements(day, 'INCOME'), true)
  assert.equal(hasRouteDayMovements(day, 'EXPENSE'), false)
})

test('classificação fixa e variável filtra receitas, despesas e recorrências pela categoria', () => {
  const input = {
    operations: [
      operation(1, 'EXPENSE', '2026-12-10', 'FIXED'),
      operation(2, 'INCOME', '2026-12-10', 'VARIABLE'),
      operation(3, 'EXPENSE', '2026-12-10', null),
    ],
    recurrenceOccurrences: [
      occurrence(4, 'EXPENSE', '2026-12-10', 'FIXED'),
      occurrence(5, 'INCOME', '2026-12-10', 'VARIABLE'),
      occurrence(6, 'EXPENSE', '2026-12-10', null),
    ],
    invoices: [invoice(7)],
  }

  assert.deepEqual(buildRouteDayDetailItems({ ...input, filter: 'FIXED' }).map((item) => item.id), [1, 4])
  assert.deepEqual(buildRouteDayDetailItems({ ...input, filter: 'VARIABLE' }).map((item) => item.id), [2, 5])
})
