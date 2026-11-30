import assert from 'node:assert/strict'
import test from 'node:test'
import { purchaseAllocationForInvoice, purchaseAllocationForMonth, purchaseAllocationForMonthExact } from '../src/features/movements/utils.ts'
import { readFile } from 'node:fs/promises'

const dashboardSections = await readFile(new URL('../src/features/dashboard/components/DashboardSections.tsx', import.meta.url), 'utf8')

const purchase = {
  operation_type: 'PURCHASE',
  amount: '100.0000',
  entries: [
    { id: 1, invoice_id: 11, amount: '33.3400', invoice: { period_end: '2026-11-30', due_date: '2026-12-10' } },
    { id: 2, invoice_id: 12, amount: '33.3300', invoice: { period_end: '2026-12-30', due_date: '2027-01-10' } },
    { id: 3, invoice_id: 13, amount: '33.3300', invoice: { period_end: '2027-01-30', due_date: '2027-02-10' } },
  ],
}

test('monthly movement amount is the matching invoice allocation, not full purchase', () => {
  assert.equal(purchaseAllocationForMonth(purchase, '2026-11'), '33.3400')
  assert.equal(purchaseAllocationForMonth(purchase, '2026-12'), '33.3300')
})

test('movement month without a matching cycle uses the first installment, not purchase total', () => {
  assert.equal(purchaseAllocationForMonth(purchase, '2026-10'), '33.3400')
})

test('invoice detail amount is exact and does not use floating-point arithmetic', () => {
  assert.equal(purchaseAllocationForInvoice(purchase, 11), '33.3400')
  assert.equal(purchaseAllocationForInvoice(purchase, 12), '33.3300')
  assert.equal(purchaseAllocationForInvoice(purchase, 999), null)
})

test('dashboard preview uses the installment allocated to the selected month only', () => {
  assert.equal(purchaseAllocationForMonthExact(purchase, '2026-11'), '33.3400')
  assert.equal(purchaseAllocationForMonthExact(purchase, '2026-12'), '33.3300')
  assert.equal(purchaseAllocationForMonthExact(purchase, '2026-10'), null)
  assert.match(dashboardSections, /purchaseAllocationForMonthExact\(operation, periodMonth\)/)
  assert.match(dashboardSections, /amountOverride=\{operation\.operation_type === 'PURCHASE' \? purchaseAllocationForMonthExact/)
})
