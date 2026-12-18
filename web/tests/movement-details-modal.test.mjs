import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const modal = await readFile(new URL('../src/features/movements/components/MovementDetailsModal.tsx', import.meta.url), 'utf8')
const preview = await readFile(new URL('../src/design-system-preview/DesignSystemPreview.tsx', import.meta.url), 'utf8')
const confirmation = await readFile(new URL('../src/features/movements/components/OperationConfirmationForm.tsx', import.meta.url), 'utf8')
const formContainer = await readFile(new URL('../src/features/movements/components/MovementForm.tsx', import.meta.url), 'utf8')
const row = await readFile(new URL('../src/features/movements/components/MovementRow.tsx', import.meta.url), 'utf8')
const movements = await readFile(new URL('../src/features/movements/pages/MovementsPage.tsx', import.meta.url), 'utf8')
const routeDay = await readFile(new URL('../src/features/financial-route/components/RouteDayModal.tsx', import.meta.url), 'utf8')
const routeDayDetails = await readFile(new URL('../src/features/financial-route/components/routeDayDetails.ts', import.meta.url), 'utf8')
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
  assert.match(modal, /aria-label="Abrir fatura"/)
  assert.match(modal, /aria-label="Cancelar transferência"/)
  assert.doesNotMatch(modal, /<footer className="movement-details-actions">/)
  assert.doesNotMatch(modal, /movement-details-action-explainer/)
  assert.match(styles, /movement-details-toolbar/)
  assert.match(styles, /movement-details-primary-action/)
  assert.match(styles, /@media \(max-width: 520px\)/)
})

