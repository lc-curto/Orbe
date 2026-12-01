import type { Operation } from '../../api/types'

export type PeriodTotals = { income: number; expenses: number }

export type DailyTotals = { day: number; income: number; expenses: number }

export function dailyTotalsForMonth(operations: Operation[], month: string): DailyTotals[] {
  const [year, monthNumber] = month.split('-').map(Number)
  const daysInMonth = new Date(year, monthNumber, 0).getDate()
  const daily = Array.from({ length: daysInMonth }, (_, index) => ({ day: index + 1, income: 0, expenses: 0 }))

  operations.forEach((operation) => {
    if (!isRealizedOperation(operation) || operationMonth(operation) !== month) return
    if (operation.operation_type !== 'INCOME' && !isReportableExpenseOperation(operation)) return
    const day = Number(operation.effective_at?.slice(8, 10))
    const amount = Number(operation.amount)
    if (!Number.isInteger(day) || day < 1 || day > daysInMonth || !Number.isFinite(amount)) return
    if (operation.operation_type === 'INCOME') daily[day - 1].income += amount
    else daily[day - 1].expenses += amount
  })

  return daily
}

export function monthOf(value?: string | null) {
  return value ? value.slice(0, 7) : ''
}

export function shiftMonth(month: string, offset: number) {
  const [year, number] = month.split('-').map(Number)
  const date = new Date(year, number - 1 + offset, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

export function monthLabel(month: string, style: 'short' | 'long' = 'short') {
  const date = new Date(`${month}-01T12:00:00`)
  return new Intl.DateTimeFormat('pt-PT', { month: style, year: 'numeric' }).format(date)
}

export function operationMonth(operation: Operation) {
  return monthOf(operation.effective_at)
}

export function isRealizedOperation(operation: Operation) {
  return operation.state === 'REALIZED' && Boolean(operation.effective_at)
}

/** Card purchases are expenses on the purchase date; invoice settlement is a separate operation type. */
export function isReportableExpenseOperation(operation: Operation) {
  return operation.operation_type === 'EXPENSE' || operation.operation_type === 'PURCHASE'
}

export function totalsFor(operations: Operation[]): PeriodTotals {
  return operations.reduce((totals, operation) => {
    if (!isRealizedOperation(operation)) return totals
    const amount = Number(operation.amount)
    if (!Number.isFinite(amount)) return totals
    if (operation.operation_type === 'INCOME') totals.income += amount
    if (isReportableExpenseOperation(operation)) totals.expenses += amount
    return totals
  }, { income: 0, expenses: 0 })
}

export function expensesByCategory(operations: Operation[]) {
  const grouped = new Map<string, number>()
  operations.forEach((operation) => {
    if (!isRealizedOperation(operation) || !isReportableExpenseOperation(operation)) return
    const amount = Number(operation.amount)
    if (!Number.isFinite(amount)) return
    const name = operation.category?.name ?? 'Sem categoria'
    grouped.set(name, (grouped.get(name) ?? 0) + amount)
  })
  return [...grouped.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
}

export function activityByAccount(operations: Operation[]) {
  const grouped = new Map<string, number>()
  operations.forEach((operation) => {
    if (operation.operation_type === 'TRANSFER') return
    const amount = Number(operation.amount)
    if (!Number.isFinite(amount)) return
    const name = operation.account?.name ?? operation.entries?.find((entry) => entry.account)?.account?.name ?? 'Conta não identificada'
    grouped.set(name, (grouped.get(name) ?? 0) + amount)
  })
  return [...grouped.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
}
