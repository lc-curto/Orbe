import assert from 'node:assert/strict'
import test from 'node:test'
import { purchaseAllocationForInvoice, purchaseAllocationForMonth, purchaseAllocationForMonthExact, purchaseInstallmentLabelForInvoice, purchaseInstallmentLabelForMonth, purchaseOriginalDateForMonth, purchaseInstallmentDateForInvoice, purchaseInstallmentDateForMonth, groupOperationsByDate, dashboardRecentOperations } from '../src/features/movements/utils.ts'
import { readFile } from 'node:fs/promises'

const dashboardSections = await readFile(new URL('../src/features/dashboard/components/DashboardSections.tsx', import.meta.url), 'utf8')

const purchase = {
  state: 'REALIZED',
  operation_type: 'PURCHASE',
  purchased_at: '2026-11-30',
  transaction_at: '2026-11-30',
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

test('movement month without a matching cycle does not show another month installment', () => {
  assert.equal(purchaseAllocationForMonth(purchase, '2026-10'), null)
  assert.equal(purchaseAllocationForMonthExact(purchase, '2026-10'), null)
})

test('invoice detail amount is exact and does not use floating-point arithmetic', () => {
  assert.equal(purchaseAllocationForInvoice(purchase, 11), '33.3400')
  assert.equal(purchaseAllocationForInvoice(purchase, 12), '33.3300')
  assert.equal(purchaseAllocationForInvoice(purchase, 999), null)
  assert.equal(purchaseInstallmentLabelForInvoice(purchase, 11), '1/3')
  assert.equal(purchaseInstallmentLabelForInvoice(purchase, 12), '2/3')
  assert.equal(purchaseInstallmentLabelForInvoice(purchase, 13), '3/3')
  assert.equal(purchaseInstallmentLabelForMonth(purchase, '2026-12'), '2/3')
  assert.equal(purchaseInstallmentDateForInvoice(purchase, 11), '2026-11-30')
  assert.equal(purchaseInstallmentDateForInvoice(purchase, 12), '2026-12-30')
  assert.equal(purchaseInstallmentDateForInvoice(purchase, 13), '2027-01-30')
  assert.equal(purchaseInstallmentDateForMonth(purchase, '2026-12'), '2026-12-30')
  assert.equal(purchaseOriginalDateForMonth(purchase, '2026-12'), '2026-11-30')
  assert.equal(groupOperationsByDate([purchase], '2026-12')[0].key, '2026-12-30')
})

test('dashboard preview uses the installment allocated to the selected month only', () => {
  assert.equal(purchaseAllocationForMonthExact(purchase, '2026-11'), '33.3400')
  assert.equal(purchaseAllocationForMonthExact(purchase, '2026-12'), '33.3300')
  assert.equal(purchaseAllocationForMonthExact(purchase, '2026-10'), null)
  assert.match(dashboardSections, /purchaseAllocationForMonthExact\(operation, periodMonth\)/)
  assert.match(dashboardSections, /amountOverride=\{operation\.operation_type === 'PURCHASE' \? purchaseAllocationForMonthExact/)
})


test('installment dates preserve the purchase day and clamp month overflow', () => {
  const endOfMonthPurchase = { ...purchase, purchased_at: '2027-01-31', transaction_at: '2027-01-31', entries: [
    { id: 21, invoice_id: 21, amount: '33.3400', invoice: { period_end: '2027-01-31', due_date: '2027-02-10' } },
    { id: 22, invoice_id: 22, amount: '33.3300', invoice: { period_end: '2027-02-28', due_date: '2027-03-10' } },
    { id: 23, invoice_id: 23, amount: '33.3300', invoice: { period_end: '2027-03-31', due_date: '2027-04-10' } },
  ] }
  assert.equal(purchaseInstallmentDateForInvoice(endOfMonthPurchase, 21), '2027-01-31')
  assert.equal(purchaseInstallmentDateForInvoice(endOfMonthPurchase, 22), '2027-02-28')
  assert.equal(purchaseInstallmentDateForInvoice(endOfMonthPurchase, 23), '2027-03-31')
})

test('dashboard recent movements use purchase date and exclude future transactions before selecting four', () => {
  const futureInstallment = { ...purchase, id: 33 }
  const todayOperation = { ...purchase, id: 32, operation_type: 'EXPENSE', effective_at: '2026-12-01T10:00:00Z', transaction_at: '2026-12-01T10:00:00Z', entries: [] }
  const olderOperation = { ...purchase, id: 31, operation_type: 'EXPENSE', effective_at: '2026-11-30T10:00:00Z', transaction_at: '2026-11-30T10:00:00Z', entries: [] }

  const futurePurchase = { ...purchase, id: 34, transaction_at: '2026-12-02T10:00:00Z', purchased_at: '2026-12-02' }
  const result = dashboardRecentOperations([futureInstallment, olderOperation, todayOperation, futurePurchase], '2026-12', '2026-12-01')
  assert.deepEqual(result.map((operation) => operation.id), [32, 33, 31])
  assert.equal(result.some((operation) => operation.id === 34), false)
})

test('dashboard recent movements sorts by display date and caps at four', () => {
  const operations = ['2026-11-28', '2026-12-01', '2026-11-30', '2026-11-29', '2026-11-27'].map((date, index) => ({
    ...purchase,
    id: index + 1,
    operation_type: 'EXPENSE',
    effective_at: date + 'T10:00:00Z',
    transaction_at: date + 'T10:00:00Z',
    entries: [],
  }))
  assert.deepEqual(dashboardRecentOperations(operations, '2026-12', '2026-12-01').map((operation) => operation.id), [2, 3, 4, 1])
})
