import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const form = (await readFile(new URL('../src/features/cards/components/CardRegistrationForm.tsx', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
const styles = (await readFile(new URL('../src/features/cards/styles/cards.css', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
const openingBalanceForm = (await readFile(new URL('../src/features/cards/components/CardOpeningBalanceForm.tsx', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
const reconstructionForm = (await readFile(new URL('../src/features/cards/components/CardOpeningBalanceReconstructionForm.tsx', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
const movementRow = (await readFile(new URL('../src/features/movements/components/MovementRow.tsx', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')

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
  assert.match(form, /item\.installments_count > 1 \? `\$\{item\.current_installment_number\}\/\$\{item\.installments_count\} prestações` : 'Compra única'/)
  assert.match(form, /money\(cents\(item\.current_amount\)\)/)
  assert.match(form, /current_amount: amount/)
  assert.match(form, /schedule: purchaseKind === 'SINGLE' \? \[\{ number: 1, amount: purchaseAmount \}\] : schedule/)
  assert.match(form, /cents\(amount\) > availableToIdentify/)
  assert.doesNotMatch(form, /Calendário da compra/)
})

test('reconstruction modal is compact and keeps the invoice amount as its hard ceiling', () => {
  assert.match(form, /POR IDENTIFICAR/)
  assert.match(form, /Compras identificadas/)
  assert.match(form, /POR IDENTIFICAR/)
  assert.match(form, /Identificado: \{money\(alreadyIdentified\)\} de/)
  assert.doesNotMatch(form.slice(form.indexOf('cards-reconstruction-footer'), form.indexOf('</section>', form.indexOf('cards-reconstruction-footer'))), /Saldo identificado|Saldo por identificar/)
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
  assert.match(form, /const defaultInstallment = \(Math\.floor\(remaining \/ defaultCount\) \/ 100\)\.toFixed\(2\)/)
  assert.match(form, /Valor da prestação nesta fatura/)
  assert.match(form, /Total estimado da compra/)
})

test('changing installment count recalculates installment values without changing the purchase total', () => {
  assert.match(form, /setSchedule\(buildSchedule\(nextTotal, parsedCount, nextPosition, currentInstallmentAmount\)\)/)
  assert.match(form, /const nextTotal = \(cents\(currentInstallmentAmount\) \* parsedCount \/ 100\)\.toFixed\(2\)/)
  assert.match(form, /setPurchaseAmount\(nextTotal\)/)
  assert.match(form, /Math\.min\(Math\.max\(1, Number\(currentInstallment\) \|\| 1\), parsedCount\)/)
})


test('card dialogs stay vertically centered on mobile instead of becoming bottom sheets', () => {
  const mobileDialogRules = styles.slice(styles.lastIndexOf('/* All card/payment dialogs remain centered'))
  assert.match(mobileDialogRules, /\.cards-payment-modal-backdrop\s*\{[^}]*align-items: center;[^}]*justify-content: center;/s)
  assert.match(mobileDialogRules, /\.cards-payment-modal\s*\{[^}]*max-height: calc\(100dvh - 32px - env\(safe-area-inset-top\) - env\(safe-area-inset-bottom\)\);/s)
})


test('invoice distribution uses a compact two-row layout with status in the month heading', () => {
  const start = form.indexOf('const details = reconstructedItemsForPeriod(item.period, reconstructions)')
  const end = form.indexOf('            })}', start)
  const invoiceBlock = form.slice(start, end)
  assert.match(invoiceBlock, /cards-registration-invoice-heading/)
  assert.match(invoiceBlock, /<InvoiceMonthPicker/)
  assert.match(invoiceBlock, /cards-registration-status/)
  assert.match(invoiceBlock, /cards-registration-invoice-actions/)
  assert.match(invoiceBlock, /Ver \/ editar/)
  assert.match(invoiceBlock, /Reconstruir/)
  assert.doesNotMatch(invoiceBlock, /cards-registration-saved-item/)
  assert.match(styles, /\.cards-registration-invoice-heading\s*\{/)
  assert.match(styles, /\.cards-registration-invoice-actions\s*\{\s*display: grid;\s*grid-template-columns: minmax\(0, 1fr\) auto;/)
})


test('reconstruction keeps the modal open while adding items and exposes a single save action in the footer', () => {
  const addBlock = form.slice(form.indexOf('function addReconstruction()'), form.indexOf('function removeReconstruction('))
  assert.match(addBlock, /setDescription\(''\)/)
  assert.doesNotMatch(addBlock, /setActiveMonth\(null\)/)
  assert.match(form, /cards-reconstruction-footer/)
  assert.match(form, /Guardar reconstrução/)
  assert.doesNotMatch(form, /Saldo identificado|Saldo por identificar/)
  assert.match(form, /cards-reconstruction-estimated-total/)
  assert.match(styles, /\.cards-reconstruction-estimated-total/)
  assert.match(styles, /\.cards-reconstruction-modal > footer\.cards-reconstruction-footer \{\s*flex: 0 0 auto;/)
})


test('installment reconstruction prioritizes the current invoice installment and derives the total automatically', () => {
  assert.match(form, /currentInstallmentAmount/)
  assert.match(form, /Valor da prestação nesta fatura/)
  assert.match(form, /setPurchaseAmount\(nextTotal\)/)
  assert.match(form, /Total estimado da compra/)
  assert.match(form, /money\(cents\(purchaseAmount\)\)/)
  assert.doesNotMatch(form, /Ajustar valor total|adjustTotal/)
  assert.match(form, /function buildSchedule\(total: string, count: number, currentNumber: number, currentAmount: string\)/)
  assert.match(form, /current_amount: amount/)
})

test('adding purchases hides the add form at full reconstruction and removing one restores it', () => {
  assert.match(form, /availableToIdentify > 0 \? <section className="cards-reconstruction-add-section">/)
  assert.match(form, /Saldo totalmente reconstruído\./)
  assert.match(form, /function removeReconstruction\(/)
  assert.match(form, /setReconstructions\(\(items\) => items/)
  assert.match(form, /entry\.items\.filter\(\(_, itemIndex\) => itemIndex !== sourceIndex\)/)
})


test('reconstructed installment plans are previewed in subsequent invoice months', () => {
  assert.match(form, /function reconstructedItemsForPeriod\(period: string, reconstructions: Reconstruction\[\]\)/)
  assert.match(form, /const offset = targetIndex - \(sourceYear \* 12 \+ sourceMonth - 1\)/)
  assert.match(form, /const installmentNumber = item\.current_installment_number \+ offset/)
  assert.match(form, /item\.schedule\.find\(\(installment\) => installment\.number === installmentNumber\)/)
  assert.match(form, /source_invoice_month: reconstruction\.invoice_month/)
  assert.match(form, /removeReconstruction\(item\.source_invoice_month, item\.source_item_index\)/)
})


test('invoice month selector subtly communicates that the month can be changed', () => {
  assert.match(form, /aria-label=\{\x60Alterar mês da fatura:/)
  assert.match(form, /cards-month-picker-chevron/)
  assert.match(form, /const monthNumbers = Array\.from\(\{ length: 12 \}/)
  assert.match(form, /const label = value \? `\$\{String\(selectedMonth\)\.padStart\(2, '0'\)\}\/\$\{selectedYear\}` : '--\/----'/)
  assert.match(form, /String\(index \+ 1\)\.padStart\(2, '0'\)/)
  assert.doesNotMatch(form, /monthNames|DateTimeFormat\('pt-PT', \{ month: 'long'/)
  assert.doesNotMatch(form, /cards-month-picker-action|>Alterar mês</)
  assert.match(form, /aria-expanded=\{open\}/)
  assert.match(styles, /\.cards-registration-invoice-heading \.cards-month-picker-trigger:hover/)
  assert.match(styles, /\.cards-month-picker-label[^}]*font-variant-numeric: tabular-nums/)
})


test('adding an installment reconstruction automatically creates missing future invoice months as pending distributions', () => {
  const addBlock = form.slice(form.indexOf('function addReconstruction()'), form.indexOf('function removeReconstruction('))
  assert.match(form, /function addMonthsToPeriod\(period: string, offset: number\): string/)
  assert.match(addBlock, /if \(purchaseKind === 'INSTALLMENT' && currentIndex < count\)/)
  assert.match(addBlock, /for \(let installmentNumber = currentIndex \+ 1; installmentNumber <= count; installmentNumber\+\+\)/)
  assert.match(addBlock, /const period = addMonthsToPeriod\(activeMonth, installmentNumber - currentIndex\)/)
  assert.match(addBlock, /const installmentAmount = item\.schedule\.find\(\(entry\) => entry\.number === installmentNumber\)\?\.amount \?\? '0'/)
  assert.match(addBlock, /generatedReconstructionAmounts: \{ \[item\.id\]: installmentAmount \}/)
  assert.match(addBlock, /amount: installmentAmount/)
  assert.match(addBlock, /generatedAmounts\[item\.id\] = installmentAmount/)
  assert.match(addBlock, /Object\.values\(generatedAmounts\)\.reduce/)
  assert.match(addBlock, /return next\.sort\(\(left, right\) => left\.period\.localeCompare\(right\.period\)\)/)
  assert.match(addBlock, /generatedReconstructionAmounts: \{ \[item\.id\]: installmentAmount \}/)
})


test('manually editing an auto-generated invoice amount makes it user-managed', () => {
  assert.match(form, /patch\.amount !== undefined \? \{ manuallyEdited: true \}/)
  const removeBlock = form.slice(form.indexOf('function removeReconstruction('), form.indexOf('async function submit('))
  assert.match(removeBlock, /const generatedAmounts = distribution\.generatedReconstructionAmounts/)
  assert.match(removeBlock, /delete remainingGenerated\[source\.id\]/)
  assert.match(removeBlock, /if \(distribution\.manuallyEdited\)/)
})


test('each invoice shows reconstruction progress including propagated installments', () => {
  assert.match(form, /function reconstructedItemsForPeriod\(period: string, reconstructions: Reconstruction\[\]\)/)
  assert.match(form, /const details = reconstructedItemsForPeriod\(item\.period, reconstructions\)/)
  assert.match(form, /const detailsTotal = details\.reduce\(\(sum, entry\) => sum \+ cents\(entry\.current_amount\), 0\)/)
  assert.match(form, /const progress = invoiceTotal > 0 \? Math\.min\(100, Math\.round\(\(detailsTotal \/ invoiceTotal\) \* 100\)\) : 0/)
  assert.match(form, /role="progressbar"/)
  assert.match(form, /aria-valuenow=\{progress\}/)
  assert.match(styles, /\.cards-registration-progress \{[\s\S]*?height: 3px/)
  assert.match(styles, /\.cards-registration-progress > span\.is-partial/)
  assert.match(styles, /\.cards-registration-progress > span\.is-complete/)
})


test('invoice removal is blocked when direct or propagated reconstruction amounts exist', () => {
  assert.match(form, /if \(detailsTotal > 0 \|\| distributions\.length === 1\) return/)
  assert.match(form, /disabled=\{distributions\.length === 1 \|\| detailsTotal > 0\}/)
  assert.match(form, /Não é possível remover: esta fatura contém compras ou prestações reconstruídas\./)
  assert.match(form, /const details = reconstructedItemsForPeriod\(item\.period, reconstructions\)/)
})


test('cannot add another invoice month when the declared opening balance is fully distributed', () => {
  const addButton = form.slice(form.indexOf('className="cards-registration-add"'), form.indexOf('!hasUniqueMonths'))
  assert.match(addButton, /if \(distributed >= declared\) return/)
  assert.match(addButton, /disabled=\{distributed >= declared\}/)
  assert.match(addButton, /Todo o saldo em dívida já foi distribuído\./)
})

test('card registration form is reused for editing without resetting opening balance data', () => {
  assert.match(form, /card\?: Card/)
  assert.match(form, /export function CardRegistrationForm\(\{ onClose, onCreated, card \}: Props\)/)
  assert.match(form, /if \(card\) \{\s*await updateCard\(card\.id/)
  assert.match(form, /card\.can_change_closing_day === false/)
  assert.match(form, /ciclos históricos são preservados/)
  assert.match(form, /useState\(card\?\.opening_balance\?\.current_amount/)
  assert.match(form, /initialDistributions\(card\)/)
  assert.match(form, /initialReconstructions\(card\)/)
  assert.match(form, /updateCardOpeningBalance\(card\.id, balancePayload\)/)
  assert.match(form, /createCardOpeningBalance\(card\.id, balancePayload\)/)
  assert.match(form, /Mínimo protegido/)
  assert.match(form, /futureScheduleFits/)
  assert.match(form, /createCardOpeningBalanceReconstruction\(card\.id, invoiceId/)
  assert.match(form, /cancelOpeningBalanceReconstruction\(id\)/)
  assert.match(form, /card \? 'Guardar alterações' : 'Registar cartão'/)
})

test('card edit action is enabled and opens the shared form with the selected card', async () => {
  const page = (await readFile(new URL('../src/features/cards/pages/CardsPage.tsx', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  assert.match(page, /<CardRegistrationForm card=\{editingCard\}/)
  assert.match(page, /className="cards-row-edit" type="button" onClick=\{\(\) => setEditingCard\(card\)\}>Editar cartão/)
  assert.doesNotMatch(page, /cards-row-edit" type="button" disabled/)
})

test('card invoices display unidentified opening balance using the shared movement row', async () => {
  const page = (await readFile(new URL('../src/features/cards/pages/CardsPage.tsx', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  assert.match(page, /opening_balance_summary\?\.unidentified_amount/)
  assert.match(page, /description: 'Saldo por identificar'/)
  assert.match(page, /openingBalanceResidual/)
  assert.match(page, /onIdentifyOpeningBalance=/)
  assert.match(movementRow, /openingBalanceResidual\?: boolean/)
  assert.doesNotMatch(page, /cards-opening-balance-residual/)
})

test('opening balance editor keeps total and invoice distributions in sync before submitting', () => {
  assert.match(openingBalanceForm, /updateCardOpeningBalance\(card\.id/)
  assert.match(openingBalanceForm, /createCardOpeningBalance\(card\.id/)
  assert.match(openingBalanceForm, /mode === 'create'/)
  assert.match(openingBalanceForm, /filter\(\(row\) => mode === 'edit' \|\| \(cents\(row\.amount\) \?\? 0n\) > 0n\)/)
  assert.match(openingBalanceForm, /disabled=\{row\.locked\}/)
  assert.match(openingBalanceForm, /declared_amount:/)
  assert.match(openingBalanceForm, /distributions: rows\s*\.filter/)
  assert.match(openingBalanceForm, /declaredCents === distributedCents/)
  assert.match(openingBalanceForm, /Pagamentos, prestações identificadas e ciclos históricos são preservados/)
})

test('card edit uses one registration modal for card details, opening balance and reconstructions', async () => {
  const page = (await readFile(new URL('../src/features/cards/pages/CardsPage.tsx', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  assert.match(page, /CardRegistrationForm card=\{editingCard\}/)
  assert.doesNotMatch(page, /CardOpeningBalanceForm/)
  assert.doesNotMatch(page, /Editar saldo inicial|Registar saldo inicial/)
})

test('user can identify part of an existing opening balance after card registration', () => {
  assert.match(reconstructionForm, /createCardOpeningBalanceReconstruction\(card\.id, invoice\.id/)
  assert.match(reconstructionForm, /Saldo por identificar|Por identificar nesta fatura/)
  assert.match(reconstructionForm, /futureInvoicesValid/)
  assert.match(reconstructionForm, /scheduleTotal === purchaseCents/)
  assert.match(reconstructionForm, /Compra única/)
  assert.match(reconstructionForm, /Parcelada/)
})

test('invoice residual identify action opens the reconstruction form with its selected card and invoice', async () => {
  const page = (await readFile(new URL('../src/features/cards/pages/CardsPage.tsx', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  assert.match(movementRow, /onIdentifyOpeningBalance\?/)
  assert.ok(movementRow.includes('>Identificar valor</button>'))
  assert.match(page, /setReconstructionTarget\(\{ card: selectedCard!, invoice: selectedInvoice! \}\)/)
  assert.match(page, /reconstructionTarget \? <CardOpeningBalanceReconstructionForm/)
  assert.ok(page.indexOf('reconstructionTarget ? <CardOpeningBalanceReconstructionForm') < page.indexOf('{selectedCard && selectedInvoice ? <>'))
  assert.match(page, /card=\{reconstructionTarget\.card\}/)
  assert.match(page, /invoice=\{reconstructionTarget\.invoice\}/)
})
