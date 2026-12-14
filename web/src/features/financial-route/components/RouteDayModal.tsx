import { useMemo, useState } from 'react'
import type { Account, CardInvoice, Category, FinancialRouteOverdueItem, Operation, RecurrenceOccurrence } from '../../../api/types'
import { MovementRow } from '../../movements/components/MovementRow'
import { RecurrenceOccurrenceRow } from './RecurrenceOccurrenceRow'
import { MovementDetailsModal } from '../../movements/components/MovementDetailsModal'
import { routeFilterOptions, type RouteFilter } from '../types'
import { buildRouteDayDetailItems } from './routeDayDetails'
import { formatInvoicePeriod, formatMoneyUnits, parseMoneyUnits } from '../projection'
import { useCurrency } from '../../currency/useCurrency'

function openingBalanceSign(operation: Operation): string {
  const entry = operation.entries?.find((item) => item.account_id === operation.account_id) ?? operation.entries?.[0]
  return entry?.effect === 'DECREASE' ? '−' : '+'
}

function displayAmount(value: string, symbol: string): string {
  const units = parseMoneyUnits(value)
  return units === null ? '—' : formatMoneyUnits(units) + ' ' + symbol
}

function formatDayModalTitle(value: string): string {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  if (!year || !month || !day) return value
  const title = new Intl.DateTimeFormat('pt-PT', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(year, month - 1, day))
  return title.charAt(0).toLocaleUpperCase('pt-PT') + title.slice(1)
}

