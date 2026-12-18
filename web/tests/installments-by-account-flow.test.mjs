import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const movements = await readFile(new URL('../src/features/movements/pages/MovementsPage.tsx', import.meta.url), 'utf8')
const row = await readFile(new URL('../src/features/movements/components/MovementRow.tsx', import.meta.url), 'utf8')
const form = await readFile(new URL('../src/features/movements/components/MovementForm.tsx', import.meta.url), 'utf8')
const details = await readFile(new URL('../src/features/movements/components/MovementDetailsModal.tsx', import.meta.url), 'utf8')
const app = await readFile(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
const api = await readFile(new URL('../src/api/finance.ts', import.meta.url), 'utf8')

test('Movements uses the approved MUI list, three state filters, daily groups and full-row detail navigation', () => {
  assert.ok(movements.includes("from '@mui/material'"))
  assert.ok(movements.includes("['ALL', 'Todos']"))
  assert.ok(movements.includes("['REALIZED', 'Realizados']"))
  assert.ok(movements.includes("['PENDING', 'Pendentes']"))
  assert.ok(movements.includes('<ListItemButton'))
  assert.ok(movements.includes('onOpen={() => onViewOperation(operation)}'))
  assert.ok(movements.includes('fetchOperationsPage('))
  assert.ok(movements.includes('perPage: 25'))
  assert.ok(movements.includes('groupOperationsByDate(operations, month)'))
  assert.ok(movements.includes('dayGroups.map((group)'))
  assert.doesNotMatch(movements, /movement-day-group|MovementFinancialSummary|movement-tabs|Programações|typeFilter|accountFilter|categoryFilter/)
})

test('modal body scroll locking is reference-counted and restored after the last overlay closes', () => {
  assert.match(form, /let bodyScrollLockCount = 0/)
  assert.match(form, /if \(bodyScrollLockCount === 0\) \{\s*bodyOverflowBeforeLock = document\.body\.style\.overflow/)
  assert.match(form, /mainContentElement = document\.querySelector<HTMLElement>\('\.main-content'\)/)
  assert.match(form, /mainContentElement\.style\.overflowY = 'hidden'/)
  assert.match(form, /bodyScrollLockCount \+= 1/)
  assert.match(form, /bodyScrollLockCount = Math\.max\(0, bodyScrollLockCount - 1\)/)
  assert.match(form, /if \(bodyScrollLockCount === 0\) \{\s*document\.body\.style\.overflow = bodyOverflowBeforeLock/)
  assert.match(form, /mainContentElement\.style\.overflowY = mainContentOverflowBeforeLock/)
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

test('account installment payments and reversals are managed through the MUI movement detail', () => {
  assert.match(row, /isAccountInstallment = Boolean\(operation\.installment\)/)
  assert.match(row, /Prestação \{operation\.installment!\.sequence\}/)
  assert.match(row, /&& !isAccountInstallment/)
  assert.ok(details.includes('isAccountInstallment = Boolean(installment?.plan)'))
  assert.ok(details.includes('installment?.plan ? ('))
  assert.ok(details.includes('Resumo do plano'))
  assert.ok(details.includes('Já pago'))
  assert.ok(details.includes('Por pagar'))
  assert.ok(details.includes('Prestações em falta'))
  assert.ok(details.includes('onPayInstallment(installment.id, Number(installmentAccount), installmentPaidAt)'))
  assert.ok(details.includes('onReverseInstallmentPayment(installment.id)'))
  assert.ok(details.includes('Pagar prestação'))
  assert.ok(details.includes('Reverter pagamento'))
  assert.ok(details.includes('Conta utilizada no pagamento'))
  assert.ok(details.includes('Data efetiva do pagamento'))
  assert.ok(details.includes('Alterar prestações futuras'))
  assert.ok(details.includes('A quantidade mantém-se.'))
  assert.ok(details.includes('Prestações pagas e vencidas não são alteradas.'))
  assert.ok(details.includes('monthlyDates(editNextDueAt, future.length, anchorDay)'))
  assert.ok(details.includes('onUpdateInstallmentPlan(installment.installment_plan_id'))
  assert.ok(app.includes('onPayInstallment={payAccountInstallment}'))
  assert.ok(app.includes('onReverseInstallmentPayment={reverseAccountInstallmentPayment}'))
  assert.doesNotMatch(movements, /InstallmentPlanPage|InstallmentManagementPage/)
})


