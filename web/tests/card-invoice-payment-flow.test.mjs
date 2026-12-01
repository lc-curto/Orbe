import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const cardsPage = await readFile(new URL('../src/features/cards/pages/CardsPage.tsx', import.meta.url), 'utf8')
const financeApi = await readFile(new URL('../src/api/finance.ts', import.meta.url), 'utf8')
const app = await readFile(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
const movementUtils = await readFile(new URL('../src/features/movements/utils.ts', import.meta.url), 'utf8')
const movementRow = await readFile(new URL('../src/features/movements/components/MovementRow.tsx', import.meta.url), 'utf8')

test('invoice payment UI supports full and partial payment with a review step', () => {
  assert.match(cardsPage, /Pagar total/)
  assert.match(cardsPage, /Pagamento parcial/)
  assert.match(cardsPage, /Rever pagamento/)
  assert.match(cardsPage, /Confirmar pagamento/)
  assert.match(cardsPage, /Saldo restante/)
  assert.match(cardsPage, /max=\{todayLocalDate\(\)\}/)
})

test('invoice payment is submitted to the API with account, amount, date and idempotency key', () => {
  assert.match(financeApi, /POST.*\/invoices.*payments/)
  assert.match(cardsPage, /account_id: Number\(paymentAccountId\)/)
  assert.match(cardsPage, /paid_at: paymentDate/)
  assert.match(cardsPage, /idempotency_key: crypto\.randomUUID\(\)/)
  assert.match(app, /onPaymentComplete=\{\(\) => \{ finance\.refresh\(\); operationsData\.refresh\(\) \}\}/)
})

test('payment history exposes full reversal and payment movement is classified as cash outflow', () => {
  assert.match(cardsPage, /Histórico de pagamentos/)
  assert.match(cardsPage, /Reverter/)
  assert.match(financeApi, /payments\/\$\{paymentId\}\/reversal/)
  assert.match(movementUtils, /INVOICE_PAYMENT: 'Pagamento de fatura'/)
  assert.match(movementRow, /isInvoicePayment/)
})
