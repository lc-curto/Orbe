import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const cardsPage = (await readFile(new URL('../src/features/cards/pages/CardsPage.tsx', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
const app = await readFile(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
const readController = await readFile(new URL('../../backend/app/Http/Controllers/Api/ReadController.php', import.meta.url), 'utf8')
const cardsStyles = (await readFile(new URL('../src/features/cards/styles/cards.css', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
const movementForm = await readFile(new URL('../src/features/movements/components/MovementForm.tsx', import.meta.url), 'utf8')
const movementsPage = await readFile(new URL('../src/features/movements/pages/MovementsPage.tsx', import.meta.url), 'utf8')
const dashboardSections = await readFile(new URL('../src/features/dashboard/components/DashboardSections.tsx', import.meta.url), 'utf8')
const movementRow = await readFile(new URL('../src/features/movements/components/MovementRow.tsx', import.meta.url), 'utf8')
const movementStyles = await readFile(new URL('../src/features/movements/styles/movements.css', import.meta.url), 'utf8')
const movementsUtils = await readFile(new URL('../src/features/movements/utils.ts', import.meta.url), 'utf8')
const qaCardSeeder = await readFile(new URL('../../backend/database/seeders/QaCardDataSeeder.php', import.meta.url), 'utf8')

test('card invoices use cycle end month and independent themed cards', () => {
  assert.match(cardsPage, /invoiceMonth\(invoice\.period_end\)/)
  assert.match(cardsStyles, /\.cards-invoices-list \{ display: grid; gap: 12px;/)
  assert.match(cardsStyles, /\.cards-invoice-row \{[^}]*border: 1px solid var\(--orbe-border\);[^}]*border-radius: 14px;[^}]*box-shadow: none;[^}]*appearance: none;/)
})

test('reduced-motion media query keeps the invoice carousel stylesheet valid and disables transitions', () => {
  assert.ok(cardsStyles.includes(`@media (prefers-reduced-motion: reduce) {\n  .cards-invoice-carousel-item {\n    transition: none;\n  }\n}`))
  assert.doesNotMatch(cardsStyles, /\.cards-invoice-carousel-item,\s*\}/)
})

test('card selector formats balances using the active currency precision', () => {
  assert.match(movementForm, /formatCurrency\(item\.summary\.available_amount, symbol\)/)
})

test('invoice detail follows touch-first reference with horizontal snap carousel and payment panel', () => {
  assert.match(cardsPage, /cards-invoices-carousel/)
  assert.match(cardsPage, /onScroll=\{/)
  assert.match(cardsPage, /cards-invoice-payment-panel/)
  assert.match(cardsPage, /invoiceActivityGroups\.map\(\(group\) =>/)
  assert.match(cardsPage, /cards-invoice-day-list/)
  assert.match(cardsPage, /right\.date\.localeCompare\(left\.date\)/)
  assert.match(cardsPage, /right\.date\.localeCompare\(left\.date\)/)
  assert.match(cardsPage, /fetchPurchaseInstallments\(\{ invoiceId: selectedInvoiceId, purchaseOperationId: selectedPurchaseId.*undefined, page: 1, perPage: 25 \}/)
  assert.doesNotMatch(cardsPage, /cards-invoice-tabs/)
  assert.match(cardsStyles, /scroll-snap-type: x mandatory/)
  assert.match(cardsStyles, /touch-action: pan-x pan-y/)
  assert.match(cardsStyles, /touch-action: pan-x/)
  assert.match(cardsStyles, /scrollbar-width: none/)
  assert.match(cardsStyles, /cards-invoice-status\.is-forecast/)
})

test('card list expands details inline, shows utilization, and opens current invoice centered', () => {
  assert.match(cardsPage, /cards-row-details/)
  assert.match(cardsPage, /cards-row-expanded-details/)
  assert.match(cardsPage, /cards-row-edit/)
  assert.match(cardsPage, /cards-usage-track/)
  assert.match(cardsPage, /initialInvoice/)
  assert.match(cardsPage, /track\.scrollLeft = Math\.max\(0, centeredLeft\)/)
  assert.match(cardsPage, /orderedInvoices = selectedCard \? \[\.\.\.\(selectedCard\.invoices \?\? \[\]\)\]\.sort/)
  assert.match(cardsStyles, /\.cards-row \.cards-usage-track \{ display: block/)
})

test('invoice actions depend on invoice state and do not duplicate movement navigation', () => {
  assert.match(cardsPage, /function invoicePaymentAction\(invoice: CardInvoice\): string \| null/)
  assert.match(cardsPage, /state === 'Fechada'\) return 'Pagar fatura'/)
  assert.match(cardsPage, /state === 'Aberta'\) return 'Adiantar pagamento'/)
  assert.doesNotMatch(cardsPage, /Consultar movimentos|Opções de pagamento|cards-invoice-actions/)
  assert.match(cardsPage, /return null\n}/)
  assert.match(cardsStyles, /cards-advance-payment/)
})

test('card overflow menu remains anchored when details expand', () => {
  assert.match(cardsStyles, /\.cards-row \.accounts-row-actions \{ position: absolute; z-index: 6; top: 8px; right: 8px/)
  assert.match(cardsStyles, /\.cards-invoices-carousel \{[^}]*touch-action: pan-x pan-y/)
})


test('invoice detail mixes immediate and installment purchases in one newest-first list', () => {
  assert.match(cardsPage, /invoiceActivityGroups\.map\(\(group\) =>/)
  assert.match(cardsPage, /cards-invoice-day-list/)
  assert.match(cardsPage, /fetchPurchaseInstallments\(\{ invoiceId: selectedInvoiceId, purchaseOperationId: selectedPurchaseId.*undefined, page: 1, perPage: 25 \}/)
  assert.doesNotMatch(cardsPage, /groupedInvoiceOperations/)
  assert.match(cardsPage, /cards-invoice-day-group/)
  assert.match(readController, /orderByRaw\('COALESCE\(operations\.transaction_at, operations\.effective_at, operations\.planned_at\) DESC'\)/)
  assert.match(cardsPage, /installmentLabel=\{installmentLabel\}/)
  assert.match(cardsPage, /dateOverride=\{installmentDate \?\? installment\.invoice\?\.due_date \?\? null\}/)
  assert.match(cardsPage, /showDate/)
  assert.doesNotMatch(cardsPage, /purchaseOriginalDate=/)
  assert.doesNotMatch(cardsPage, /cards-carousel-position/)
  assert.match(cardsPage, /cards-invoices-carousel/)
})
test('monthly installments use purchase-day date and compact row actions', () => {
  assert.match(movementsPage, /groupOperationsByDate\(visibleOperations, month\)/)
  assert.match(movementsPage, /dateOverride=\{purchaseInstallmentDateForMonth\(operation, month\)\}/)
  assert.match(movementsPage, /showDate=\{false\}/)
  assert.match(dashboardSections, /groupOperationsByDate\(recentMovements\)/)
  assert.match(dashboardSections, /grouped by the real transaction date/)
  assert.match(movementsUtils, /installment\?\.date/)
  assert.match(movementRow, /movement-title-line/)
  assert.match(movementRow, /movement-more-wrap/)
  assert.doesNotMatch(movementRow, /Compra original:/)
  assert.doesNotMatch(movementRow, /Fatura \$\{invoiceMonthLabel/)
})


test('shared movement row places description and overflow menu on first line, status and amount on second', () => {
  const titleStart = movementRow.indexOf('className="movement-title-line"')
  const statusStart = movementRow.indexOf('className="movement-status-line"')
  const titleBlock = movementRow.slice(titleStart, statusStart)
  const statusBlock = movementRow.slice(statusStart, movementRow.indexOf('      {canConfirm && onConfirm', statusStart))
  assert.ok(titleStart >= 0 && statusStart > titleStart)
  assert.match(titleBlock, /movement-description/)
  assert.match(titleBlock, /movement-more-wrap/)
  assert.doesNotMatch(titleBlock, /movement-amount/)
  assert.match(statusBlock, /state-badge/)
  assert.match(statusBlock, /movement-confirm-icon/)
  assert.match(statusBlock, /movement-amount/)
  assert.match(movementStyles, /movement-status-actions/)
})

test('movement details overlay is disabled while confirmation form is open', () => {
  assert.match(movementRow, /onViewDetails && !isOpeningReconstruction && !confirmOpen \? <button/)
  assert.match(movementRow, /onCancel=\{\(\) => setConfirmOpen\(false\)\}/)
})

test('invoice movements use numbered previous/next pagination without accumulating rows', () => {
  assert.match(cardsPage, /async function loadInvoiceInstallmentPage\(page: number\)/)
  assert.match(cardsPage, /items: result\.items, page: result\.meta\.current_page/)
  assert.match(cardsPage, /Página \{invoiceInstallments\.page\} de \{invoiceInstallments\.lastPage\}/)
  assert.match(cardsPage, />Anterior<\/button>/)
  assert.match(cardsPage, /: 'Próxima'\}<\/button>/)
  assert.doesNotMatch(cardsPage, /loadMoreInvoiceInstallments|Ver mais movimentos/)
  assert.match(cardsStyles, /\.cards-invoice-pagination/)
})

test('dashboard recent list is realized-only, read-only, and card purchases use a credit-card badge', () => {
  assert.match(movementsUtils, /\.filter\(\(operation\) => operation\.state === 'REALIZED'\)/)
  assert.match(movementsUtils, /return date !== null && date\.slice\(0, 10\) <= todayKey/)
  assert.doesNotMatch(dashboardSections, /onConfirmOperation|onConfirm=\{/)
  assert.match(dashboardSections, /showMoreActions=\{false\}/)
  assert.match(movementRow, /state-badge card-credit">Cartão de crédito/)
  assert.match(movementRow, /stateClass.*stateText/)
  assert.doesNotMatch(movementRow, /Compra imediata/)
})
test('dashboard card preview uses human invoice labels and hides QA fixture naming', () => {
  assert.match(dashboardSections, /function dashboardInvoiceLabel\(invoice: CardInvoice\)/)
  assert.doesNotMatch(dashboardSections, /invoice\.cycle_state\}/)
  assert.match(dashboardSections, /Fatura em aberto/)
  assert.match(dashboardSections, /Saldo da fatura/)
  assert.match(dashboardSections, /QA — Cartão Crédito.*Cartão de crédito/)
  assert.match(qaCardSeeder, /private const CARD_NAME = 'Cartão de crédito'/)
  assert.match(qaCardSeeder, /private const LEGACY_CARD_NAME = 'QA — Cartão Crédito'/)
 })

test('invoice purchase rows offer cancellation and refresh the current invoice page', () => {
  assert.match(cardsPage, /onCancelPurchase\?: \(purchaseId: number, idempotencyKey: string\) => Promise<void>/)
  assert.match(cardsPage, /async function cancelPurchaseFromInvoice\(purchaseId: number, idempotencyKey: string\)/)
  assert.match(cardsPage, /await onCancelPurchase\(purchaseId, idempotencyKey\)/)
  assert.match(cardsPage, /onCancelPurchase=\{onCancelPurchase \? cancelPurchaseFromInvoice : undefined\}/)
  assert.match(cardsPage, /const validPage = Math\.min\(requestedPage, Math\.max\(1, result\.meta\.last_page\)\)/)
  assert.match(movementRow, /canCancelPurchase/)
  assert.match(cardsPage, /allowPurchaseActions/)
  assert.match(movementRow, /Anular compra/)
})

test('invoice cancellation is wired through the shared callback in responsive app layouts', () => {
  assert.equal((app.match(/onCancelPurchase=\{cancelPurchase\}/g) ?? []).length, 2)
})


test('cancelling an invoice refund immediately refreshes installment refund totals', () => {
  const cancelStart = cardsPage.indexOf('async function cancelPurchaseRefundFromInvoice')
  const cancelEnd = cardsPage.indexOf('async function refundPurchaseFromInvoice', cancelStart)
  const cancelHandler = cardsPage.slice(cancelStart, cancelEnd)

  assert.ok(cancelStart >= 0 && cancelEnd > cancelStart)
  assert.match(cancelHandler, /await onCancelRefund\(refundId\)/)
  assert.match(cancelHandler, /refreshInvoiceInstallmentsAfterPurchaseChange\(invoiceId\)/)
  assert.match(cancelHandler, /refreshInvoiceRefunds\(invoiceId\)/)
  assert.match(readController, /withSum\(\['purchaseRefunds as refunded_amount'.*where\('state', 'REALIZED'\)/s)
})


test('invoice rows display adjusted installment values and do not duplicate distributed refunds', () => {
  assert.match(cardsPage, /amountOverride=\{installment\.adjusted_amount \?\? installment\.amount\}/)
  assert.match(cardsPage, /installmentAdjustment=\{installment\.plan_adjustment_action \?/)
  assert.match(cardsPage, /refund\.plan_adjustment\.action === 'KEEP'/)
  assert.match(readController, /setAttribute\('adjusted_amount'/)
  assert.match(readController, /setAttribute\('plan_adjustment_discount'/)
  assert.match(readController, /setAttribute\('plan_adjustment_action'/)
  assert.match(readController, /'planAdjustment'/)
  assert.match(movementRow, /showInstallmentAdjustment && installmentAdjustment/)
  assert.match(movementRow, /Prestação: \$\{formatCurrency\(installmentAdjustment\.originalAmount/)
  assert.doesNotMatch(movementRow, /Redução \$\{formatCurrency\(installmentAdjustment\.discountAmount/)
})


test('credit-card purchases show only the credit-card badge in Movimentos', () => {
  assert.ok(movementRow.includes('showPurchaseCardBadge = true'))
  assert.ok(movementRow.includes('showPurchaseCardBadge ? <em className="state-badge card-credit">Cartão de crédito</em> : null'))
  assert.doesNotMatch(movementRow, /isPurchase \? <>\s*<em className=/)
})
test('purchase badge, purchase value, and installment share one compact status row', () => {
  const statusStart = movementRow.indexOf('className="movement-status-line"')
  const statusEnd = movementRow.indexOf('          </div>}', statusStart)
  const status = movementRow.slice(statusStart, statusEnd)
  assert.ok(statusStart >= 0 && statusEnd > statusStart)
  assert.match(status, /state-badge card-credit/)
  assert.match(status, /movement-purchase-total/)
  assert.match(status, /movement-installment/)
  assert.match(status, /movement-amount/)
  assert.doesNotMatch(movementRow, /Compra imediata/)
  assert.match(movementsPage, /showInstallmentAdjustment=\{false\}/)
  assert.match(movementRow, /showInstallmentAdjustment && installmentAdjustment/)
})


test('movements list and purchase details use the backend-adjusted installment amount', () => {
  assert.match(movementsPage, /installmentAdjustment=\{purchaseAllocationAdjustmentForMonth\(operation, month\)\}/)
  assert.match(movementsUtils, /allocation\.adjusted_amount \?\? allocation\.amount/)
  assert.match(movementsUtils, /plan_adjustment_action/)
  assert.match(readController, /appendPurchaseAllocationAdjustments\(\$operation\)/)
  assert.match(readController, /setAttribute\('adjusted_amount'/)
  assert.match(readController, /setAttribute\('plan_adjustment_action'/)
  assert.match(movementRow, /operation\.plan_adjustment\?\.action === 'REDUCED' \|\| operation\.plan_adjustment\?\.action === 'CANCELLED'/)
})

test('invoice activity distinguishes kept refunds from distributed installment adjustments', () => {
  assert.match(movementRow, /Compra original \{formatCurrency\(refundSource\.amount/)
  assert.match(movementRow, /Prestação: \$\{formatCurrency\(installmentAdjustment\.originalAmount/)
  assert.match(movementRow, /installmentAdjustment\.action === 'CANCELLED'/)
  assert.match(movementRow, /movement-installment-cancelled/)
  assert.match(movementRow, /state-badge card-credit">Cartão de crédito/)
  assert.match(movementRow, /stateClass.*stateText/)
})


test('opening-balance reconstructed purchases render as standard movement rows inside invoice activity', () => {
  assert.match(cardsPage, /kind: 'opening-reconstruction' as const/)
  assert.match(cardsPage, /key: `opening-reconstruction-\$\{item\.id\}`/)
  assert.match(cardsPage, /operation_type: 'PURCHASE'/)
  assert.match(cardsPage, /amount: reconstruction\.purchase_amount/)
  assert.match(cardsPage, /amountOverride=\{reconstruction\.current_amount\}/)
  assert.match(cardsPage, /installmentLabel=\{reconstruction\.installments_count > 1/)
  assert.match(cardsPage, /openingReconstruction\s+onCancelOpeningReconstruction=/)
  assert.doesNotMatch(cardsPage, /cards-opening-reconstruction-list|Compras identificadas no saldo inicial/)
  assert.match(cardsPage, /selectedInvoiceInstallments\.length === 0 && !selectedInvoice\?\.opening_balance_reconstructions\?\.length/)
})


test('card invoice movement rows omit the redundant credit-card badge', () => {
  assert.match(movementRow, /showPurchaseCardBadge\?: boolean/)
  assert.match(movementRow, /showPurchaseCardBadge = true/)
  assert.match(movementRow, /showPurchaseCardBadge \? <em className="state-badge card-credit">Cartão de crédito<\/em> : null/)
  assert.match(cardsPage, /showPurchaseCardBadge=\{false\}/)
})


test('unidentified opening balance is rendered as a movement with an identify action that opens the reconstruction form', () => {
  assert.ok(cardsPage.includes("kind: 'opening-balance-residual'"))
  assert.ok(cardsPage.includes('openingBalanceResidual'))
  assert.ok(cardsPage.includes('onIdentifyOpeningBalance'))
  assert.ok(cardsPage.includes('setReconstructionTarget({ card: selectedCard!, invoice: selectedInvoice! })'))
  assert.ok(cardsPage.includes('reconstructionTarget ? <CardOpeningBalanceReconstructionForm'))
  assert.ok(cardsPage.indexOf('reconstructionTarget ? <CardOpeningBalanceReconstructionForm') < cardsPage.indexOf('{selectedCard && selectedInvoice ? <>'))
  assert.ok(cardsPage.includes('card={reconstructionTarget.card}'))
  assert.ok(cardsPage.includes('invoice={reconstructionTarget.invoice}'))
  assert.doesNotMatch(cardsPage, /cards-opening-balance-residual/)
  assert.ok(movementRow.includes('openingBalanceResidual?: boolean'))
  assert.ok(movementRow.includes('onIdentifyOpeningBalance?: () => void'))
  assert.ok(movementRow.includes('>Identificar valor</button>'))
})
test('opening balance reconstruction actions use the shared reconstruction form', async () => {
  const page = (await readFile(new URL('../src/features/cards/pages/CardsPage.tsx', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  const shared = (await readFile(new URL('../src/features/cards/components/CardOpeningBalanceReconstructionForm.tsx', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  assert.match(movementRow, /openingReconstruction\?: boolean/)
  assert.match(page, /onCancelOpeningReconstruction=\{\(\) => cancelOpeningReconstruction\(reconstruction\.id\)\}/)
  assert.match(page, /reconstructionTarget \? <CardOpeningBalanceReconstructionForm/)
  assert.doesNotMatch(page, /cards-reconstruction-edit-modal/)
  assert.match(shared, /confirmingCancellation/)
})


test('reconstruction editor is the shared locale-aware euro form', async () => {
  const shared = (await readFile(new URL('../src/features/cards/components/CardOpeningBalanceReconstructionForm.tsx', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  assert.match(shared, /slotProps=\{\{ htmlInput: \{ inputMode: "decimal" \} \}\}/)
  assert.match(shared, /purchase_amount: amountFromCents\(purchaseCents!\)/)
  assert.match(shared, /installments_count: count/)
  assert.match(shared, /current_installment_number: currentNumber/)
})


test('reconstruction plan corrections are blocked after Orbe payments and update allocations atomically', async () => {
  const service = (await readFile(new URL('../../backend/app/Services/CardOpeningBalanceReconstructionService.php', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  assert.match(service, /Não é possível corrigir o plano: pelo menos uma prestação já foi paga através do Orbe/)
  assert.match(service, /O total da compra deve corresponder à soma das prestações/)
  assert.match(service, /installments\(\)->delete\(\)/)
})

test('reconstruction deletion is protected when an associated invoice is fully paid and errors remain visible', async () => {
  const service = (await readFile(new URL('../../backend/app/Services/CardOpeningBalanceReconstructionService.php', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  const row = (await readFile(new URL('../src/features/movements/components/MovementRow.tsx', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  assert.match(service, /Não é possível eliminar uma identificação que inclui prestações de faturas totalmente pagas/)
  assert.match(row, /openingReconstructionActionError/)
  assert.match(row, /Não foi possível eliminar esta identificação/)
})


test('unified card editor protects paid and identified opening balance amounts', async () => {
  const form = (await readFile(new URL('../src/features/cards/components/CardRegistrationForm.tsx', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  assert.match(form, /minimumAmount: protectedMinimum\(item\.paid_amount, item\.identified_amount\)/)
  assert.match(form, /Mínimo protegido/)
  assert.match(form, /cents\(item\.amount\) >= cents\(item\.minimumAmount \?\? '0'\)/)
  assert.match(form, /disabled=\{Boolean\(card && item\.locked\)\}/)
})


test('invoice payment and reversal reuse the same accessible dialog shell', async () => {
  const page = (await readFile(new URL('../src/features/cards/pages/CardsPage.tsx', import.meta.url), 'utf8')).replace(/\\r\\n/g, '\\n')
  const dialog = (await readFile(new URL('../src/features/cards/components/CardPaymentDialog.tsx', import.meta.url), 'utf8')).replace(/\\r\\n/g, '\\n')
  assert.equal((page.match(/<CardPaymentDialog/g) ?? []).length, 2)
  assert.match(page, /title="Reverter pagamento\?"/)
  assert.match(page, /<dt>Cartão<\/dt><dd>\{selectedCard\?\.name/)
  assert.match(page, /<dt>Fatura<\/dt><dd>\{invoiceMonth/)
  assert.match(page, /<dt>Conta<\/dt><dd>\{reversalPayment\.account/)
  assert.match(page, /Reverter pagamento<\/button>/)
  assert.match(dialog, /cards-payment-modal-scroll/)
  assert.match(dialog, /aria-modal="true"/)
})

test('card editing allows adding a new invoice cycle to the opening-balance distribution', async () => {
  const form = await readFile(new URL('../src/features/cards/components/CardRegistrationForm.tsx', import.meta.url), 'utf8')
  assert.match(form, /function addNextDistribution\(/)
  assert.match(form, /Adicionar próxima fatura/)
  assert.match(form, /invoice_month: item\.period/)
  assert.match(form, /updatedCard = await fetchCard\(card\.id\)/)
})

test('payment history renders original payment and each reversal as offsetting rows', async () => {
  const page = await readFile(new URL('../src/features/cards/pages/CardsPage.tsx', import.meta.url), 'utf8')
  const styles = await readFile(new URL('../src/features/cards/styles/cards.css', import.meta.url), 'utf8')
  const controller = await readFile(new URL('../../backend/app/Http/Controllers/Api/CardInvoicePaymentController.php', import.meta.url), 'utf8')
  assert.match(page, /cards-payment-history-entry/)
  assert.match(page, /reversals\.length > 0 \? ' is-reversed-payment'/)
  assert.match(page, /money\(allocated, symbol\)/)
  assert.match(page, /money\(reversal.amount, symbol\)/)
  assert.match(page, /is-reversal/)
  assert.match(controller, /'reversals' => \$allocation->reversals->map/)
  assert.match(controller, /'effective_at' => \$reversal->reversalOperation\?->effective_at/)
  assert.match(styles, /cards-payment-history-row\.is-reversal/)
})