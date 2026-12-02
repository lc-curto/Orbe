import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const dialog = await readFile(new URL('../src/features/movements/components/PurchaseRefundDialog.tsx', import.meta.url), 'utf8')
const row = await readFile(new URL('../src/features/movements/components/MovementRow.tsx', import.meta.url), 'utf8')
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

test('refund UI is available from purchase rows and requires the actual destination', () => {
  assert.match(row, /Registar devolução/)
  assert.match(row, /PurchaseRefundDialog/)
  assert.match(dialog, /Crédito aplicado à fatura do cartão/)
  assert.match(dialog, /Reembolso recebido numa conta/)
  assert.match(dialog, /Fatura sugerida \(pode alterar\)/)
  assert.match(dialog, /suggestInvoice\(invoices, refundedAt\)/)
  assert.match(row, /canCancelPurchase.*cancellationWindowOpen/)
  assert.match(row, /!cancellationWindowOpen \|\| alreadyRefunded \|\| !onCancelPurchase/)
  assert.match(row, /cancellationWindowOpen/)
  assert.match(dialog, /Conta onde recebeu o reembolso/)
  assert.match(dialog, /As prestações futuras não serão canceladas automaticamente/)
  assert.match(dialog, /createIdempotencyKey/)
  assert.match(dialog, /refunded_at: refundedAt/)
})

test('refund success refreshes the finance read models and is wired to desktop and mobile', () => {
  assert.match(app, /await refundCardPurchase\(purchaseId, input\)/)
  assert.match(app, /Devolução registada\. Os valores financeiros foram atualizados\./)
  assert.match(app, /onRefundPurchase=\{refundPurchase\}/)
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
