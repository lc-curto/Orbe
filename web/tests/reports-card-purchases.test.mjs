import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import * as ts from 'typescript'

const source = await readFile(new URL('../src/features/reports/utils.ts', import.meta.url), 'utf8')
const javascript = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
const reports = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`)
const { dailyTotalsForMonth, expensesByCategory, totalsFor } = reports

const category = { name: 'Alimentação' }
const purchase = {
  operation_type: 'PURCHASE',
  state: 'REALIZED',
  amount: '100.0000',
  effective_at: '2026-10-15T12:00:00',
  installments_count: 3,
  category,
}

test('realized card purchase is reported once at full amount and its selected category', () => {
  assert.deepEqual(totalsFor([purchase]), { income: 0, expenses: 100 })
  assert.deepEqual(expensesByCategory([purchase]), [['Alimentação', 100]])
})

test('card purchase is placed on its purchase date in daily evolution', () => {
  const daily = dailyTotalsForMonth([purchase], '2026-10')
  assert.equal(daily[14].expenses, 100)
  assert.equal(daily.reduce((sum, item) => sum + item.expenses, 0), 100)
})

test('invoice payment is not counted as another expense alongside the purchase', () => {
  const payment = {
    operation_type: 'INVOICE_PAYMENT',
    state: 'REALIZED',
    amount: '100.0000',
    effective_at: '2026-11-10T12:00:00',
    category: null,
  }
  assert.deepEqual(totalsFor([purchase, payment]), { income: 0, expenses: 100 })
  assert.deepEqual(expensesByCategory([purchase, payment]), [['Alimentação', 100]])
})
