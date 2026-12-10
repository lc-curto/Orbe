import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const cardsPage = await readFile(new URL('../src/features/cards/pages/CardsPage.tsx', import.meta.url), 'utf8')
const paymentDialog = await readFile(new URL('../src/features/cards/components/CardPaymentDialog.tsx', import.meta.url), 'utf8')
const cardsStyles = await readFile(new URL('../src/features/cards/styles/cards.css', import.meta.url), 'utf8')
const financeApi = await readFile(new URL('../src/api/finance.ts', import.meta.url), 'utf8')
const app = await readFile(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
const controllerContent = await readFile(new URL('../../backend/app/Http/Controllers/Api/ReadController.php', import.meta.url), 'utf8')
const movementUtils = await readFile(new URL('../src/features/movements/utils.ts', import.meta.url), 'utf8')
const movementRow = await readFile(new URL('../src/features/movements/components/MovementRow.tsx', import.meta.url), 'utf8')
const appShellStyles = await readFile(new URL('../src/styles/app-shell.css', import.meta.url), 'utf8')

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
  assert.match(app, /onPaymentComplete=\{\(\) => \{ finance\.refresh\(\); setFinancialReadModelVersion\(\(version\) => version \+ 1\) \}\}/)
})

test('payment history exposes reversal and payment movement is classified as cash outflow', () => {
  assert.match(cardsPage, /Histórico de pagamentos/)
  assert.match(cardsPage, /Reverter pagamento\?/)
  assert.match(cardsPage, /<CardPaymentDialog[\s\S]*?variant="danger"/)
  assert.match(paymentDialog, /role=\{variant === 'danger' \? 'alertdialog' : 'dialog'\}/)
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

test('invoice detail uses clear financial status and a single newest-first movement list', () => {
  assert.match(cardsPage, /return 'Por pagar'/)
  assert.match(cardsPage, /return 'Sem antecipação'/)
  assert.match(cardsPage, /return 'Antecipada parcialmente'/)
  assert.match(cardsPage, /return 'Antecipada'/)
  assert.match(cardsPage, /return 'Parcialmente paga'/)
  assert.match(cardsPage, /return 'Paga'/)
  assert.match(cardsPage, /return 'Cancelada'/)
  assert.doesNotMatch(cardsPage, /invoiceKind\(invoice\)} · \{invoicePaymentStatus\(invoice\)}/)
  assert.doesNotMatch(cardsPage, /cards-invoice-tabs/)
  assert.doesNotMatch(cardsPage, /groupedInvoiceOperations/)
  assert.match(cardsPage, /invoiceActivityGroups\.map\(\(group\) =>/)
  assert.match(cardsPage, /className="movement-day-list cards-invoice-day-list"/)
  assert.match(cardsPage, /className="movement-day-group cards-invoice-day-group"/)
  assert.match(cardsPage, /invoiceActivityDayLabel\(group\.date\)/)
  assert.match(cardsPage, /className="movement-day-items"/)
  assert.doesNotMatch(cardsPage, /invoiceActivityItems\.map\(\(item\) =>/)
  assert.match(cardsPage, /right\.date\.localeCompare\(left\.date\)/)
  assert.match(cardsPage, /right\.date\.localeCompare\(left\.date\)/)
  assert.match(cardsPage, /fetchPurchaseInstallments\(\{ invoiceId: selectedInvoiceId, purchaseOperationId: selectedPurchaseId.*undefined, page: 1, perPage: 25 \}/)
  assert.match(cardsPage, /installmentLabel=\{installmentLabel\}/)
  assert.match(cardsPage, /dateOverride=\{installmentDate \?\? installment\.invoice\?\.due_date \?\? null\}/)
  assert.match(controllerContent, /where\('operations\.operation_type', 'PURCHASE'\)/)
  assert.match(controllerContent, /orderByRaw\('COALESCE\(operations\.transaction_at, operations\.effective_at, operations\.planned_at\) DESC'\)/)
  assert.doesNotMatch(cardsPage, /Ciclo: \{invoiceKind\(selectedInvoice\)\} · Pagamento:/)
  assert.match(cardsPage, /<small>Fecho<\/small>/)
  assert.match(cardsPage, /<small>Vencimento<\/small>/)
  assert.match(cardsPage, /installmentLabel=\{installmentLabel\}/)
  assert.match(cardsPage, /showDate/)
})

test('reversed invoice payment is represented by status and net amount without expandable details', () => {
  assert.ok(cardsPage.includes('money(netPaid, symbol)'))
  assert.ok(cardsPage.includes('fullyReversed'))
  assert.ok(cardsPage.includes('is-reversed'))
  assert.ok(!cardsPage.includes('Original:'))
  assert.ok(!cardsPage.includes('money(allocated, symbol)'))
  assert.ok(!cardsPage.includes('money(reversed, symbol)'))
  assert.doesNotMatch(cardsPage, /Ver detalhes|Ocultar detalhes|Valor do pagamento|Valor revertido|Valor líquido/)
  assert.ok(cardsPage.includes('Reverter pagamento'))
})
test('global bottom navigation remains accessible while More sheet is open', () => {
  const navigateStart = app.indexOf('function navigateTo(page: string)')
  const navigateEnd = app.indexOf('function changeMovementTab', navigateStart)
  const navigateBlock = app.slice(navigateStart, navigateEnd)
  assert.ok(navigateBlock.indexOf('setMorePagesOpen(false)') < navigateBlock.indexOf('confirmDiscardOpenOverlay(() =>'))
  assert.match(appShellStyles, /\.mobile-bottom-bar \{ position: fixed; bottom: 0; z-index: 2147483000;/)
  assert.match(appShellStyles, /\.mobile-more-panel-dismiss \{ position: fixed; inset: 0 0 calc\(var\(--orbe-nav-height\) \+ env\(safe-area-inset-bottom\)\); z-index: 2147482000;/)
})


test('dashboard does not render the global create shortcut', () => {
  assert.match(app, /\(!\['Início', 'Relatórios', 'Configurações'\]\.includes\(activeKey\) && \(activeKey !== 'Cartões' \|\| cardsListView\)\) \? <button className="app-add-fab"/)
  assert.match(app, /<DashboardPage[\s\S]*?movements=\{movements\} onViewReport=/)
  assert.doesNotMatch(app, /<DashboardPage[^>]*accounts=\{|<MobileDashboard[^>]*onConfirmOperation=/)
})

test('cards page removes debt KPI and expanded details close by outside click', () => {
  assert.doesNotMatch(cardsPage, /FATURAS EM ABERTO/)
  assert.match(cardsPage, /handleOutsidePointer/)
  assert.match(cardsPage, /expandedCardRef\.current\?\.contains\(target\)/)
  assert.doesNotMatch(cardsPage, /Fechar detalhes do cartão|cards-row-expanded-close/)
  assert.doesNotMatch(cardsPage, /payment\.id\} · Original/)
})

test('expanded card details keep the original collapse control visible in the details header', () => {
  assert.match(cardsPage, /expandedCardId !== card\.id \? <button className="cards-row-details"/)
  assert.match(cardsPage, /Detalhes ⌃<\/button><\/div>/)
  assert.doesNotMatch(cardsPage, /cards-row-expanded-close/)
  assert.match(cardsStyles, /\.cards-row-expanded-heading \{ display: flex; align-items: center; justify-content: space-between;/)
})

test('More > Cards resets the Cards page to its card list even when already on Cards', () => {
  assert.match(app, /const \[cardListNavigationRequest, setCardListNavigationRequest\] = useState\(0\)/)
  assert.match(app, /if \(page === 'Cartões'\) setCardListNavigationRequest\(\(request\) => request \+ 1\)/)
  assert.equal((app.match(/<CardsPage key=\{cardListNavigationRequest\}/g) || []).length, 2)
})

test('invoice detail removes duplicate KPI and shows closing and due dates on each invoice card', () => {
  assert.match(cardsPage, /invoiceKind\(invoice\) === 'Previsão' \? <span className="cards-invoice-status is-forecast">Prevista<\/span> : <>/)
  assert.match(cardsPage, /invoiceKind\(invoice\) === 'Previsão' \? 'Fatura prevista' : index < orderedInvoices\.findIndex/)
  assert.doesNotMatch(cardsPage, /<span className="cards-invoice-status-group">[\s\S]*?invoiceKind\(invoice\) === 'Previsão'[\s\S]*?invoicePaymentStatus\(invoice\)<\/span>/)

  assert.match(cardsPage, /function renderInvoice\(invoice: CardInvoice\)[\s\S]*?className="cards-invoice-heading-main"[\s\S]*?<strong>\{invoiceMonth\(invoice\.period_end\)\}<\/strong>[\s\S]*?<span className="cards-invoice-status-group">[\s\S]*?invoicePaymentStatus\(invoice\)/)
  assert.match(cardsStyles, /\.cards-invoice-carousel-item \.cards-invoice-heading \{ display: flex; flex-direction: column; align-items: flex-start;/)
  assert.match(cardsStyles, /\.cards-invoice-carousel-item \.cards-invoice-status-group \{ display: flex; flex-wrap: nowrap;[\s\S]*?justify-content: flex-start;/)
  assert.match(cardsPage, /className="cards-invoice-heading-main"[\s\S]*?<strong>\{invoiceMonth\(invoice\.period_end\)\}<\/strong>[\s\S]*?<span className="cards-invoice-status-group">[\s\S]*?invoicePaymentStatus\(invoice\)/)
  assert.match(cardsStyles, /\.cards-invoice-heading-main \.cards-invoice-status-group \{ display: flex; flex-wrap: nowrap;[\s\S]*?justify-content: flex-start;/)
  assert.doesNotMatch(cardsPage, /cards-invoice-focus orbe-financial-highlight-card/)
  assert.match(cardsPage, /<small>Fecho<\/small><strong>\{date\(invoice\.period_end\)\}<\/strong>/)
  assert.match(cardsPage, /<small>Vencimento<\/small><strong>\{date\(invoice\.due_date\)\}<\/strong>/)
  assert.doesNotMatch(cardsPage, /<strong>\{invoiceMonth\(invoice\.period_end\)\.split\(' '\)\[0\]<\/strong><span>\{date\(invoice\.due_date\)\}<\/span>/)
  assert.match(cardsStyles, /\.cards-invoice-cycle-dates \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/)
})

test('card details use a single Details toggle, not a separate close button', () => {
  assert.match(cardsPage, /Detalhes ⌃<\/button><\/div>/)
  assert.doesNotMatch(cardsPage, /cards-row-expanded-close|Fechar detalhes do cartão/)
  assert.doesNotMatch(cardsStyles, /cards-row-expanded-close/)
})

test('More > Cards remounts the Cards page to reset invoice detail state', () => {
  assert.equal((app.match(/<CardsPage key=\{cardListNavigationRequest\}/g) || []).length, 2)
  assert.match(app, /if \(page === 'Cartões'\) setCardListNavigationRequest\(\(request\) => request \+ 1\)/)
})

test('bottom navigation uses native click targets and only prompts for unsaved forms', () => {
  assert.match(app, /return <button key=\{item\.label\} type="button" onClick=\{\(\) =>/)
  assert.match(app, /const hasOpenForm = Boolean\(activeForm \|\| editingOperation\)/)
  assert.match(app, /setDiscardAction\(\(\) => onDiscard\)/)
  assert.match(app, /confirmLabel="Sair sem guardar"/)
  assert.match(app, /onConfirm=\{discardFormAndContinue\}/)
  assert.doesNotMatch(app, /document\.querySelector\('\[role="dialog"\]\[aria-modal="true"\]'\)/)
  assert.match(appShellStyles, /\.mobile-bottom-bar \{ position: fixed; bottom: 0; z-index: 2147483000; pointer-events: auto; isolation: isolate;/)
})


test('invoice payment modal keeps review and confirmation actions reachable on short mobile screens', () => {
  assert.match(paymentDialog, /cards-payment-modal-scroll/)
  assert.match(cardsStyles, /\.cards-payment-modal-backdrop \{ position: fixed; inset: 0; z-index: 2147483647;/)
  assert.match(cardsStyles, /\.cards-payment-modal-scroll \{ display: flex; min-height: 0; flex: 1 1 auto; flex-direction: column; gap: 16px; overflow-y: auto;/)
  assert.match(cardsStyles, /\.cards-payment-modal-scroll > footer \{ position: sticky; bottom: 0;/)
})

test('invoice carousel remains readable at every viewport width and adapts to invoice count', () => {
  assert.match(cardsPage, /orderedInvoices\.length === 1 \? 'is-single' : orderedInvoices\.length === 2 \? 'is-double' : 'is-many'/)
  assert.match(cardsPage, /orderedInvoices\.length > 1 \? <div className="cards-carousel-controls">/)
  assert.match(cardsStyles, /\.cards-invoices-carousel \{[\s\S]*?width: 100%;[\s\S]*?max-width: none;[\s\S]*?box-sizing: border-box;/)
  assert.match(cardsStyles, /\.cards-invoices-carousel\.is-double,\s*\.cards-invoices-carousel\.is-many \{[\s\S]*?display: flex;[\s\S]*?padding-inline: max\(8px, calc\(\(100% - min\(320px, 100%\)\) \/ 2\)\);/)
  assert.match(cardsStyles, /\.cards-invoices-carousel\.is-double \.cards-invoice-carousel-item,\s*\.cards-invoices-carousel\.is-many \.cards-invoice-carousel-item \{[\s\S]*?flex: 0 0 min\(320px, calc\(100% - 16px\)\);/)
  assert.match(cardsStyles, /\.cards-invoice-carousel-item \.cards-invoice-status-group \{[\s\S]*?flex-wrap: wrap;[\s\S]*?max-width: 100%;/)
  assert.match(cardsStyles, /\.cards-invoice-cycle-dates \{[\s\S]*?grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);[\s\S]*?width: 100%;/)
})
