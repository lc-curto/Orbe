import type { Operation } from '../../api/types'

export function typeLabel(type: string) {
  return ({ EXPENSE: 'Gasto', INCOME: 'Ganho', TRANSFER: 'Transferência', PURCHASE: 'Compra no cartão', PURCHASE_REFUND: 'Reembolso de cartão', PURCHASE_REVERSAL: 'Reversão de compra no cartão', CARD_OPENING_BALANCE: 'Saldo inicial do cartão', ACCOUNT_OPENING_BALANCE: 'Saldo inicial da conta' } as Record<string, string>)[type] ?? type
}

export function stateLabel(state: string) {
  return ({ PENDING: 'Pendente', REALIZED: 'Realizada', CANCELLED: 'Cancelada', ACTIVE: 'Ativa', PAUSED: 'Pausada', ENDED: 'Terminada' } as Record<string, string>)[state] ?? state
}

export function movementName(operation: Operation) {
  return operation.description || typeLabel(operation.operation_type)
}

export function movementAccount(operation: Operation) {
  return operation.account?.name ?? operation.planned_account?.name ?? operation.entries?.find((entry) => entry.account)?.account?.name ?? 'Conta não identificada'
}

export function movementDate(operation: Operation) {
  return operation.transaction_at ?? operation.effective_at ?? operation.planned_at ?? null
}

type MovementDayGroup = {
  key: string
  label: string
  operations: Operation[]
}

function movementDayLabel(key: string) {
  if (key === 'undated') return 'Sem data'
  const [year, month, day] = key.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  const today = new Date()
  const todayKey = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  const dateKey = Date.UTC(year, month - 1, day)
  const dayDifference = Math.round((todayKey - dateKey) / 86_400_000)
  const dateLabel = new Intl.DateTimeFormat('pt-PT', {
    day: '2-digit',
    month: 'short',
    ...(year !== today.getFullYear() ? { year: 'numeric' } : {}),
  }).format(date).replace(/ de /g, ' ')
  if (dayDifference === 0) return `Hoje · ${dateLabel}`
  if (dayDifference === 1) return `Ontem · ${dateLabel}`
  const weekday = new Intl.DateTimeFormat('pt-PT', { weekday: 'long' }).format(date)
  return `${weekday.charAt(0).toUpperCase() + weekday.slice(1)}, ${dateLabel}`
}

export function groupOperationsByDate(operations: Operation[]): MovementDayGroup[] {
  const groups = new Map<string, MovementDayGroup>()
  for (const operation of operations) {
    const value = movementDate(operation)
    const key = value && /^\\d{4}-\\d{2}-\\d{2}/.test(value) ? value.slice(0, 10) : 'undated'
    const group = groups.get(key) ?? { key, label: movementDayLabel(key), operations: [] }
    group.operations.push(operation)
    groups.set(key, group)
  }
  return [...groups.values()].sort((left, right) => {
    if (left.key === 'undated') return 1
    if (right.key === 'undated') return -1
    return right.key.localeCompare(left.key)
  })
}

type PurchaseInstallmentInfo = { amount: string; index: number; total: number }

function amountToUnits(value: string | number): bigint | null {
  const match = /^(\\d+)(?:\\.(\\d{1,4}))?$/.exec(String(value))
  if (!match) return null
  return BigInt(match[1]) * 10000n + BigInt((match[2] ?? '').padEnd(4, '0'))
}

function unitsToAmount(value: bigint): string {
  return `${value / 10000n}.${String(value % 10000n).padStart(4, '0')}`
}

function purchaseInstallmentForInvoice(operation: Operation, invoiceId: number): PurchaseInstallmentInfo | null {
  if (operation.operation_type !== 'PURCHASE') return null
  const allocations = (operation.entries ?? [])
    .filter((entry) => entry.invoice_id && entry.invoice?.period_end && amountToUnits(entry.amount) !== null)
    .map((entry) => ({ invoiceId: entry.invoice_id as number, periodEnd: entry.invoice!.period_end, amount: amountToUnits(entry.amount)! }))
    .sort((left, right) => left.periodEnd.localeCompare(right.periodEnd) || left.invoiceId - right.invoiceId)
  const allocation = allocations.find((entry) => entry.invoiceId === invoiceId)
  if (!allocation) return null
  const index = allocations.findIndex((entry) => entry.invoiceId === invoiceId) + 1
  const amount = allocations.filter((entry) => entry.invoiceId === invoiceId).reduce((sum, entry) => sum + entry.amount, 0n)
  return { amount: unitsToAmount(amount), index, total: operation.installments_count ?? allocations.length }
}

export function purchaseAllocationForMonthExact(operation: Operation, month: string): string | null {
  const installment = purchaseInstallmentForMonth(operation, month)
  return installment?.amount ?? null
}

/** Exact monthly allocation. A missing invoice allocation means the purchase is not part of this month. */
export function purchaseAllocationForMonth(operation: Operation, month: string): string | null {
  return purchaseAllocationForMonthExact(operation, month)
}

export function purchaseAllocationForMonthInstallment(operation: Operation, month: string): PurchaseInstallmentInfo | null {
  if (operation.operation_type !== 'PURCHASE') return null
  const invoice = (operation.entries ?? [])
    .filter((entry) => entry.invoice_id && entry.invoice?.period_end?.startsWith(month))
    .sort((left, right) => (left.invoice?.period_end ?? '').localeCompare(right.invoice?.period_end ?? ''))[0]
  return invoice?.invoice_id ? purchaseInstallmentForInvoice(operation, invoice.invoice_id) : null
}

export function purchaseAllocationForMonth(operation: Operation, month: string): string | null {
  return purchaseAllocationForMonthInstallment(operation, month)?.amount ?? null
}

export function purchaseAllocationForInvoice(operation: Operation, invoiceId: number): string | null {
  return purchaseInstallmentForInvoice(operation, invoiceId)?.amount ?? null
}

export function purchaseInstallmentLabelForInvoice(operation: Operation, invoiceId: number): string | null {
  const installment = purchaseInstallmentForInvoice(operation, invoiceId)
  return installment && installment.total > 1 ? `${installment.index}/${installment.total}` : null
}

export function purchaseInstallmentLabelForMonth(operation: Operation, month: string): string | null {
  const installment = purchaseAllocationForMonthInstallment(operation, month)
  return installment && installment.total > 1 ? `${installment.index}/${installment.total}` : null
}

export function purchaseInstallmentLabelForMonthExact(operation: Operation, month: string): string | null {
  return purchaseInstallmentLabelForMonth(operation, month)
}
