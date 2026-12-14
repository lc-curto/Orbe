import { useMemo, useState } from 'react'
import type { Account, CardInvoice, FinancialRouteOverdueItem, Operation, RecurrenceOccurrence } from '../../../api/types'
import { MovementRow } from '../../movements/components/MovementRow'
import { routeFilterOptions, type RouteFilter } from '../types'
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

export function RouteDayModal({ date, operations, accounts, onConfirmOperation, onEditOperation, onViewOperation, invoices = [], recurrenceOccurrences = [], overdueItems = [], filter, onFilterChange, onClose }: {
  date: string
  operations: Operation[]
  accounts: Account[]
  onConfirmOperation: (operationId: number, accountId: number, effectiveAt: string) => Promise<void>
  onEditOperation: (operation: Operation) => void
  onViewOperation: (operation: Operation) => void
  invoices?: CardInvoice[]
  recurrenceOccurrences?: RecurrenceOccurrence[]
  overdueItems?: FinancialRouteOverdueItem[]
  filter: RouteFilter
  onFilterChange: (filter: RouteFilter) => void
  onClose: () => void
}) {
  const { symbol } = useCurrency()
  const [pageState, setPageState] = useState({ key: '', page: 1 })
  const filtersKey = JSON.stringify([date, filter])
  const page = pageState.key === filtersKey ? pageState.page : 1
  const pageSize = 20
  const overdueOperationIds = new Set(overdueItems.flatMap((item) => item.operation_id === null ? [] : [item.operation_id]))
  const overdueOccurrenceIds = new Set(overdueItems.flatMap((item) => item.occurrence_id == null ? [] : [item.occurrence_id]))
  const visibleOccurrences = recurrenceOccurrences.filter((occurrence) => filter !== 'ADJUSTMENTS' && filter !== 'FIXED' && filter !== 'VARIABLE' && (filter !== 'INCOME' || occurrence.schedule?.nature === 'INCOME'))
  const detailOperations = useMemo(() => [...operations]
    .sort((left, right) => {
      const leftDate = left.transaction_at ?? left.effective_at ?? left.planned_at ?? ''
      const rightDate = right.transaction_at ?? right.effective_at ?? right.planned_at ?? ''
      return rightDate.localeCompare(leftDate) || right.id - left.id
    })
    .filter((operation) => {
      if (['PURCHASE', 'PURCHASE_REFUND', 'PURCHASE_REVERSAL', 'CARD_OPENING_BALANCE'].includes(operation.operation_type)) return false
      if (filter === 'INCOME') return operation.operation_type === 'INCOME'
      if (filter === 'ADJUSTMENTS') return operation.operation_type === 'ACCOUNT_OPENING_BALANCE'
      return true
    }), [operations, filter])
  const lastPage = Math.max(1, Math.ceil(detailOperations.length / pageSize))
  const currentPage = Math.min(page, lastPage)
  const visibleOperations = detailOperations.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  const detailInvoices = currentPage === 1 && filter !== 'INCOME' && filter !== 'FIXED' && filter !== 'VARIABLE' && filter !== 'ADJUSTMENTS' ? invoices : []

  return <div className="route-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="route-day-modal" role="dialog" aria-modal="true" aria-labelledby="route-modal-title">
      <header className="route-modal-header"><div><span>Movimentos do dia</span><h2 id="route-modal-title">{formatDayModalTitle(date)}</h2></div><button type="button" className="route-modal-close" aria-label="Fechar detalhes" onClick={onClose}>×</button></header>
      <nav className="route-detail-filters" aria-label="Filtrar movimentos">
        {routeFilterOptions.map((option) => <button key={option.value} type="button" className={filter === option.value ? 'active' : ''} aria-pressed={filter === option.value} onClick={() => onFilterChange(option.value)}>{option.label}</button>)}
      </nav>
      {filter === 'FIXED' || filter === 'VARIABLE' ? <div className="route-detail-notice">A classificação entre gastos fixos e variáveis ainda não está disponível nos dados financeiros.</div> : detailOperations.length || detailInvoices.length || visibleOccurrences.length ? <>
        <div className="route-detail-list">
          {visibleOperations.map((operation) => operation.operation_type === 'ACCOUNT_OPENING_BALANCE'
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
              />)}
          {visibleOccurrences.map((occurrence) => <article className="route-detail-row" key={'occurrence-' + occurrence.id}>
            <div className={`route-detail-icon ${occurrence.schedule?.nature === 'INCOME' ? 'income' : 'expense'}`} aria-hidden="true">{occurrence.schedule?.nature === 'INCOME' ? '↑' : '↓'}</div>
            <div className="route-detail-description">
              <strong>{occurrence.description || occurrence.category?.name || (occurrence.schedule?.nature === 'INCOME' ? 'Receita' : 'Despesa')}</strong>
              <span>{overdueOccurrenceIds.has(occurrence.id) ? 'Vencido' : 'Pendente'}</span>
            </div>
            <strong className={occurrence.schedule?.nature === 'INCOME' ? 'route-detail-income' : 'route-detail-expense'}>{occurrence.schedule?.nature === 'INCOME' ? '+' : '−'} {displayAmount(occurrence.amount, symbol)}</strong>
          </article>)}
          {detailInvoices.map((invoice) => <article className="route-detail-row" key={'invoice-' + invoice.id}>
            <div className="route-detail-icon expense" aria-hidden="true">↓</div>
            <div className="route-detail-description"><strong>{invoice.card?.name ?? 'Cartão'} · Fat {formatInvoicePeriod(invoice.period_end)}</strong></div>
            <strong className="route-detail-expense">− {displayAmount(invoice.summary.open_amount, symbol)}</strong>
          </article>)}
        </div>
        {lastPage > 1 ? <nav className="route-detail-pagination" aria-label="Paginação dos movimentos do dia">
          <span>{(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, detailOperations.length)} de {detailOperations.length}</span>
          <span>Página {currentPage}/{lastPage}</span>
          <button type="button" aria-label="Página anterior" disabled={currentPage <= 1} onClick={() => setPageState({ key: filtersKey, page: Math.max(1, currentPage - 1) })}>‹</button>
          <button type="button" aria-label="Página seguinte" disabled={currentPage >= lastPage} onClick={() => setPageState({ key: filtersKey, page: Math.min(lastPage, currentPage + 1) })}>›</button>
        </nav> : null}
      </> : <div className="route-detail-empty">Não existem movimentos para este filtro.</div>}
    </section>
  </div>
}