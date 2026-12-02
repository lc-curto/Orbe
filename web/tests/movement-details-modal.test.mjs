import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const modal = await readFile(new URL('../src/features/movements/components/MovementDetailsModal.tsx', import.meta.url), 'utf8')
const confirmation = await readFile(new URL('../src/features/movements/components/OperationConfirmationForm.tsx', import.meta.url), 'utf8')
const row = await readFile(new URL('../src/features/movements/components/MovementRow.tsx', import.meta.url), 'utf8')
const movements = await readFile(new URL('../src/features/movements/pages/MovementsPage.tsx', import.meta.url), 'utf8')
const routeDay = await readFile(new URL('../src/features/financial-route/components/RouteDayModal.tsx', import.meta.url), 'utf8')
const routePage = await readFile(new URL('../src/features/financial-route/pages/FinancialRoutePage.tsx', import.meta.url), 'utf8')
const app = await readFile(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
const styles = await readFile(new URL('../src/features/movements/styles/movement-details.css', import.meta.url), 'utf8')

test('movement detail modal shares existing edit and confirmation flows', () => {
  assert.match(modal, /ResponsiveFormContainer/)
  assert.ok(modal.includes('dirty={confirmationDirty}'))
  assert.ok(confirmation.includes('onDirtyChange?.(true)'))
  assert.ok(modal.includes('onEditOperation(operation)'))
  assert.match(modal, /OperationConfirmationForm/)
  assert.ok(confirmation.includes('onConfirm(operation.id, Number(accountId), effectiveAt)'))
  assert.ok(row.includes('onViewDetails(operation)'))
  assert.ok(row.includes('OperationConfirmationForm open={confirmOpen}'))
})

test('detail modal keeps card installment summary compact and does not fabricate audit history', () => {
  assert.match(modal, /Compra no cartão/)
  assert.match(modal, /operation.transfer_legs/)
  assert.match(modal, /movement-details-overview/)
  assert.match(modal, /movement-details-amount/)
  assert.match(modal, /movement-details-field-description/)
  assert.match(modal, /Valor total da compra/)
  assert.match(modal, /Prestação \\${index \\+ 1} de \\${allocations.length}/)
  assert.match(modal, /Fatura \\{invoiceMonth/
  assert.doesNotMatch(modal, /movement-details-installment-summary/)
  assert.doesNotMatch(modal, /fetchPurchaseInstallments/)
  assert.doesNotMatch(modal, /movement-details-panel-installments/)
  assert.match(modal, /invoices\.find/)
  assert.match(modal, /operation\.installments_count/)
  assert.match(row, /Cartão/)
  assert.match(row, /!isPurchase \? <em className/)
  assert.match(modal, /não disponibiliza o histórico de eventos/)
  assert.match(modal, /operation\.notes/)
  assert.match(modal, /Não existem observações registadas/)
  assert.match(styles, /movement-details-notes/)
  assert.match(styles, /movement-details-overview-meta/)
  assert.match(styles, /movement-details-fields \.movement-details-field-description/)
})

test('Movements and Financial Route use the same operation detail callback', () => {
  assert.match(routeDay, /\['PURCHASE', 'PURCHASE_REFUND', 'PURCHASE_REVERSAL', 'CARD_OPENING_BALANCE'\]\.includes\(operation\.operation_type\)/)
  assert.match(app, /confirmDiscardOpenOverlay/)
  assert.doesNotMatch(app, /document\.querySelector\('\[role="dialog"\]\[aria-modal="true"\]'\)/)
  assert.match(movements, /onViewDetails={onViewOperation}/)
  assert.match(routeDay, /onViewDetails={onViewOperation}/)
  assert.match(routePage, /onViewOperation={onViewOperation}/)
})

test('detail view includes responsive mobile layout and accessible tabs', () => {
  assert.match(modal, /role="tablist"/)
  assert.ok(modal.includes('aria-selected={activeTab === tab}'))
  assert.ok(modal.includes('ArrowRight'))
  assert.ok(modal.includes('tabIndex={activeTab === tab ? 0 : -1}'))
  assert.ok(styles.includes('@media (max-width: 520px)'))
  assert.match(styles, /movement-details-fields/)
})


test('Financial Route daily details use the projection read model for all filters', () => {
  assert.match(routePage, /operations=\{activeDay\.operations\}/)
  assert.match(routeDay, /const detailOperations = useMemo\(\(\) => \[\.\.\.operations\]/)
  assert.match(routeDay, /filter === 'INCOME'\) return operation\.operation_type === 'INCOME'/)
  assert.match(routeDay, /filter === 'ADJUSTMENTS'\) return operation\.operation_type === 'ACCOUNT_OPENING_BALANCE'/)
  assert.match(routeDay, /Saldo inicial/)
  assert.match(routeDay, /route-detail-adjustment/)
  assert.doesNotMatch(routeDay, /fetchOperationsPage/)
})
