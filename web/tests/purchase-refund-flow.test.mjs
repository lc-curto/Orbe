import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const dialog = await readFile(new URL('../src/features/movements/components/PurchaseRefundDialog.tsx', import.meta.url), 'utf8')
const row = await readFile(new URL('../src/features/movements/components/MovementRow.tsx', import.meta.url), 'utf8')
const details = await readFile(new URL('../src/features/movements/components/MovementDetailsModal.tsx', import.meta.url), 'utf8')
const api = await readFile(new URL('../src/api/finance.ts', import.meta.url), 'utf8')
const app = await readFile(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
const controller = await readFile(new URL('../../backend/app/Http/Controllers/Api/FinancialController.php', import.meta.url), 'utf8')
const routes = await readFile(new URL('../../backend/routes/api.php', import.meta.url), 'utf8')
const service = await readFile(new URL('../../backend/app/Services/PurchaseRefundService.php', import.meta.url), 'utf8')
const operation = await readFile(new URL('../../backend/app/Models/Operation.php', import.meta.url), 'utf8')
const readController = await readFile(new URL('../../backend/app/Http/Controllers/Api/ReadController.php', import.meta.url), 'utf8')
const dashboard = await readFile(new URL('../../backend/app/Services/DashboardReadService.php', import.meta.url), 'utf8')
const routeRead = await readFile(new URL('../../backend/app/Services/FinancialRouteReadService.php', import.meta.url), 'utf8')

test('purchase refund API requires destination, effective date and idempotency key', () => {
  assert.match(routes, /purchases\/\{purchase\}\/refunds/)
  assert.match(controller, /refundPurchase\(Request \$request, Operation \$purchase, PurchaseRefundService \$service\)/)
  assert.match(controller, /destination_type.*in:INVOICE,ACCOUNT/)
  assert.match(controller, /destination_id.*required/)
  assert.match(controller, /refunded_at.*date_format:Y-m-d/)
  assert.match(controller, /idempotency_key.*required/)
})

test('refund service preserves purchase history and enforces cumulative amount and actual destination', () => {
  assert.match(service, /purchase->operation_type !== 'PURCHASE'/)
  assert.match(service, /where\('operation_type', 'PURCHASE_REFUND'\)/)
  assert.match(service, /remainingRefundable/)
  assert.match(service, /source_operation_id/)
  assert.match(service, /destinationType === 'ACCOUNT'/)
  assert.match(service, /destinationType === 'INVOICE'/)
  assert.match(service, /purchaseCardIds/)
  assert.match(service, /effect' => 'INCREASE'/)
  assert.match(service, /DB::transaction/)
})

test('refund management is handled from the invoice, not movement details', () => {
  assert.match(dialog, /Crédito na fatura do cartão/)
  assert.match(dialog, /Dinheiro numa conta/)
  assert.match(dialog, /Fatura que recebeu o crédito/)
  assert.match(dialog, /suggestInvoice\(invoices, refundedAt\)/)
  assert.match(dialog, /Devolução de/)
  assert.match(dialog, /O crédito será aplicado à fatura selecionada/)
  assert.match(dialog, /O que aconteceu às prestações futuras\?/)
  assert.match(dialog, /Continuaram iguais/)
  assert.match(dialog, /Foram reduzidas/)
  assert.match(dialog, /Foram canceladas/)
  assert.match(dialog, /Novo valor de cada prestação/)
  assert.match(dialog, /Quantidade de prestações canceladas/)
  assert.match(api, /installment_plan_action/)
  assert.match(dialog, /O saldo da conta aumentará/)
  assert.match(dialog, /createIdempotencyKey/)
  assert.match(dialog, /refunded_at: refundedAt/)
  assert.doesNotMatch(dialog, /Ainda estou à espera|Registar devolução pendente|onCreatePending/)
  assert.match(row, /movement-purchase-context/)
})

test('refund success refreshes the finance read models and closes stale details', () => {
  assert.match(app, /await refundCardPurchase\(purchaseId, input\)/)
  assert.match(app, /Devolução registada\. Os valores financeiros foram atualizados\./)
  assert.match(app, /onRefundPurchase=\{refundPurchase\}/)
  assert.match(app, /setSelectedMovement\(null\)/)
  assert.match(app, /finance\.refresh\(\)/)
  assert.match(app, /dashboard\.refresh\(\)/)
  assert.match(app, /setFinancialReadModelVersion\(\(version\) => version \+ 1\)/)
})

test('purchase refund totals are exposed by the read model and cash refunds do not become income', () => {
  assert.match(operation, /function purchaseRefunds\(\)/)
  assert.match(readController, /purchaseRefunds as refunded_amount/)
  assert.match(readController, /purchaseAllocations\.invoice/)
  assert.match(dashboard, /purchaseAccountRefundsForMonth/)
  assert.match(routeRead, /\$operationType !== 'PURCHASE_REFUND'/)
})

test('realized purchase refund details use a compact source and destination hierarchy', () => {
  assert.match(details, /title=\{isPurchaseRefund \? 'Devolução de compra'/)
  assert.match(details, /description=\{isPurchaseRefund \? undefined/)
  assert.match(details, /Compra original/)
  assert.match(details, /Destino do crédito/)
  assert.doesNotMatch(details, /Crédito associado à fatura|não é rendimento comum/)
  assert.match(details, /movement-details-refund-destination-row/)
})


test('refunds are visible in invoice activity and linked to the original purchase', async () => {
  const cardsPage = await readFile(new URL('../src/features/cards/pages/CardsPage.tsx', import.meta.url), 'utf8')
  assert.match(api, /invoiceId\?: number/)
  assert.match(api, /params\.set\('invoice_id', String\(query\.invoiceId\)\)/)
  assert.match(readController, /'invoice_id' => \['sometimes', 'required', 'integer', 'min:1'\]/)
  assert.match(readController, /whereHas\('entries'.*invoice_id/s)
  assert.match(cardsPage, /fetchOperationsPage\(\{ invoiceId: selectedInvoiceId, type: 'PURCHASE_REFUND'/)
  assert.match(cardsPage, /selectedInvoiceRefunds\.map/)
  assert.match(cardsPage, /onViewDetails=\{onViewOperation\}/)
})

test('purchase details distinguish refund status from the still-active installment plan', () => {
  assert.match(row, /Parcialmente devolvida/)
  assert.match(row, /Plano mantido/)
  assert.match(details, /Compra integralmente devolvida/)
  assert.match(details, /O Orbe mantém as prestações futuras/)
  assert.match(details, /Plano original:.*prestações/)
})
