import { useEffect, useState } from 'react'
import { fetchOperationsPage } from '../../../api/finance'
import type { Account, CardInvoice, FinancialRouteOverdueItem, Operation, OperationPage } from '../../../api/types'
import { MovementRow } from '../../movements/components/MovementRow'
import { routeFilterOptions, type RouteFilter } from '../types'
import { formatFullDate } from '../utils'
import { formatMoneyUnits, parseMoneyUnits } from '../projection'
import { useCurrency } from '../../currency/useCurrency'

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

export function RouteDayModal({ date, accounts, onConfirmOperation, onEditOperation, onViewOperation, invoices = [], overdueItems = [], filter, onFilterChange, onClose }: {
  date: string
  accounts: Account[]
  onConfirmOperation: (operationId: number, accountId: number, effectiveAt: string) => Promise<void>
  onEditOperation: (operation: Operation) => void
  onViewOperation: (operation: Operation) => void
  invoices?: CardInvoice[]
  overdueItems?: FinancialRouteOverdueItem[]
  filter: RouteFilter
  onFilterChange: (filter: RouteFilter) => void
  onClose: () => void
}) {
  const { symbol } = useCurrency()
  const [pageState, setPageState] = useState({ key: '', page: 1 })
  const [pageResult, setPageResult] = useState<{ key: string; data?: OperationPage; error?: string }>({ key: '' })
  const filtersKey = JSON.stringify([date, filter])
  const page = pageState.key === filtersKey ? pageState.page : 1
  const queryKey = JSON.stringify([filtersKey, page])
  const emptyPage: OperationPage = { items: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0, from: null, to: null } }
  const pageData = pageResult.key === queryKey ? pageResult.data ?? emptyPage : emptyPage
  const detailError = pageResult.key === queryKey ? pageResult.error ?? null : null
  const detailLoading = filter !== 'FIXED' && filter !== 'VARIABLE' && pageResult.key !== queryKey
  useEffect(() => {
    if (filter === 'FIXED' || filter === 'VARIABLE') return
    const controller = new AbortController()
    void fetchOperationsPage({
      date,
      page,
      perPage: 20,
      type: filter === 'INCOME' ? 'INCOME' : undefined,
    }, controller.signal)
      .then((response) => setPageResult({ key: queryKey, data: response }))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setPageResult({ key: queryKey, error: error instanceof Error ? error.message : 'Não foi possível carregar os movimentos do dia.' })
      })
    return () => controller.abort()
  }, [date, page, filter, queryKey])
  const overdueOperationIds = new Set(overdueItems.flatMap((item) => item.operation_id === null ? [] : [item.operation_id]))
  const detailOperations = pageData.items.filter((operation) => !['PURCHASE', 'PURCHASE_REFUND', 'PURCHASE_REVERSAL'].includes(operation.operation_type) && (filter !== 'INCOME' || operation.operation_type === 'INCOME'))
  const detailInvoices = page === 1 && filter !== 'INCOME' && filter !== 'FIXED' && filter !== 'VARIABLE' ? invoices : []

  return <div className="route-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="route-day-modal" role="dialog" aria-modal="true" aria-labelledby="route-modal-title">
      <header className="route-modal-header"><div><span>Movimentos do dia</span><h2 id="route-modal-title">{formatDayModalTitle(date)}</h2></div><button type="button" className="route-modal-close" aria-label="Fechar detalhes" onClick={onClose}>×</button></header>
      <nav className="route-detail-filters" aria-label="Filtrar movimentos">
        {routeFilterOptions.map((option) => <button key={option.value} type="button" className={filter === option.value ? 'active' : ''} aria-pressed={filter === option.value} onClick={() => onFilterChange(option.value)}>{option.label}</button>)}
      </nav>
      {filter === 'FIXED' || filter === 'VARIABLE' ? <div className="route-detail-notice">A classificação entre gastos fixos e variáveis ainda não está disponível nos dados financeiros.</div> : detailLoading ? <div className="route-detail-empty">A carregar movimentos do dia…</div> : detailError ? <div className="route-detail-empty" role="alert">{detailError}</div> : detailOperations.length || detailInvoices.length ? <>
        <div className="route-detail-list">
          {detailOperations.map((operation) => <MovementRow
            key={'operation-' + operation.id}
            operation={operation}
            accounts={accounts}
            onConfirm={onConfirmOperation}
            onEditOperation={onEditOperation}
            onViewDetails={onViewOperation}
            statusLabel={overdueOperationIds.has(operation.id) ? 'Vencido' : undefined}
            showDate={false}
          />)}
          {detailInvoices.map((invoice) => <article className="route-detail-row" key={'invoice-' + invoice.id}>
            <div className="route-detail-icon expense" aria-hidden="true">↓</div>
            <div className="route-detail-description"><strong>{invoice.card?.name ?? 'Cartão'} · Fatura</strong><span>Vencimento {formatFullDate(invoice.due_date)} · Projeção consolidada</span></div>
            <strong className="route-detail-expense">− {displayAmount(invoice.summary.open_amount, symbol)}</strong>
          </article>)}
        </div>
        {pageData.meta.last_page > 1 ? <nav className="route-detail-pagination" aria-label="Paginação dos movimentos do dia">
          <span>{pageData.meta.from ?? 0}–{pageData.meta.to ?? 0} de {pageData.meta.total}</span>
          <span>Página {pageData.meta.current_page}/{pageData.meta.last_page}</span>
          <button type="button" aria-label="Página anterior" disabled={detailLoading || page <= 1} onClick={() => setPageState({ key: filtersKey, page: Math.max(1, page - 1) })}>‹</button>
          <button type="button" aria-label="Página seguinte" disabled={detailLoading || page >= pageData.meta.last_page} onClick={() => setPageState({ key: filtersKey, page: Math.min(pageData.meta.last_page, page + 1) })}>›</button>
        </nav> : null}
      </> : <div className="route-detail-empty">Não existem movimentos para este filtro.</div>}
    </section>
  </div>
}