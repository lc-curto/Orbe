import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const cardsPage = await readFile(new URL('../src/features/cards/pages/CardsPage.tsx', import.meta.url), 'utf8')
const cardsStyles = await readFile(new URL('../src/features/cards/styles/cards.css', import.meta.url), 'utf8')
const movementForm = await readFile(new URL('../src/features/movements/components/MovementForm.tsx', import.meta.url), 'utf8')

test('card invoices use cycle end month and independent themed cards', () => {
  assert.match(cardsPage, /invoiceMonth\(invoice\.period_end\)/)
  assert.match(cardsStyles, /\.cards-invoices-list \{ display: grid; gap: 12px;/)
  assert.match(cardsStyles, /\.cards-invoice-row \{[^}]*border: 1px solid var\(--orbe-border\);[^}]*border-radius: 14px;[^}]*box-shadow: none;[^}]*appearance: none;/)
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
  assert.match(cardsPage, /scrollIntoView\(\{ block: 'nearest', inline: 'center'/)
  assert.match(cardsStyles, /\.cards-row \.cards-usage-track \{ display: block/)
})

test('invoice actions are equal touch targets in a two-column layout', () => {
  assert.match(cardsPage, /cards-invoice-actions/)
  assert.match(cardsStyles, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/)
  assert.match(cardsStyles, /cards-invoice-actions > button \{[^}]*height: 46px/)
})
