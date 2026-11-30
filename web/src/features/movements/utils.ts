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
    const key = value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : 'undated'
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

/** Return only the installment allocation for the requested invoice period; never fall back to the full purchase or another month. */
export function purchaseAllocationForMonthExact(operation: Operation, month: string): string | null {
  if (operation.operation_type !== 'PURCHASE') return null
  let total = 0n
  let found = false
  for (const entry of operation.entries ?? []) {
    if (!entry.invoice_id || !entry.invoice?.period_end?.startsWith(month)) continue
    const match = /^(\\d+)(?:\\.(\\d{1,4}))?$/.exec(String(entry.amount))
    if (!match) continue
    total += BigInt(match[1]) * 10000n + BigInt((match[2] ?? '').padEnd(4, '0'))
    found = true
  }
  return found ? `${total / 10000n}.${String(total % 10000n).padStart(4, '0')}` : null
}

/** Sum purchase allocations for a billing cycle using decimal units (no JS floating-point arithmetic). */
export function purchaseAllocationForMonth(operation: Operation, month: string): string | null {
  if (operation.operation_type !== 'PURCHASE') return null
  let total = 0n
  let found = false
  for (const entry of operation.entries ?? []) {
    const invoice = entry.invoice
    if (!entry.invoice_id || !invoice?.period_end?.startsWith(month)) continue
    const match = /^(\d+)(?:\.(\d{1,4}))?$/.exec(String(entry.amount))
    if (!match) continue
    const units = BigInt(match[1]) * 10000n + BigInt((match[2] ?? '').padEnd(4, '0'))
    total += units
    found = true
  }
  if (!found) {
    const firstInvoiceEntry = (operation.entries ?? [])
      .filter((entry) => entry.invoice_id && entry.invoice)
      .sort((left, right) => (left.invoice?.due_date ?? '').localeCompare(right.invoice?.due_date ?? ''))[0]
    return firstInvoiceEntry?.invoice_id ? purchaseAllocationForInvoice(operation, firstInvoiceEntry.invoice_id) : null
  }
  return `${total / 10000n}.${String(total % 10000n).padStart(4, '0')}`
}

export function purchaseAllocationForInvoice(operation: Operation, invoiceId: number): string | null {
  if (operation.operation_type !== 'PURCHASE') return null
  let total = 0n
  let found = false
  for (const entry of operation.entries ?? []) {
    if (entry.invoice_id !== invoiceId) continue
    const match = /^(\d+)(?:\.(\d{1,4}))?$/.exec(String(entry.amount))
    if (!match) continue
    total += BigInt(match[1]) * 10000n + BigInt((match[2] ?? '').padEnd(4, '0'))
    found = true
  }
  if (!found) return null
  return `${total / 10000n}.${String(total % 10000n).padStart(4, '0')}`
}
