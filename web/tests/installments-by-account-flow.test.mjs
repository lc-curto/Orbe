import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const movements = await readFile(new URL('../src/features/movements/pages/MovementsPage.tsx', import.meta.url), 'utf8')
const row = await readFile(new URL('../src/features/movements/components/MovementRow.tsx', import.meta.url), 'utf8')
const form = await readFile(new URL('../src/features/movements/components/MovementForm.tsx', import.meta.url), 'utf8')
const details = await readFile(new URL('../src/features/movements/components/MovementDetailsModal.tsx', import.meta.url), 'utf8')
const app = await readFile(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
const api = await readFile(new URL('../src/api/finance.ts', import.meta.url), 'utf8')
const filters = await readFile(new URL('../src/features/movements/styles/movement-filters.css', import.meta.url), 'utf8')

test('movement list uses only the approved three status filters and no type, account or category filters', () => {
  assert.doesNotMatch(movements, /movement-type-filter-row/)
  assert.match(movements, /className="movement-filter-row"/)
  assert.match(movements, /\['ALL', 'Todos'\], \['PENDING', 'Pendentes'\], \['REALIZED', 'Realizados'\]/)
  assert.doesNotMatch(movements, /typeFilter|accountFilter|categoryFilter|<label>Tipo<select|<label>Conta<select|<label>Categoria<select/)
  assert.match(movements, /group\.operations\.map\(\(operation\) => <MovementRow/)
  assert.match(filters, /movement-filter-row[\s\S]*overflow-x: auto/)
})

test('modal body scroll locking is reference-counted and restored after the last overlay closes', () => {
  assert.match(form, /let bodyScrollLockCount = 0/)
  assert.match(form, /if \(bodyScrollLockCount === 0\) bodyOverflowBeforeLock = document\.body\.style\.overflow/)
  assert.match(form, /bodyScrollLockCount \+= 1/)
  assert.match(form, /bodyScrollLockCount = Math\.max\(0, bodyScrollLockCount - 1\)/)
  assert.match(form, /if \(bodyScrollLockCount === 0\) \{\s*document\.body\.style\.overflow = bodyOverflowBeforeLock/)
})

test('global navigation closes transient account overlays before switching pages', () => {
  assert.match(app, /function navigateTo\(page: string\)[\s\S]*setMorePagesOpen\(false\)[\s\S]*setAddMenuOpen\(false\)[\s\S]*setAccountMenuOpen\(false\)/)
})

test('account installment creation uses the dedicated API without assigning a future account', () => {
  assert.match(form, /createInstallmentPlan\(/)
  assert.match(form, /installmentPlanIdempotency\.current\.fingerprint !== fingerprint/)
  assert.match(form, /total_amount: normalizedAmount/)
  assert.match(form, /installments_count: Number\(installmentCount\)/)
  assert.match(form, /first_due_at: date/)
  assert.match(form, /incurred_at: expenseDate/)
  assert.match(form, /first_installment_paid: firstInstallmentPaid/)
  assert.match(form, /account_id: Number\(firstPaidAccount\)/)
  assert.doesNotMatch(form, /Conta prevista para as prestações/)
  assert.match(api, /apiRequest<InstallmentPlan>\('\/installment-plans'/)
  assert.match(api, /method: 'PATCH'/)
  assert.match(form, /createInstallmentPlan\(/)
})

test('installment payment and reversal stay inside the existing movement detail modal', () => {
  assert.match(row, /isAccountInstallment = Boolean\(operation\.installment\)/)
  assert.match(row, /Prestação \{operation\.installment!\.sequence\}/)
  assert.match(row, /&& !isAccountInstallment/)
  assert.match(details, /&& !operation\.installment/)
  assert.match(details, /movement-details-installment-plan/)
  assert.match(details, /Data da despesa/)
  assert.match(details, /Já pago/)
  assert.match(details, /Por pagar/)
  assert.match(details, /Prestações em falta/)
  assert.match(details, /previewAnchorDay/)
  assert.match(details, /monthlyDates\(editNextDueAt, future\.length, previewAnchorDay\)/)
  assert.match(details, /onPayInstallment\(installment\.id, Number\(installmentAccount\), installmentPaidAt\)/)
  assert.match(details, /onReverseInstallmentPayment\(installment\.id\)/)
  assert.match(details, /Conta utilizada no pagamento/)
  assert.match(details, /Reverter pagamento/)
  assert.match(details, /Alterar prestações futuras/)
  assert.match(details, /A quantidade de prestações mantém-se/)
  assert.match(details, /Prestações pagas e vencidas não são alteradas/)
  assert.match(details, /onUpdateInstallmentPlan\(installment\.installment_plan_id/)
  assert.match(app, /onPayInstallment=\{payAccountInstallment\}/)
  assert.match(app, /onReverseInstallmentPayment=\{reverseAccountInstallmentPayment\}/)
  assert.doesNotMatch(movements, /InstallmentPlanPage|InstallmentManagementPage/)
})
