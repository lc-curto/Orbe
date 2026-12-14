import type { CardInvoice, Operation, RecurrenceOccurrence } from '../../../api/types'
import type { RouteDay, RouteFilter, RouteFlowFilter } from '../types'

export type RouteDayDetailItem =
  | { type: 'operation'; id: number; date: string; operation: Operation }
  | { type: 'occurrence'; id: number; date: string; occurrence: RecurrenceOccurrence }
  | { type: 'invoice'; id: number; date: string; invoice: CardInvoice }

export function buildRouteDayDetailItems(input: {
  operations: Operation[]
  invoices: CardInvoice[]
  recurrenceOccurrences: RecurrenceOccurrence[]
  filter: RouteFilter
}): RouteDayDetailItem[] {
  const { operations, invoices, recurrenceOccurrences, filter } = input
  const items: RouteDayDetailItem[] = [
    ...operations
      .filter((operation) => {
        if (['PURCHASE', 'PURCHASE_REFUND', 'PURCHASE_REVERSAL', 'CARD_OPENING_BALANCE'].includes(operation.operation_type)) return false
        if (filter === 'INCOME') return operation.operation_type === 'INCOME'
        if (filter === 'ADJUSTMENTS') return operation.operation_type === 'ACCOUNT_OPENING_BALANCE'
        if (filter === 'FIXED' || filter === 'VARIABLE') {
          return ['EXPENSE', 'INCOME'].includes(operation.operation_type) &&
            operation.category?.classification === filter
        }
        return true
      })
      .map((operation) => ({
        type: 'operation' as const,
        id: operation.id,
        date: (operation.transaction_at ?? operation.effective_at ?? operation.planned_at ?? '').slice(0, 10),
        operation,
      })),
    ...recurrenceOccurrences
      .filter((occurrence) =>
        filter !== 'ADJUSTMENTS' &&
        (filter !== 'INCOME' || occurrence.schedule?.nature === 'INCOME') &&
        ((filter !== 'FIXED' && filter !== 'VARIABLE') || occurrence.category?.classification === filter),
      )
      .map((occurrence) => ({
        type: 'occurrence' as const,
        id: occurrence.id,
        date: occurrence.scheduled_at.slice(0, 10),
        occurrence,
      })),
    ...invoices
      .filter(() => filter !== 'INCOME' && filter !== 'ADJUSTMENTS' && filter !== 'FIXED' && filter !== 'VARIABLE')
      .map((invoice) => ({
        type: 'invoice' as const,
        id: invoice.id,
        date: invoice.due_date.slice(0, 10),
        invoice,
      })),
  ]

  const typeOrder = { operation: 0, occurrence: 1, invoice: 2 }
  return items.sort((left, right) =>
    right.date.localeCompare(left.date) ||
    typeOrder[left.type] - typeOrder[right.type] ||
    right.id - left.id,
  )
}

export function hasRouteDayMovements(day: RouteDay, flowFilter: RouteFlowFilter): boolean {
  const matchesFlow = (nature: 'INCOME' | 'EXPENSE') => flowFilter === 'ALL' || flowFilter === nature
  return day.operations.length > 0 ||
    day.invoices.length > 0 ||
    day.recurrenceOccurrences.some((occurrence) => matchesFlow(occurrence.schedule?.nature ?? 'EXPENSE')) ||
    day.overdueItems.some((item) => matchesFlow(item.nature))
}
