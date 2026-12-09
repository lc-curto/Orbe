import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const form = (await readFile(new URL('../src/features/cards/components/CardRegistrationForm.tsx', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
const styles = (await readFile(new URL('../src/features/cards/styles/cards.css', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
const reconstructionForm = (await readFile(new URL('../src/features/cards/components/CardOpeningBalanceReconstructionForm.tsx', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
const cardsPage = (await readFile(new URL('../src/features/cards/pages/CardsPage.tsx', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
const movementRow = (await readFile(new URL('../src/features/movements/components/MovementRow.tsx', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')

test('closed invoice confirmation is a blocking portal dialog and cannot be dismissed by clicking the backdrop', () => {
  assert.match(form, /closedInvoiceConfirmation \? createPortal\(/)
  assert.match(form, /role="alertdialog" aria-modal="true"/)
  assert.match(form, /cards-closed-invoice-backdrop/)
  assert.match(form, /if \(closedInvoiceConfirmation\) return/)
  assert.match(form, /trapFocus/)
  assert.doesNotMatch(form.slice(form.indexOf('closedInvoiceConfirmation ? createPortal('), form.indexOf('{activeMonth ? <CardOpeningBalanceReconstructionForm')), /onMouseDown=/)
  assert.match(styles, /\.cards-closed-invoice-backdrop \{\s*position: fixed;\s*z-index: 2147483647;\s*inset: 0;/)
})

test('closed invoice confirmation is used only while creating a card, not when editing its fixed distribution', () => {
  assert.match(form, /onBlur=\{\(\) => \{ if \(!card\) requestClosedInvoiceConfirmation\(index\) \}\}/)
  assert.match(form, /function confirmClosedInvoiceUnpaid\(/)
  assert.match(form, /function excludeClosedInvoiceAsPaid\(/)
  assert.match(form, /!card && invoiceStatus\(item\.period, closingDay\) === 'CLOSED'/)
})

test('paid closed invoice is excluded from distribution and requires a replacement amount', () => {
  assert.match(form, /invoiceStatus\(item\.period, closingDay\) === 'CLOSED' && !item\.closedPaidConfirmed \? 0/)
  assert.match(form, /closedPaidConfirmed === true/)
  assert.match(form, /Não, este valor já foi pago/)
})

test('reconstruction list shows the current installment and amount in the shared reconstruction form', () => {
  assert.match(reconstructionForm, /item\.installments_count > 1 \? item\.current_installment_number \+ '\/' \+ item\.installments_count \+ ' prestações' : 'Compra única'/)
  assert.match(reconstructionForm, /money\(cents\(item\.current_amount\) \?\? 0n\)/)
  assert.match(form, /current_amount: item\.current_amount/)
  assert.match(reconstructionForm, /draftItems\.map/)
})

test('card editor and invoice page share the same reconstruction form component', () => {
  assert.match(form, /CardOpeningBalanceReconstructionForm, type CardReconstructionDraft/)
  assert.match(form, /activeMonth \? <CardOpeningBalanceReconstructionForm/)
  assert.match(form, /draftMode/)
  assert.match(form, /remainingAmount=\{\(availableToIdentify \/ 100\)\.toFixed\(2\)\}/)
  assert.match(reconstructionForm, /Por identificar/)
  assert.match(reconstructionForm, /Compras já reconstruídas/)
  assert.match(reconstructionForm, /onDraftAdd/)
  assert.match(reconstructionForm, /validateDraft/)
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


test('shared reconstruction form defaults to two installments with the first in the current invoice', () => {
  assert.match(reconstructionForm, /String\(initialReconstruction\?\.installments_count \?\? 2\)/)
  assert.match(reconstructionForm, /String\(initialReconstruction\?\.current_installment_number \?\? 1\)/)
  assert.match(reconstructionForm, /const initialInstallment = remainingCents \/ 2n/)
  assert.match(reconstructionForm, /Valor da prestação nesta fatura/)
  assert.match(reconstructionForm, /Total estimado da compra/)
})

test('shared reconstruction form recalculates the schedule when installment count changes', () => {
  assert.match(reconstructionForm, /setInstallmentsCount\(value\)/)
  assert.match(reconstructionForm, /currentCents \* BigInt\(count\)/)
  assert.match(reconstructionForm, /buildSchedule\(purchaseAmount, count, currentNumber, currentAmount\)/)
  assert.match(reconstructionForm, /numericValue === 1\) \{\s*setKind\('SINGLE'\)/)
})

test('card dialogs stay vertically centered on mobile instead of becoming bottom sheets', () => {
  const mobileDialogRules = styles.slice(styles.lastIndexOf('/* All card/payment dialogs remain centered'))
  assert.match(mobileDialogRules, /\.cards-payment-modal-backdrop\s*\{[^}]*align-items: center;[^}]*justify-content: center;/s)
  assert.match(mobileDialogRules, /\.cards-payment-modal\s*\{[^}]*max-height: calc\(100dvh - 32px - env\(safe-area-inset-top\) - env\(safe-area-inset-bottom\)\);/s)
})


test('invoice distribution uses a compact accordion and opens reconstruction in its dedicated modal', () => {
  assert.match(form, /const \[expandedInvoice, setExpandedInvoice\] = useState<number \| null>\(null\)/)
  assert.match(form, /cards-registration-invoice-header/)
  assert.match(form, /aria-expanded=\{expanded\}/)
  assert.match(form, /setExpandedInvoice\(expanded \? null : index\)/)
  assert.match(form, /cards-registration-invoice-body/)
  assert.match(form, /Valor em dívida/)
  assert.match(form, /Mínimo protegido:/)
  assert.match(form, /openReconstruction\(item\.period\)/)
  assert.match(form, /Ver reconstruções|Reconstruir fatura/)
  assert.match(form, /activeMonth \? <CardOpeningBalanceReconstructionForm/)
  assert.match(styles, /\.cards-registration-invoice-header/)
  assert.match(styles, /\.cards-registration-invoice-toggle span\.is-open/)
  assert.match(styles, /\.cards-registration-invoice-body/)
})

test('draft reconstruction stays open while adding purchases and can be concluded separately', () => {
  assert.match(reconstructionForm, /if \(draftMode && onDraftAdd\)/)
  assert.match(reconstructionForm, /onDraftAdd\(draft\)/)
  assert.match(reconstructionForm, /setDescription\(''\)/)
  assert.match(reconstructionForm, /draftMode \? 'Concluir' : editingReconstruction \? 'Voltar' : 'Cancelar'/)
  assert.match(reconstructionForm, /draftMode \? 'Adicionar compra' : 'Guardar identificação'/)
  assert.match(reconstructionForm, /cards-reconstruction-estimated-total/)
  assert.doesNotMatch(reconstructionForm, /Distribuição calculada/)
})

test('shared reconstruction form prioritizes the current installment and derives the purchase total', () => {
  assert.match(reconstructionForm, /currentAmount/)
  assert.match(reconstructionForm, /Valor da prestação nesta fatura/)
  assert.match(reconstructionForm, /currentCents \* BigInt\(count\)/)
  assert.match(reconstructionForm, /money\(purchaseCents\)/)
  assert.match(reconstructionForm, /cards-reconstruction-progress-track/)
  assert.match(reconstructionForm, /Identificado: \{money\(identifiedCents\)\} de \{money\(distributedCents\)\}/)
  assert.match(reconstructionForm, /function buildSchedule\(totalAmount: string, count: number, currentNumber: number, currentAmount: string\)/)
  assert.match(reconstructionForm, /current_installment_number: currentNumber/)
})

test('adding purchases hides the add form at full reconstruction and removing one restores it', () => {
  assert.match(reconstructionForm, /remainingCents > 0n \|\| editingReconstruction \? <>/)
  assert.match(reconstructionForm, /Saldo totalmente reconstruído\./)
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
  assert.match(reconstructionForm, /onDraftRemove\?\.\(item\.source_invoice_month!, item\.source_item_index!\)/)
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


test('reconstruction cannot target a fully paid invoice', () => {
  assert.match(form, /if \(!distribution \|\| distribution\.locked\) \{\s*return 'Distribui primeiro o saldo pela fatura '/)
  assert.match(form, /Boolean\(item\.locked\)/)
})

test('draft reconstruction validates every future installment against its distribution', () => {
  assert.match(form, /function validateReconstructionDraft\(draft: CardReconstructionDraft\): string \| null/)
  assert.match(form, /const distribution = distributions\.find\(\(item\) => item\.period === period\)/)
  assert.match(form, /cents\(installment\.amount\) > Math\.max\(0, cents\(distribution\.amount\) - identified\)/)
  assert.match(form, /validateDraft=\{validateReconstructionDraft\}/)
  const validationBlock = form.slice(form.indexOf('function validateReconstructionDraft('), form.indexOf('function addReconstructionDraft('))
  assert.doesNotMatch(validationBlock, /setDistributions\(\(items\) =>/)
})

test('removing a reconstruction changes only reconstruction data, not invoice distributions', () => {
  const removeBlock = form.slice(form.indexOf('function removeReconstruction('), form.indexOf('async function submit('))
  assert.match(removeBlock, /setReconstructions\(\(items\) => items/)
  assert.doesNotMatch(removeBlock, /setDistributions/)
  assert.doesNotMatch(form, /generatedReconstructionAmounts|manuallyEdited/)
})


test('invoice reconstruction status includes installments propagated from earlier invoices', () => {
  assert.match(form, /function reconstructedItemsForPeriod\(period: string, reconstructions: Reconstruction\[\]\)/)
  assert.match(form, /const details = reconstructedItemsForPeriod\(item\.period, reconstructions\)/)
  assert.match(form, /const detailsTotal = details\.reduce\(\(sum, entry\) => sum \+ cents\(entry\.current_amount\), 0\)/)
  assert.match(form, /const isReconstructed = detailsTotal > 0 && detailsTotal >= invoiceTotal/)
  assert.match(form, /const hasPartialReconstruction = detailsTotal > 0 && !isReconstructed/)
  assert.match(form, /cards-registration-status is-reconstructed/)
  assert.match(form, /cards-registration-status is-partial/)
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
  assert.doesNotMatch(form, /disabled=\{Boolean\(card && card\.can_change_closing_day === false\)\}/)
  assert.match(form, /A alteração do dia de fecho aplica-se depois do ciclo atual/)
  assert.match(form, /useState\(\(\) => normalizeMoneyInput\(card\?\.opening_balance\?\.current_amount/)
  assert.match(form, /initialDistributions\(card\)/)
  assert.match(form, /initialReconstructions\(card\)/)
  assert.match(form, /updateCardOpeningBalance\(card\.id, balancePayload\)/)
  assert.match(form, /createCardOpeningBalance\(card\.id, balancePayload\)/)
  assert.match(form, /Mínimo protegido/)
  assert.match(form, /validateReconstructionDraft/)
  assert.match(form, /createCardOpeningBalanceReconstruction\(card\.id, invoiceId/)
  assert.match(form, /cancelOpeningBalanceReconstruction\(id\)/)
  assert.match(form, /card \? 'Guardar alterações' : 'Registar cartão'/)
})

test('existing reconstruction installments are hydrated once from the earliest allocation', () => {
  const helper = form.slice(form.indexOf('function initialReconstructions'), form.indexOf('function reconstructedItemsForPeriod'))
  assert.match(helper, /const byId = new Map<number/)
  assert.match(helper, /current\.item\.current_installment_number <= item\.current_installment_number/)
  assert.match(helper, /invoice_month: invoice\.period_end\.slice\(0, 7\)/)
  assert.match(helper, /const grouped = new Map<string, ReconstructionItem\[\]>/)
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

test('shared card form edits opening balance with protected minimums and exact distribution', () => {
  assert.match(form, /updateCardOpeningBalance\(card\.id, balancePayload\)/)
  assert.match(form, /createCardOpeningBalance\(card\.id, balancePayload\)/)
  assert.match(form, /minimumAmount: protectedMinimum\(item\.paid_amount, item\.identified_amount\)/)
  assert.match(form, /locked: Number\(item\.obligation_amount\) > 0 && Number\(item\.open_amount\) <= 0/)
  assert.match(form, /distributed === declared/)
  assert.match(form, /cents\(item\.amount\) >= cents\(item\.minimumAmount \?\? '0'\)/)
  assert.match(form, /A soma das distribuições deve corresponder ao saldo total e respeitar os mínimos protegidos/)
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
  assert.match(reconstructionForm, /currentCents \* BigInt\(count\)/)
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

test('card editing normalizes API monetary precision to two decimals before validation', () => {
  assert.match(form, /function normalizeMoneyInput\(value: string \| number \| null \| undefined\): string/)
  assert.match(form, /useState\(\(\) => normalizeMoneyInput\(card\?\.credit_limit \?\? ''\)\)/)
  assert.match(form, /useState\(\(\) => normalizeMoneyInput\(card\?\.opening_balance\?\.current_amount/)
  assert.match(form, /amount: normalizeMoneyInput\(item\.current_amount\)/)
  assert.match(form, /!\/\^\\d\+\(\?:\[.,\]\\d\{1,2\}\)\?\$\//)
})

test('expanded invoice cards keep their full content inside the modal scroll area', () => {
  assert.match(styles, /\.cards-registration-invoice \{[^}]*flex: 0 0 auto;[^}]*overflow: hidden;/s)
  assert.match(styles, /\.cards-payment-modal-scroll \{[^}]*overflow-y: auto;/s)
})

test('invoice month labels capitalize only the first word and distribution shows the remaining amount', () => {
  assert.match(form, /toLocaleDateString\('pt-PT', \{ month: 'long', year: 'numeric' \}\)\.replace\(\/\^\.\//)
  assert.match(styles, /\.cards-registration-invoice-month \{[^}]*text-transform: none;/s)
  assert.match(form, /Por distribuir: \$\{money\(declared - distributed\)\}/)
  assert.match(form, /Excesso: \$\{money\(distributed - declared\)\}/)
})


test('invoice reconstruction editing and cancellation use the shared reconstruction form without native browser dialogs', () => {
  assert.match(reconstructionForm, /initialEditingReconstructionId/)
  assert.match(reconstructionForm, /updateOpeningBalanceReconstruction\(editingReconstruction\.id/)
  assert.match(reconstructionForm, /cancelOpeningBalanceReconstruction\(confirmingCancellation\.id/)
  assert.match(reconstructionForm, /role="alertdialog"/)
  assert.doesNotMatch(reconstructionForm, /window\.confirm|window\.alert/)
  assert.match(cardsPage, /initialEditingReconstructionId=\{editingOpeningReconstructionId\}/)
  assert.doesNotMatch(cardsPage, /cards-reconstruction-edit-modal/)
})

test('persisted reconstruction editing recalculates the total and schedule from corrected fields', () => {
  assert.match(reconstructionForm, /const count = kind === 'SINGLE' \? 1 : Number\(installmentsCount\)/)
  assert.match(reconstructionForm, /const currentNumber = kind === 'SINGLE' \? 1 : Number\(currentInstallmentNumber\)/)
  assert.match(reconstructionForm, /currentCents \* BigInt\(count\)/)
  assert.match(reconstructionForm, /buildSchedule\(purchaseAmount, count, currentNumber, currentAmount\)/)
  assert.match(reconstructionForm, /installments_count: draft\.installments_count/)
  assert.match(reconstructionForm, /current_installment_number: draft\.current_installment_number/)
})