test('card purchase details show only essential context and route to the invoice', () => {
  assert.match(modal, /Compra no cartão/)
  assert.match(modal, /movement-details-card-purchase-fields/)
  assert.match(modal, /operation\.purchased_at \?\? operationDate\(operation\)/)
  assert.match(modal, /selectedInvoice\?\.card\?\.name/)
  assert.match(modal, /selectedInvoice\.period_start/)
  assert.match(modal, /<dt>Categoria<\/dt><dd>Despesa<\/dd>/)
  assert.match(modal, /Ver fatura/)
  assert.match(app, /invoice\.period_end\.slice\(0, 7\) === targetMonth/)
  assert.match(modal, /onViewPurchase\(selectedInvoice\.card_id, selectedAllocation\.invoice_id, operation\.id\)/)
  assert.match(app, /orbePage/)
  assert.match(app, /cardPurchaseNavigation/)
  assert.doesNotMatch(modal, /movement-details-purchase-plan/)
  assert.match(modal, /isPurchaseRefund \? <section className=/)
  assert.doesNotMatch(modal, /Plano atual/)
  assert.doesNotMatch(modal, /Estado da saída|Estado da entrada/)
  assert.match(row, /state-badge card-credit">Cartão de crédito/)
  assert.match(row, /stateClass.*stateText/)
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
  assert.match(routeDay, /buildRouteDayDetailItems/)
  assert.match(routeDayDetails, /\['PURCHASE', 'PURCHASE_REFUND', 'PURCHASE_REVERSAL', 'CARD_OPENING_BALANCE'\]\.includes\(operation\.operation_type\)/)
  assert.match(app, /confirmDiscardOpenOverlay/)
  assert.doesNotMatch(app, /document\.querySelector\('\[role="dialog"\]\[aria-modal="true"\]'\)/)
  assert.match(movements, /onViewDetails=\{onViewOperation\}/)
  assert.match(routeDay, /onViewDetails=\{onViewOperation\}/)
  assert.match(routePage, /onViewOperation=\{onViewOperation\}/)
})

test('Financial Route daily details use the projection read model for all filters', () => {
  assert.match(routePage, /operations=\{activeDay\.operations\}/)
  assert.match(routeDay, /buildRouteDayDetailItems/)
  assert.match(routeDayDetails, /filter === 'INCOME'\) return operation\.operation_type === 'INCOME'/)
  assert.match(routeDayDetails, /filter === 'ADJUSTMENTS'\) return operation\.operation_type === 'ACCOUNT_OPENING_BALANCE'/)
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

test('card purchase details use the compact documented fields', () => {
  assert.match(modal, /!isPurchase \? <div className="movement-details-overview-meta">/)
  assert.match(modal, /movement-details-card-purchase-fields/)
  assert.match(modal, /<dt>Categoria<\/dt><dd>Despesa<\/dd>/)
  assert.doesNotMatch(modal, /movement-details-purchase-plan/)
})
test('card purchase details keep refund and installment management in the invoice', () => {
  assert.match(modal, /Ver fatura/)
  assert.match(modal, /A gestão desta compra e a liquidação do saldo são realizadas na fatura correspondente/)
  assert.doesNotMatch(modal, /movement-details-purchase-plan/)
  assert.doesNotMatch(modal, /updatedPurchaseTotal|originalInstallmentValues|updatedInstallmentValues/)
  assert.match(modal, /operation\.refunded_amount/)
})

test('Movements preview connects recurrence occurrence actions to the existing API', () => {
  assert.match(preview, /materializeRecurrenceOccurrence\(occurrenceId, \{ account_id: accountId, effective_at: effectiveAt \}\)/)
  assert.match(preview, /onConfirmOccurrence=\{confirmOccurrence\}/)
  assert.match(preview, /updateRecurrenceOccurrence\(occurrenceId, input, andFollowing\)/)
  assert.match(preview, /onUpdateOccurrence=\{updateOccurrence\}/)
  assert.match(preview, /cancelRecurrenceOccurrence\(occurrenceId, andFollowing\)/)
  assert.match(preview, /onCancelOccurrence=\{cancelOccurrence\}/)
})

test('MUI Movements preview uses real API data and preserves the approved prototype summary, filters and flat list', () => {
  assert.match(preview, /fetchOperationsPage\(/)
  assert.match(preview, /fetchOperationsSummary\(/)
  assert.match(preview, /activeFilter === 'Pendentes' \? 'PENDING' : activeFilter === 'Realizados' \? 'REALIZED'/)
  assert.match(preview, /search: debouncedSearch/)
  assert.match(preview, /\['Todos', 'Pendentes', 'Realizados'\]/)
  assert.match(preview, /purchaseAllocationForMonth\(operation, month\)/)
  assert.match(preview, /subtractAmounts\(summary\.income, summary\.expenses\)/)
  assert.match(preview, /visibleOperations\.map\(\(operation\) =>/)
  assert.doesNotMatch(preview, /typeFilter|accountFilter|categoryFilter|groupOperationsByDate|movementGroups|Cancelados/)
  assert.doesNotMatch(preview, /const transactions: Movement\[\]/)
})

test('MUI movement rows expose eligible contextual actions without bypassing the detail flow', () => {
  assert.match(preview, /Opções de /)
  assert.match(preview, /Editar movimento/)
  assert.match(preview, /Confirmar pagamento/)
  assert.match(preview, /Confirmar recebimento/)
  assert.match(preview, />Ver detalhes<\/MenuItem>/)
  assert.match(preview, /setEditingOperation\(target\)/)
  assert.match(preview, /setSelectedMovement\(target\)/)
  assert.match(preview, /!rowMenuOperation\.recurrence_occurrence/)
})

const interactivePrototype = await readFile(new URL('../src/movements-prototype/MovementsInteractivePrototype.tsx', import.meta.url), 'utf8')
const prototypeModel = await readFile(new URL('../src/movements-prototype/model.ts', import.meta.url), 'utf8')

test('creation and editing forms configure recurrence before payment method', () => {
  const start = interactivePrototype.indexOf('function FormDialog(')
  const end = interactivePrototype.indexOf('\nfunction FormField(', start)
  const form = interactivePrototype.slice(start, end)
  const recurrenceIndex = form.indexOf('Programar recorrência')
  const frequencyIndex = form.indexOf('Periodicidade')
  const paymentIndex = form.indexOf('Como será pago?')
  assert.ok(recurrenceIndex >= 0 && frequencyIndex > recurrenceIndex)
  assert.ok(paymentIndex > frequencyIndex)
  assert.match(form, /const isCommon = \['expense', 'income', 'edit', 'recurrence'\]\.includes\(mode\)/)
})

test('interactive Movements prototype exposes only the three approved status filters', () => {
  const block = interactivePrototype.match(/const statusOptions:[\s\S]*?\n\]/)?.[0] ?? ''
  const labels = [...block.matchAll(/label: '([^']+)'/g)].map((match) => match[1])
  assert.deepEqual(labels, ['Todos', 'Realizados', 'Pendentes'])
  assert.doesNotMatch(interactivePrototype, /label="Tipo"|Todos os tipos|typeFilter|typeOptions/)
  assert.doesNotMatch(interactivePrototype, /Parciais|Cancelados|Estornados/)
})

test('movement list rows open details and do not expose row-level action menus', () => {
  const start = interactivePrototype.indexOf('function MovementRow(')
  const end = interactivePrototype.indexOf('\nexport default function MovementsInteractivePrototype', start)
  const row = interactivePrototype.slice(start, end)
  assert.match(row, /ListItemButton className="movement-prototype-row" onClick={onOpen}/)
  assert.doesNotMatch(row, /onMenu|IconButton|Tooltip|Ações do movimento/)
  assert.doesNotMatch(interactivePrototype, /rowMenu|Ações de /)
})

test('movement detail has no invented tabs and displays eligible actions immediately', () => {
  const start = interactivePrototype.indexOf('function DetailSurface(')
  const end = interactivePrototype.indexOf('\nfunction ActionConfirmation(', start)
  const detail = interactivePrototype.slice(start, end)
  assert.doesNotMatch(detail, /<Tabs|<Tab /)
  assert.doesNotMatch(detail, /Histórico|Observações/)
  assert.match(detail, /visibleSecondaryAction = secondaryActions\[0\] \?\? null/)
  assert.match(detail, /hiddenActions = secondaryActions\.slice\(1\)/)
  assert.match(detail, /Mais ações/)
  assert.match(detail, /hiddenActions\.map/)
  assert.match(detail, /onAction\(primary\)/)
  assert.doesNotMatch(prototypeModel, /duplicate|Duplicar movimento/)
})

test('movement details expose at most two primary actions and hide the rest behind Mais ações', () => {
  const start = interactivePrototype.indexOf('function DetailSurface(')
  const end = interactivePrototype.indexOf('\nfunction ActionConfirmation(', start)
  const detail = interactivePrototype.slice(start, end)
  assert.ok(detail.includes('const primary = primaryAction(item) ?? allActions[0] ?? null'))
  assert.ok(detail.includes('const visibleSecondaryAction = secondaryActions[0] ?? null'))
  assert.ok(detail.includes('const hiddenActions = secondaryActions.slice(1)'))
  assert.ok(detail.includes('aria-haspopup="menu"'))
  assert.ok(detail.includes('>Mais ações</Button>'))
  assert.ok(detail.includes('hiddenActions.map(action => <MenuItem'))
})

test('movement action policy mirrors the existing main detail capabilities', () => {
  assert.match(prototypeModel, /movement\.status === 'pending'\) return \['view', 'edit', 'settle'\]/)
  assert.match(prototypeModel, /movement\.status === 'realized'\) return \['view', 'edit'\]/)
  assert.match(prototypeModel, /if \(movement\.status === 'partial'\) return \['view'\]/)
  assert.match(prototypeModel, /movement\.recurring && movement\.status === 'pending'/)
  assert.match(prototypeModel, /movement\.type === 'cardPurchase'\) return \['viewInvoice'\]/)
  assert.match(prototypeModel, /movement\.type === 'refund' \|\| movement\.type === 'invoicePayment'\) return \['view'\]/)
  assert.doesNotMatch(prototypeModel, /'cancel'|'duplicate'|Duplicar movimento/)
  const primary = prototypeModel.match(/export function primaryAction\([\s\S]*?\n\}/)?.[0] ?? ''
  assert.match(primary, /movement\.status === 'pending' && movement\.type === 'expense'/)
  assert.doesNotMatch(primary, /movement\.status === 'partial'/)
})

