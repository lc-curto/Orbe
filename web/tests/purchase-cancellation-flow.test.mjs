import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const row = await readFile(new URL('../src/features/movements/components/MovementRow.tsx', import.meta.url), 'utf8')
const details = await readFile(new URL('../src/features/movements/components/MovementDetailsModal.tsx', import.meta.url), 'utf8')
const dialog = await readFile(new URL('../src/features/movements/components/PurchaseCancellationDialog.tsx', import.meta.url), 'utf8')
const styles = await readFile(new URL('../src/features/movements/components/purchase-cancellation.css', import.meta.url), 'utf8')
const financeApi = await readFile(new URL('../src/api/finance.ts', import.meta.url), 'utf8')
const app = await readFile(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
const readController = await readFile(new URL('../../backend/app/Http/Controllers/Api/ReadController.php', import.meta.url), 'utf8')
const operationModel = await readFile(new URL('../../backend/app/Models/Operation.php', import.meta.url), 'utf8')
const movementsPage = await readFile(new URL('../src/features/movements/pages/MovementsPage.tsx', import.meta.url), 'utf8')
const appShellStyles = await readFile(new URL('../src/styles/app-shell.css', import.meta.url), 'utf8')
const themeStyles = await readFile(new URL('../src/styles/theme.css', import.meta.url), 'utf8')

test('purchase cancellation is managed from the invoice, not movement details', () => {
  assert.match(row, /isPurchase && operation\.state === 'REALIZED' && !operation\.has_purchase_reversal/)
  assert.match(row, /const showRowActions = showMoreActions \?\? !onViewDetails/)
  assert.match(row, /PurchaseCancellationDialog open=\{cancelPurchaseOpen\}/)
})

test('cancellation uses the authenticated API client and sends an idempotency key', () => {
  assert.match(financeApi, /cancelCardPurchase\(purchaseId: number, idempotencyKey: string\)/)
  assert.match(financeApi, /\/purchases\/\$\{purchaseId\}\/cancel/)
  assert.match(financeApi, /idempotency_key: idempotencyKey/)
  assert.match(dialog, /createIdempotencyKey/)
  assert.match(dialog, /onConfirm\(purchaseId, idempotencyKey\.current\)/)
  assert.match(dialog, /disabled=\{submitting\}/)
})

test('cancellation dialog uses MUI Dialog and handles business errors accessibly', () => {
  assert.match(dialog, /Dialog open=\{open\}/)
  assert.match(dialog, /DialogTitle/)
  assert.match(dialog, /DialogContent/)
  assert.match(dialog, /DialogActions/)
  assert.match(dialog, /role="alert"/)
  assert.match(dialog, /error\.status === 422/)
  assert.match(dialog, /error\.status === 403/)
  assert.match(dialog, /error\.status === 404/)
  assert.match(dialog, /A cancelar…/)
  assert.match(dialog, /Confirmar anulação/)
})

test('successful cancellation refreshes financial read models and reports success', () => {
  assert.match(app, /async function cancelPurchase\(purchaseId: number, idempotencyKey: string\)/)
  assert.match(app, /await cancelCardPurchase\(purchaseId, idempotencyKey\)/)
  assert.match(app, /setMovementRefreshVersion\(\(version\) => version \+ 1\)/)
  assert.match(app, /setFinancialReadModelVersion\(\(version\) => version \+ 1\)/)
  assert.match(app, /dashboard\.refresh\(\)/)
  assert.match(app, /Compra anulada\. As faturas foram atualizadas\./)
  assert.match(app, /onCancelPurchase=\{cancelPurchase\}/)
})

test('read model exposes cancellation state without per-operation queries', () => {
  assert.match(readController, /withExists\(\['purchaseReversals as has_purchase_reversal'\]\)/)
  assert.match(operationModel, /function purchaseReversals\(\)/)
  assert.match(operationModel, /'has_purchase_reversal' => 'boolean'/)
})

test('cancelled purchases and reversal records are omitted from customer movement and invoice lists', () => {
  assert.match(readController, /purchase_reversals\.source_operation_id/)
  assert.match(readController, /whereNotExists\(function \(\$reversalQuery\)/)
  assert.match(readController, /where\('operation_type', '!=', 'PURCHASE_REVERSAL'\)/)
  assert.match(readController, /where\('operations\.operation_type', 'PURCHASE'\)/)
})

test('cancellation success feedback is concise, high contrast, and readable in both themes', () => {
  assert.match(app, /Compra anulada\. As faturas foram atualizadas\./)
  assert.match(app, /notify\('Compra anulada\. As faturas foram atualizadas\.', 4000\)/)
  assert.doesNotMatch(app, /Text color="#ffffff" fontWeight="600">\{feedback\}/)
  assert.match(appShellStyles, /\.feedback-toast \* \{ color: inherit !important; \}/)
  assert.match(themeStyles, /\[data-theme="dark"\] \.feedback-toast \{ background: var\(--orbe-success-soft\) !important; border-color: var\(--orbe-success-border\) !important; color: var\(--orbe-success-text\) !important; \}/)
  assert.doesNotMatch(movementsPage, /Reversões cartão/)
})

test('cancellation styles adapt narrow viewports and use theme tokens', () => {
  assert.match(styles, /var\(--orbe-form-text\)/)
  assert.match(styles, /var\(--orbe-form-surface\)/)
  assert.match(styles, /@media \(max-width: 520px\)/)
  assert.match(styles, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/)
  assert.match(styles, /overflow-wrap: anywhere/)
})
