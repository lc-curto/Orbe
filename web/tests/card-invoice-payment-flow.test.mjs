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
  assert.match(cardsPage, /Pagar parcialmente/)
  assert.match(cardsPage, /paymentMode === 'partial'/)
  assert.match(cardsPage, /Valor do pagamento/)
  assert.match(cardsPage, /Rever pagamento/)
  assert.match(cardsPage, /Confirmar pagamento/)
  assert.match(cardsPage, /Saldo restante/)
  assert.match(cardsPage, /max=\{todayLocalDate\(\)\}/)
})

test('invoice payment is submitted with account, amount, date and idempotency key', () => {
  assert.ok(financeApi.includes('invoices/${invoiceId}/payments'))
  assert.ok(financeApi.includes("method: 'POST'"))
  assert.match(cardsPage, /account_id: Number\(paymentAccountId\)/)
  assert.match(cardsPage, /paid_at: paymentDate/)
  assert.match(cardsPage, /idempotency_key: crypto\.randomUUID\(\)/)
  assert.match(app, /onPaymentComplete=\{\(\) => \{ finance\.refresh\(\); operationsData\.refresh\(\) \}\}/)
})

test('payment history exposes reversal and payment movement is classified as cash outflow', () => {
  assert.match(cardsPage, /Histórico de pagamentos/)
  assert.match(cardsPage, /Reverter pagamento\?/)
  assert.match(cardsPage, /role="alertdialog"/)
  assert.doesNotMatch(cardsPage, /window\.confirm\(/)
  assert.match(cardsPage, /cards-payment-history-inline-trigger/)
  assert.match(cardsPage, /cards-payment-balance-header/)
  assert.match(cardsPage, /paymentHistoryExpanded/)
  assert.match(cardsPage, /cards-payment-history-content/)
  assert.ok(financeApi.includes('payments/${paymentId}/reversal'))
  assert.match(movementUtils, /INVOICE_PAYMENT: 'Pagamento de fatura'/)
  assert.match(movementUtils, /PAYMENT_REVERSAL: 'Reversão de pagamento de fatura'/)
  assert.match(movementRow, /isInvoicePayment/)
})

test('invoice history is discreet beside the open balance and payment action precedes movements', () => {
  const historyTrigger = cardsPage.indexOf('cards-payment-history-inline-trigger')
  const paymentAction = cardsPage.indexOf('{paymentAction ? <button type="button" className="cards-advance-payment"')
  const movementTabs = cardsPage.indexOf('<div className="cards-invoice-tabs"')
  assert.ok(historyTrigger >= 0 && historyTrigger < paymentAction)
  assert.ok(paymentAction < movementTabs)
  assert.match(cardsPage, /installmentLabel=\{purchaseInstallmentLabelForInvoice\(operation, selectedInvoice\.id\)\}/)
  assert.match(cardsPage, /showDate=\{operation\.operation_type === 'PURCHASE' && \(operation\.installments_count \?\? 1\) > 1\}/)
})
