import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const modal = await readFile(new URL('../src/features/movements/components/MovementDetailsModal.tsx', import.meta.url), 'utf8')
const confirmation = await readFile(new URL('../src/features/movements/components/OperationConfirmationForm.tsx', import.meta.url), 'utf8')
const formContainer = await readFile(new URL('../src/features/movements/components/MovementForm.tsx', import.meta.url), 'utf8')
const row = await readFile(new URL('../src/features/movements/components/MovementRow.tsx', import.meta.url), 'utf8')
const movements = await readFile(new URL('../src/features/movements/pages/MovementsPage.tsx', import.meta.url), 'utf8')
const routeDay = await readFile(new URL('../src/features/financial-route/components/RouteDayModal.tsx', import.meta.url), 'utf8')
const routePage = await readFile(new URL('../src/features/financial-route/pages/FinancialRoutePage.tsx', import.meta.url), 'utf8')
const app = await readFile(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
const styles = await readFile(new URL('../src/features/movements/styles/movement-details.css', import.meta.url), 'utf8')

test('movement detail modal reuses the existing edit and confirmation flows', () => {
  assert.match(modal, /ResponsiveFormContainer/)
  assert.ok(modal.includes('dirty={confirmationDirty}'))
  assert.ok(confirmation.includes('onDirtyChange?.(true)'))
  assert.ok(modal.includes('onEditOperation(operation)'))
  assert.match(modal, /OperationConfirmationForm/)
  assert.ok(confirmation.includes('onConfirm(operation.id, Number(accountId), effectiveAt)'))
  assert.ok(row.includes('onViewDetails(operation)'))
  assert.match(row, /OperationConfirmationForm open={confirmOpen}/)
})

test('movement details use a compact contextual action hierarchy', () => {
  assert.match(modal, /headerActions=/)
  assert.match(formContainer, /headerActions\?: ReactNode/)
  assert.match(formContainer, /orbe-form-header-controls/)
  assert.match(modal, /movement-details-toolbar-actions/)
  assert.doesNotMatch(modal, /movement-details-more-menu/)
  assert.match(modal, /movement-details-primary-action/)
  assert.match(modal, /aria-label="Abrir compra"/)
  assert.match(modal, /aria-label="Cancelar transferência"/)
  assert.doesNotMatch(modal, /<footer className="movement-details-actions">/)
  assert.doesNotMatch(modal, /movement-details-action-explainer/)
  assert.match(styles, /movement-details-toolbar/)
  assert.match(styles, /movement-details-primary-action/)
  assert.match(styles, /@media \(max-width: 520px\)/)
})

test('purchase details show the installment and route all management actions to the invoice', () => {
  assert.match(modal, /Compra no cartão/)
  assert.match(modal, /operation\.transfer_legs/)
  assert.match(modal, /movement-details-overview/)
  assert.match(modal, /movement-details-amount/)
  assert.match(modal, /movement-details-field-description/)
  assert.match(modal, /Compra original/)
  assert.match(modal, /allocations\.length/)
  assert.match(modal, /originalInstallmentValues/)
  assert.match(modal, /Ver compra/)
  assert.match(app, /invoice\.period_end\.slice\(0, 7\) === targetMonth/)
  assert.match(modal, /onViewPurchase\(selectedAllocation\.invoice!\.card_id, selectedAllocation\.invoice_id, operation\.id\)/)
  assert.match(modal, /Cancelar transferência/)
  assert.doesNotMatch(modal, /Estado da saída|Estado da entrada/)
  assert.match(row, /isPurchase \? <em className="state-badge card-credit">Cartão de crédito/)
  assert.doesNotMatch(row, /operation\.operation_type === 'TRANSFER' \? \['PENDING', 'PARTIAL', 'REALIZED'\]/)
  assert.match(modal, /invoices\.find/)
  assert.match(row, /movement-purchase-total/)
  assert.match(row, /amountOverride \?\? operation\.amount/)
})

test('movement list only exposes purchase actions that are currently eligible', () => {
  assert.match(row, /allowPurchaseActions && Boolean\(onRefundPurchase\)/)
  assert.match(row, /allowPurchaseActions && Boolean\(onCancelPurchase\)/)
  assert.doesNotMatch(row, /disabled=\{!canRefundPurchase\}/)
  assert.doesNotMatch(row, /disabled=\{!canCancelPurchase\}/)
  assert.doesNotMatch(row, /refundUnavailableReason|cancellationUnavailableReason/)
  assert.match(row, /allowPurchaseActions = false/)
  assert.doesNotMatch(row, /PendingPurchaseRefundDialog|onCreatePendingRefund|onConfirmPendingRefund|onCancelPendingRefund/)
})

test('Movements and Financial Route share the same operation detail callback', () => {
  assert.match(routeDay, /\['PURCHASE', 'PURCHASE_REFUND', 'PURCHASE_REVERSAL', 'CARD_OPENING_BALANCE'\]\.includes\(operation\.operation_type\)/)
  assert.match(app, /confirmDiscardOpenOverlay/)
  assert.doesNotMatch(app, /document\.querySelector\('\[role="dialog"\]\[aria-modal="true"\]'\)/)
  assert.match(movements, /onViewDetails=\{onViewOperation\}/)
  assert.match(routeDay, /onViewDetails=\{onViewOperation\}/)
  assert.match(routePage, /onViewOperation=\{onViewOperation\}/)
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

test('account selectors show the latest account balance beside the account name', () => {
  assert.match(formContainer, /secondary: item\.current_balance === null \|\| item\.current_balance === undefined/)
  assert.match(formContainer, /formatCurrency\(item\.current_balance, symbol\)/)
  assert.match(formContainer, /fetchAccounts\(\)/)
  assert.match(formContainer, /\[latestAccounts, symbol\]/)
})

test('card purchase details do not repeat the operation type or description', () => {
  assert.match(modal, /!isPurchase && !isPurchaseRefund \? <span className="movement-details-type">/)
  assert.match(modal, /\{isPurchase \? null : isPurchaseRefund \?/)
  assert.match(modal, /movement-details-purchase-plan/)
})


test('refunded purchase details show original and updated installment plans and net purchase total', () => {
  assert.match(modal, /Devolução/)
  assert.match(modal, /movement-details-purchase-plan-values/)
  assert.match(modal, /planLabel\(originalInstallmentValues\)/)
  assert.match(modal, /planLabel\(originalInstallmentValues\)/)
  assert.match(modal, /Novo plano/)
  assert.match(modal, /formatCurrency\(updatedPurchaseTotal, symbol\).*no total/)
  assert.match(modal, /Compra original/)
  assert.match(modal, /Compra atualizada/)
  assert.match(modal, /Valor da prestação atualizada/)
  assert.match(modal, /Data efetiva/)
  assert.match(modal, /subtractCurrencyAmounts\(operation\.amount, operation\.refunded_amount/)
  assert.doesNotMatch(modal, /Valor total da compra/)
})