test('mobile, tablet and desktop previews use explicit dimensions and contain dialogs', () => {
  assert.match(interactivePrototype, /mobile: \{ width: 390, height: 844 \}/)
  assert.match(interactivePrototype, /tablet: \{ width: 768, height: 1024 \}/)
  assert.match(interactivePrototype, /desktop: \{ width: 1440, height: 900 \}/)
  assert.match(interactivePrototype, /initialViewport/)
  assert.match(interactivePrototype, /container=\{container \?\? undefined\}/)
  assert.match(interactivePrototype, /height: 'min\(91%, 760px\)'/)
})

test('Movements prototype uses the single approved period result summary', () => {
  assert.match(interactivePrototype, /Resultado do período/)
  assert.doesNotMatch(interactivePrototype, /Receitas realizadas|Gastos realizados/)
})

test('recurrence-linked movements never fall back to ordinary edit or confirmation while occurrence data loads', () => {
  assert.match(modal, /hasRecurrenceOrigin = Boolean\(recurrenceOccurrence \|\| operation\.recurrence_occurrence\)/)
  assert.match(modal, /canEdit = !hasRecurrenceOrigin/)
  assert.match(modal, /: !operation\.recurrence_occurrence && \(isExpense \|\| isIncome\)/)
})

test('movement detail omits an empty action area for read-only movements', () => {
  const start = interactivePrototype.indexOf('function DetailSurface(')
  const end = interactivePrototype.indexOf('\nfunction ActionConfirmation(', start)
  const detail = interactivePrototype.slice(start, end)
  assert.match(detail, /const actionPanel = allActions\.length \?/)
  assert.doesNotMatch(detail, /Não existem ações disponíveis para este movimento/)
})
