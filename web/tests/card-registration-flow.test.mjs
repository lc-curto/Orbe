import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const form = (await readFile(new URL('../src/features/cards/components/CardRegistrationForm.tsx', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
const styles = (await readFile(new URL('../src/features/cards/styles/cards.css', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')

test('closed invoice confirmation is a blocking portal dialog and cannot be dismissed by clicking the backdrop', () => {
  assert.match(form, /closedInvoiceConfirmation \? createPortal\(/)
  assert.match(form, /role="alertdialog" aria-modal="true"/)
  assert.match(form, /cards-closed-invoice-backdrop/)
  assert.match(form, /if \(closedInvoiceConfirmation\) return/)
  assert.match(form, /trapFocus/)
  assert.doesNotMatch(form.slice(form.indexOf('closedInvoiceConfirmation ? createPortal('), form.indexOf('{activeMonth ? createPortal(')), /onMouseDown=/)
  assert.match(styles, /\.cards-closed-invoice-backdrop \{\s*position: fixed;\s*z-index: 2147483647;\s*inset: 0;/)
})

test('closed invoice is confirmed only after a value is entered or a populated closed month is selected', () => {
  assert.match(form, /onBlur=\{\(\) => requestClosedInvoiceConfirmation\(index\)\}/)
  assert.match(form, /invoiceStatus\(next\.period, closingDay\) === 'CLOSED' && cents\(next\.amount\) > 0/)
  assert.match(form, /function confirmClosedInvoiceUnpaid\(/)
  assert.match(form, /function excludeClosedInvoiceAsPaid\(/)
  assert.match(form, /setDistributions\(\(items\) => items\.filter\(\(_, itemIndex\) => itemIndex !== index\)\)/)
})

test('paid closed invoice is excluded from distribution and requires a replacement amount', () => {
  assert.match(form, /invoiceStatus\(item\.period, closingDay\) === 'CLOSED' && !item\.closedPaidConfirmed \? 0/)
  assert.match(form, /closedPaidConfirmed === true/)
  assert.match(form, /Não, este valor já foi pago/)
})

test('reconstruction list shows only the current installment position and current amount', () => {
  assert.match(form, /Parcelada · \$\{item\.current_installment_number\}\/\$\{item\.installments_count\}/)
  assert.match(form, /money\(cents\(item\.current_amount\)\)/)
  assert.match(form, /current_amount: amount/)
  assert.match(form, /schedule: purchaseKind === 'SINGLE' \? \[\{ number: 1, amount: purchaseAmount \}\] : schedule/)
  assert.match(form, /cents\(amount\) > availableToIdentify/)
  assert.doesNotMatch(form, /Calendário da compra/)
})

test('reconstruction modal is compact and keeps the invoice amount as its hard ceiling', () => {
  assert.match(form, /Valor ainda não identificado/)
  assert.match(form, /Compras reconstruídas \(/)
  assert.match(form, /availableToIdentify = Math\.max\(0, cents\(activeDistribution\?\.amount \?\? '0'\) - alreadyIdentified\)/)
  assert.match(form, /disabled=\{!isDraftValid \|\| cents\(currentScheduleAmount\) > availableToIdentify\}/)
})

test('invoice month picker permits future months and adds the next invoice month', () => {
  assert.ok(form.includes('aria-label="Ano seguinte" onClick={() => setYear((current) => current + 1)'))
  assert.match(form, /const disabled = false/)
  assert.match(form, /function nextInvoiceMonth\(periods: Distribution\[\]\): string/)
  assert.match(form, /Adicionar próxima fatura/)
  assert.doesNotMatch(form, /disabled=\{year >= maxYear\}/)
})

test('closed invoice confirmation accepts a remaining balance, including a partial payment balance', () => {
  assert.match(form, /é o saldo que ainda falta pagar nesta fatura/)
  assert.match(form, /Sim, manter este saldo em dívida/)
})


test('installment reconstruction defaults to two installments with the first due in this invoice', () => {
  assert.match(form, /const \[installmentsCount, setInstallmentsCount\] = useState\('2'\)/)
  assert.match(form, /const \[currentInstallment, setCurrentInstallment\] = useState\('1'\)/)
  assert.match(form, /const defaultCount = 2/)
  assert.match(form, /setCurrentInstallment\('1'\)/)
  assert.match(form, /const defaultTotal = \(availableToIdentify \* defaultCount \/ 100\)\.toFixed\(2\)/)
})

test('changing installment count recalculates purchase total from the current installment amount', () => {
  assert.match(form, /const currentValue = cents\(currentScheduleAmount\)/)
  assert.match(form, /const nextTotal = \(currentValue \* parsedCount \/ 100\)\.toFixed\(2\)/)
  assert.match(form, /setPurchaseAmount\(nextTotal\)/)
  assert.match(form, /setSchedule\(buildSchedule\(nextTotal, parsedCount\)\)/)
  assert.match(form, /Math\.min\(Math\.max\(1, Number\(current\) \|\| 1\), parsedCount\)/)
})


test('card dialogs stay vertically centered on mobile instead of becoming bottom sheets', () => {
  assert.match(styles, /@media \(max-width: 600px\)\s*\{\s*\.cards-payment-modal-backdrop\s*\{[^}]*align-items: center;[^}]*justify-content: center;/s)
  assert.match(styles, /\.cards-payment-modal\s*\{[^}]*max-height: calc\(100dvh - 32px - env\(safe-area-inset-top\) - env\(safe-area-inset-bottom\)\);/s)
  assert.doesNotMatch(styles, /\.cards-payment-modal-backdrop\s*\{[^}]*align-items: flex-end;/s)
})