export function RouteDayModal({ date, operations, accounts, categories, onUpdateOccurrence, onCancelOccurrence, onConfirmOperation, onEditOperation, onViewOperation, onConfirmOccurrence, invoices = [], recurrenceOccurrences = [], overdueItems = [], filter, onFilterChange, onClose }: {
  date: string
  operations: Operation[]
  accounts: Account[]
  categories: Category[]
  onUpdateOccurrence: (occurrenceId: number, input: { amount: string; category_id: number; description: string; scheduled_at?: string }, andFollowing: boolean) => Promise<void>
  onCancelOccurrence: (occurrenceId: number, andFollowing: boolean) => Promise<void>
  onConfirmOperation: (operationId: number, accountId: number, effectiveAt: string) => Promise<void>
  onEditOperation: (operation: Operation) => void
  onViewOperation: (operation: Operation) => void
  onConfirmOccurrence: (occurrenceId: number, accountId: number, effectiveAt: string) => Promise<void>
  invoices?: CardInvoice[]
  recurrenceOccurrences?: RecurrenceOccurrence[]
  overdueItems?: FinancialRouteOverdueItem[]
  filter: RouteFilter
  onFilterChange: (filter: RouteFilter) => void
  onClose: () => void
}) {
  const { symbol } = useCurrency()
  const [pageState, setPageState] = useState({ key: '', page: 1 })
  const [selectedOccurrence, setSelectedOccurrence] = useState<RecurrenceOccurrence | null>(null)
  const filtersKey = JSON.stringify([date, filter])
  const page = pageState.key === filtersKey ? pageState.page : 1
  const pageSize = 20
  const overdueOperationIds = new Set(overdueItems.flatMap((item) => item.operation_id === null ? [] : [item.operation_id]))
  const overdueOccurrenceIds = new Set(overdueItems.flatMap((item) => item.occurrence_id == null ? [] : [item.occurrence_id]))
  const detailItems = useMemo(() => buildRouteDayDetailItems({ operations, invoices, recurrenceOccurrences, filter }), [operations, invoices, recurrenceOccurrences, filter])
  const lastPage = Math.max(1, Math.ceil(detailItems.length / pageSize))
  const currentPage = Math.min(page, lastPage)
  const visibleItems = detailItems.slice((currentPage - 1) * pageSize, currentPage * pageSize)

  return <div className="route-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="route-day-modal" role="dialog" aria-modal="true" aria-labelledby="route-modal-title">
      <header className="route-modal-header"><div><span>Movimentos do dia</span><h2 id="route-modal-title">{formatDayModalTitle(date)}</h2></div><button type="button" className="route-modal-close" aria-label="Fechar detalhes" onClick={onClose}>×</button></header>
      <nav className="route-detail-filters" aria-label="Filtrar movimentos">
        {routeFilterOptions.map((option) => <button key={option.value} type="button" className={filter === option.value ? 'active' : ''} aria-pressed={filter === option.value} onClick={() => onFilterChange(option.value)}>{option.label}</button>)}
      </nav>
      {filter === 'FIXED' || filter === 'VARIABLE' ? <div className="route-detail-notice">A classificação entre gastos fixos e variáveis ainda não está disponível nos dados financeiros.</div> : detailItems.length ? <>
        <div className="route-detail-list">
          {visibleItems.map((item) => {
            if (item.type === 'operation') {
              const operation = item.operation
              return operation.operation_type === 'ACCOUNT_OPENING_BALANCE'
                ? <article className="route-detail-row route-detail-adjustment" key={'operation-' + operation.id}>
                    <div className="route-detail-icon adjustment" aria-hidden="true">↔</div>
                    <div className="route-detail-description"><strong>Saldo inicial</strong><span>{operation.account?.name ?? 'Conta'}</span></div>
                    <strong className="route-detail-adjustment-amount">{openingBalanceSign(operation)} {displayAmount(operation.amount, symbol)}</strong>
                  </article>
                : <MovementRow
                    key={'operation-' + operation.id}
                    operation={operation}
                    accounts={accounts}
                    onConfirm={onConfirmOperation}
                    onEditOperation={onEditOperation}
                    onViewDetails={onViewOperation}
                    statusLabel={overdueOperationIds.has(operation.id) ? 'Vencido' : undefined}
                    showDate={false}
                  />
            }
            if (item.type === 'occurrence') return <RecurrenceOccurrenceRow
              key={'occurrence-' + item.occurrence.id}
              occurrence={item.occurrence}
              isOverdue={overdueOccurrenceIds.has(item.occurrence.id)}
              onViewDetails={setSelectedOccurrence}
            />
            return <article className="route-detail-row" key={'invoice-' + item.invoice.id}>
              <div className="route-detail-icon expense" aria-hidden="true">↓</div>
              <div className="route-detail-description"><strong>{item.invoice.card?.name ?? 'Cartão'} · Fat {formatInvoicePeriod(item.invoice.period_end)}</strong></div>
              <strong className="route-detail-expense">− {displayAmount(item.invoice.summary.open_amount, symbol)}</strong>
            </article>
          })}
        </div>
        {lastPage > 1 ? <nav className="route-detail-pagination" aria-label="Paginação dos movimentos do dia">
          <span>{(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, detailItems.length)} de {detailItems.length}</span>
          <span>Página {currentPage}/{lastPage}</span>
          <button type="button" aria-label="Página anterior" disabled={currentPage <= 1} onClick={() => setPageState({ key: filtersKey, page: Math.max(1, currentPage - 1) })}>‹</button>
          <button type="button" aria-label="Página seguinte" disabled={currentPage >= lastPage} onClick={() => setPageState({ key: filtersKey, page: Math.min(lastPage, currentPage + 1) })}>›</button>
        </nav> : null}
      </> : <div className="route-detail-empty">Não existem movimentos para este filtro.</div>}
    </section>
    {selectedOccurrence ? <MovementDetailsModal
      operation={{
        id: selectedOccurrence.id,
        operation_type: selectedOccurrence.schedule?.nature ?? 'EXPENSE',
        state: selectedOccurrence.state,
        amount: selectedOccurrence.amount,
        description: selectedOccurrence.description ?? selectedOccurrence.category?.name ?? undefined,
        planned_at: selectedOccurrence.scheduled_at,
        category: selectedOccurrence.category,
        planned_account: selectedOccurrence.account ?? undefined,
        recurrence_occurrence: {
          id: selectedOccurrence.id,
          scheduled_at: selectedOccurrence.scheduled_at,
          schedule: selectedOccurrence.schedule ? { frequency: selectedOccurrence.schedule.frequency } : null,
        },
      }}
      recurrenceOccurrence={selectedOccurrence}
      accounts={accounts}
      categories={categories}
      onUpdateOccurrence={onUpdateOccurrence}
      onCancelOccurrence={onCancelOccurrence}
      onClose={() => setSelectedOccurrence(null)}
      onEditOperation={onEditOperation}
      onConfirmOperation={onConfirmOperation}
      onConfirmOccurrence={onConfirmOccurrence}
    /> : null}
  </div>
}