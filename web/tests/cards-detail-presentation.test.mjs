import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const cardsPage = await readFile(new URL('../src/features/cards/pages/CardsPage.tsx', import.meta.url), 'utf8')
const cardsStyles = await readFile(new URL('../src/features/cards/styles/cards.css', import.meta.url), 'utf8')
const movementForm = await readFile(new URL('../src/features/movements/components/MovementForm.tsx', import.meta.url), 'utf8')
const movementsPage = await readFile(new URL('../src/features/movements/pages/MovementsPage.tsx', import.meta.url), 'utf8')
const dashboardSections = await readFile(new URL('../src/features/dashboard/components/DashboardSections.tsx', import.meta.url), 'utf8')
const movementRow = await readFile(new URL('../src/features/movements/components/MovementRow.tsx', import.meta.url), 'utf8')
const movementsUtils = await readFile(new URL('../src/features/movements/utils.ts', import.meta.url), 'utf8')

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
  assert.match(cardsPage, /Compras a pronto/)
  assert.match(cardsPage, /Parcelamentos/)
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


test('invoice installment rows use invoice-cycle grouping and show only original purchase date', () => {
  assert.match(cardsPage, /isInstallmentForInvoice[\s\S]*selectedInvoice!\.period_end/)
  assert.match(cardsPage, /`invoice-\$\{selectedInvoice!\.period_end\.slice\(0, 7\)\}`/)
  assert.match(cardsPage, /showDate=\{!\(operation\.operation_type === 'PURCHASE'[\s\S]*installments_count/)
  assert.match(cardsPage, /purchaseOriginalDate=\{operation\.operation_type === 'PURCHASE'[\s\S]*operation\.purchased_at/)
  assert.doesNotMatch(cardsPage, /dateOverride=\{operation\.operation_type === 'PURCHASE'[\s\S]*selectedInvoice\.period_end/)
  assert.doesNotMatch(cardsPage, /cards-carousel-position/)
  assert.match(cardsPage, /cards-invoices-carousel/)
})


test('monthly card installments are grouped by invoice month in movements and dashboard', () => {
  assert.match(movementsPage, /groupOperationsByDate\(visibleOperations, month\)/)
  assert.match(movementsPage, /purchaseOriginalDate=\{purchaseOriginalDateForMonth\(operation, month\)\}/)
  assert.match(dashboardSections, /groupOperationsByDate\(recentMovements, periodMonth\)/)
  assert.match(dashboardSections, /purchaseOriginalDateForMonth\(operation, periodMonth\)/)
  assert.match(movementsUtils, /Fatura \$\{invoiceMonthLabel\(periodEnd\)\}/)
  assert.match(movementRow, /Prestação \$\{installmentLabel\}/)
  assert.match(movementRow, /Compra original: \{formatMovementDate\(purchaseOriginalDate\)\}/)
})
