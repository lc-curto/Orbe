import type { Operation } from '../../api/types'

export function typeLabel(type: string) {
  return ({ EXPENSE: 'Gasto', INCOME: 'Ganho', TRANSFER: 'Transferência', PURCHASE: 'Compra no cartão', PURCHASE_REFUND: 'Devolução de compra', PURCHASE_REVERSAL: 'Compra anulada', CARD_OPENING_BALANCE: 'Saldo inicial do cartão', ACCOUNT_OPENING_BALANCE: 'Saldo inicial da conta', INVOICE_PAYMENT: 'Pagamento de fatura', PAYMENT_REVERSAL: 'Reversão de pagamento de fatura' } as Record<string, string>)[type] ?? type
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

/** Dashboard-only recent list: use the displayed installment date and never surface future-dated movements. */
export function dashboardRecentOperations(operations: Operation[], month: string, todayKey: string): Operation[] {
  return operations
    // Technical opening-balance records represent card debt, not user activity.
    .filter((operation) => !['CARD_OPENING_BALANCE', 'CARD_OPENING_BALANCE_ADJUSTMENT'].includes(operation.operation_type))
    .filter((operation) => operation.state === 'REALIZED')
    .filter((operation) => operation.operation_type !== 'PURCHASE' || purchaseAllocationForMonthExact(operation, month) !== null)
    // Dashboard shows realized activity by the actual purchase date.
    // The invoice cycle date can be later in the month and must not hide a purchase
    // that has already happened or make it appear as a future movement.
    .filter((operation) => {
      const date = movementDate(operation)
      return date !== null && date.slice(0, 10) <= todayKey
    })
    .sort((left, right) => {
      const leftDate = movementDate(left)?.slice(0, 10) ?? ''
      const rightDate = movementDate(right)?.slice(0, 10) ?? ''
      return rightDate.localeCompare(leftDate) || right.id - left.id
    })
    .slice(0, 4)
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

export function groupOperationsByDate(operations: Operation[], installmentMonth?: string): MovementDayGroup[] {
  const groups = new Map<string, MovementDayGroup>()
  for (const operation of operations) {
    const installment = installmentMonth ? purchaseAllocationForMonthInstallment(operation, installmentMonth) : null
    const value = installment?.date ?? operation.installment?.due_at ?? movementDate(operation)
    const key = value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : 'undated'
    const label = movementDayLabel(key)
    const group = groups.get(key) ?? { key, label, operations: [] }
    group.operations.push(operation)
    groups.set(key, group)
  }
  return [...groups.values()].sort((left, right) => {
    if (left.key === 'undated') return 1
    if (right.key === 'undated') return -1
    const leftDate = left.key
    const rightDate = right.key
    return rightDate.localeCompare(leftDate)
  })
}

type PurchaseInstallmentInfo = { amount: string; originalAmount: string; discountAmount: string; action: 'REDUCED' | 'CANCELLED' | null; index: number; total: number; date: string | null }

function amountToUnits(value: string | number): bigint | null {
  const match = /^(\d+)(?:\.(\d{1,4}))?$/.exec(String(value))
  if (!match) return null
  return BigInt(match[1]) * 10000n + BigInt((match[2] ?? '').padEnd(4, '0'))
}

function unitsToAmount(value: bigint): string {
  return `${value / 10000n}.${String(value % 10000n).padStart(4, '0')}`
}

function installmentDateFromPurchase(operation: Operation, installmentIndex: number): string | null {
  const purchasedAt = operation.purchased_at ?? operation.transaction_at ?? operation.effective_at ?? operation.planned_at
  if (!purchasedAt || !/^\d{4}-\d{2}-\d{2}$/.test(purchasedAt.slice(0, 10))) return null
  const [year, month, day] = purchasedAt.slice(0, 10).split('-').map(Number)
  const targetMonth = month - 1 + installmentIndex - 1
  const targetYear = year + Math.floor(targetMonth / 12)
  const normalizedMonth = ((targetMonth % 12) + 12) % 12
  const lastDay = new Date(targetYear, normalizedMonth + 1, 0).getDate()
  const targetDay = Math.min(day, lastDay)
  return String(targetYear) + '-' + String(normalizedMonth + 1).padStart(2, '0') + '-' + String(targetDay).padStart(2, '0')
}

export function purchaseInstallmentDateFromIndex(operation: Operation, installmentIndex: number): string | null {
  return installmentDateFromPurchase(operation, installmentIndex)
}

function purchaseInstallmentForInvoice(operation: Operation, invoiceId: number): PurchaseInstallmentInfo | null {
  if (operation.operation_type !== 'PURCHASE') return null

  // Purchase allocations, not financial entries, are the source of truth for installments.
  const sourceAllocations = operation.purchase_allocations?.length
    ? operation.purchase_allocations.map((allocation) => ({
      invoiceId: allocation.invoice_id,
      periodEnd: allocation.invoice?.period_end ?? '',
      amount: amountToUnits(allocation.adjusted_amount ?? allocation.amount),
      originalAmount: amountToUnits(allocation.amount) ?? 0n,
      discountAmount: amountToUnits(allocation.plan_adjustment_discount ?? '0') ?? 0n,
      action: allocation.plan_adjustment_action ?? null,
    }))
    : (operation.entries ?? []).map((entry) => ({
      invoiceId: entry.invoice_id ?? 0,
      periodEnd: entry.invoice?.period_end ?? '',
      amount: amountToUnits(entry.amount),
      originalAmount: amountToUnits(entry.amount),
      discountAmount: 0n,
      action: null,
    }))

  const allocations = sourceAllocations
    .filter((entry) => entry.invoiceId > 0 && entry.periodEnd && entry.amount !== null)
    .map((entry) => ({ ...entry, amount: entry.amount as bigint }))
    .sort((left, right) => left.periodEnd.localeCompare(right.periodEnd) || left.invoiceId - right.invoiceId)
  const allocation = allocations.find((entry) => entry.invoiceId === invoiceId)
  if (!allocation) return null

  const index = allocations.findIndex((entry) => entry.invoiceId === invoiceId) + 1
  const matchingAllocations = allocations.filter((entry) => entry.invoiceId === invoiceId)
  const amount = matchingAllocations.reduce((sum, entry) => sum + entry.amount, 0n)
  const originalAmount = matchingAllocations.reduce((sum, entry) => sum + (entry.originalAmount ?? 0n), 0n)
  const discountAmount = matchingAllocations.reduce((sum, entry) => sum + entry.discountAmount, 0n)
  const action = matchingAllocations.some((entry) => entry.action === 'CANCELLED')
    ? 'CANCELLED'
    : matchingAllocations.some((entry) => entry.action === 'REDUCED') ? 'REDUCED' : null
  // Place the installment in its invoice cycle month, not the original purchase month.
  return { amount: unitsToAmount(amount), originalAmount: unitsToAmount(originalAmount), discountAmount: unitsToAmount(discountAmount), action, index, total: operation.installments_count ?? allocations.length, date: allocation.periodEnd.slice(0, 10) || installmentDateFromPurchase(operation, index) }
}

/** Exact monthly allocation. A missing invoice allocation means the purchase is not part of this month. */
export function purchaseAllocationForMonthExact(operation: Operation, month: string): string | null {
  return purchaseAllocationForMonthInstallment(operation, month)?.amount ?? null
}

export function purchaseAllocationForMonthInstallment(operation: Operation, month: string): PurchaseInstallmentInfo | null {
  if (operation.operation_type !== 'PURCHASE') return null
  const invoiceId = operation.purchase_allocations !== undefined
    ? operation.purchase_allocations.find((allocation) => allocation.invoice?.period_end?.startsWith(month))?.invoice_id
    : (operation.entries ?? []).find((entry) => entry.invoice_id && entry.invoice?.period_end?.startsWith(month))?.invoice_id
  return invoiceId ? purchaseInstallmentForInvoice(operation, invoiceId) : null
}

export function purchaseAllocationAdjustmentForMonth(operation: Operation, month: string): { originalAmount: string; discountAmount: string; action: 'REDUCED' | 'CANCELLED' } | null {
  const installment = purchaseAllocationForMonthInstallment(operation, month)
  return installment?.action ? {
    originalAmount: installment.originalAmount,
    discountAmount: installment.discountAmount,
    action: installment.action,
  } : null
}

export function purchaseAllocationForMonth(operation: Operation, month: string): string | null {
  return purchaseAllocationForMonthInstallment(operation, month)?.amount ?? null
}

export function purchaseAllocationForInvoice(operation: Operation, invoiceId: number): string | null {
  return purchaseInstallmentForInvoice(operation, invoiceId)?.amount ?? null
}

export function purchaseInstallmentDateForInvoice(operation: Operation, invoiceId: number): string | null {
  return purchaseInstallmentForInvoice(operation, invoiceId)?.date ?? null
}

export function purchaseInstallmentDateForMonth(operation: Operation, month: string): string | null {
  return purchaseAllocationForMonthInstallment(operation, month)?.date ?? null
}

export function purchaseInstallmentLabelForInvoice(operation: Operation, invoiceId: number): string | null {
  const installment = purchaseInstallmentForInvoice(operation, invoiceId)
  return installment && installment.total > 1 ? `${installment.index}/${installment.total}` : null
}
export function purchaseOriginalDateForMonth(operation: Operation, month: string): string | null {
  return purchaseAllocationForMonthInstallment(operation, month)
    ? operation.purchased_at ?? operation.transaction_at ?? operation.effective_at ?? operation.planned_at ?? null
    : null
}

export function purchaseInstallmentLabelForMonth(operation: Operation, month: string): string | null {
  const installment = purchaseAllocationForMonthInstallment(operation, month)
  return installment && installment.total > 1 ? `${installment.index}/${installment.total}` : null
}
export function purchaseInstallmentLabelForMonthExact(operation: Operation, month: string): string | null {
  return purchaseInstallmentLabelForMonth(operation, month)
}
