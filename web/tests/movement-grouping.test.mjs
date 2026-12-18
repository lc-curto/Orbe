import assert from 'node:assert/strict'
import test from 'node:test'
import { groupOperationsByDate, purchaseAllocationForMonth, purchaseInstallmentDateForMonth, purchaseInstallmentLabelForMonth } from '../src/features/movements/utils.ts'

test('groups operations by their effective day and orders day groups newest first', () => {
  const operations = [
    { id: 1, transaction_at: '2026-11-30T08:00:00Z', effective_at: '2026-11-29T00:00:00Z', planned_at: '2026-11-28T00:00:00Z' },
    { id: 2, transaction_at: null, effective_at: '2026-11-30T15:00:00Z', planned_at: null },
    { id: 3, transaction_at: null, effective_at: null, planned_at: '2026-11-28T12:00:00Z' },
    { id: 4, transaction_at: null, effective_at: null, planned_at: null },
  ]

  const groups = groupOperationsByDate(operations)

  assert.deepEqual(groups.map((group) => group.key), ['2026-11-30', '2026-11-28', 'undated'])
  assert.deepEqual(groups[0].operations.map((operation) => operation.id), [1, 2])
  assert.deepEqual(groups[1].operations.map((operation) => operation.id), [3])
  assert.deepEqual(groups[2].operations.map((operation) => operation.id), [4])
})

test('uses the first available operation date and keeps undated operations last', () => {
  const groups = groupOperationsByDate([
    { id: 1, transaction_at: null, effective_at: '2026-11-29T12:00:00Z', planned_at: '2026-11-28T12:00:00Z' },
    { id: 2, transaction_at: null, effective_at: null, planned_at: null },
  ])

  assert.equal(groups[0].key, '2026-11-29')
  assert.equal(groups[1].key, 'undated')
})

test('groups pending account installments by their due date with other movements on that day', () => {
  const groups = groupOperationsByDate([
    { id: 11, operation_type: 'EXPENSE', state: 'PENDING', amount: '110.0000', installment: { due_at: '2026-12-20' } },
    { id: 12, operation_type: 'INCOME', state: 'PENDING', amount: '180.0000', planned_at: '2026-12-20T09:00:00Z' },
    { id: 13, operation_type: 'EXPENSE', state: 'PENDING', amount: '50.0000', planned_at: '2026-12-21T09:00:00Z' },
  ])

  assert.deepEqual(groups.map((group) => group.key), ['2026-12-21', '2026-12-20'])
  assert.deepEqual(groups[1].operations.map((operation) => operation.id), [11, 12])
})

test('shows the allocation amount and installment number for the selected invoice month', () => {
  const purchase = {
    id: 10,
    operation_type: 'PURCHASE',
    amount: '300.0000',
    installments_count: 3,
    transaction_at: '2026-11-15T12:00:00Z',
    purchase_allocations: [
      { id: 101, invoice_id: 1, amount: '100.0000', invoice: { period_end: '2026-12-31' } },
      { id: 102, invoice_id: 2, amount: '100.0000', invoice: { period_end: '2027-01-31' } },
      { id: 103, invoice_id: 3, amount: '100.0000', invoice: { period_end: '2027-02-28' } },
    ],
  }

  assert.equal(purchaseAllocationForMonth(purchase, '2027-01'), '100.0000')
  assert.equal(purchaseInstallmentLabelForMonth(purchase, '2027-01'), '2/3')
  assert.equal(purchaseInstallmentDateForMonth(purchase, '2027-01'), '2027-01-31')
  assert.equal(groupOperationsByDate([purchase], '2027-01')[0].key, '2027-01-31')
})


test('excludes technical card opening-balance records from dashboard recent movements', async () => {
  const { dashboardRecentOperations } = await import('../src/features/movements/utils.ts')
  const operations = [
    { id: 1, operation_type: 'CARD_OPENING_BALANCE', state: 'REALIZED', transaction_at: '2026-12-09T10:00:00Z' },
    { id: 2, operation_type: 'CARD_OPENING_BALANCE_ADJUSTMENT', state: 'REALIZED', transaction_at: '2026-12-09T09:00:00Z' },
    { id: 3, operation_type: 'EXPENSE', state: 'REALIZED', transaction_at: '2026-12-09T08:00:00Z' },
  ]

  assert.deepEqual(dashboardRecentOperations(operations, '2026-12', '2026-12-09').map((operation) => operation.id), [3])
})
