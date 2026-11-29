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

export function RouteDayModal({ date, operations, accounts, onConfirmOperation, onEditOperation, invoices = [], overdueItems = [], filter, onFilterChange, onClose }: {
  date: string
  operations: Operation[]
  accounts: Account[]
  onConfirmOperation: (operationId: number, accountId: number, effectiveAt: string) => Promise<void>
  onEditOperation: (operation: Operation) => void
  invoices?: CardInvoice[]
  overdueItems?: FinancialRouteOverdueItem[]
  filter: RouteFilter
  onFilterChange: (filter: RouteFilter) => void
  onClose: () => void
}) {
  const { symbol } = useCurrency()
  const [page, setPage] = useState(1)
  const [pageData, setPageData] = useState<OperationPage>(() => ({
    items: operations,
    meta: { current_page: 1, last_page: 1, per_page: 20, total: operations.length, from: operations.length ? 1 : null, to: operations.length || null },
  }))
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState<string | null>(null)
  useEffect(() => setPage(1), [date, filter])
  useEffect(() => {
    if (filter === 'FIXED' || filter === 'VARIABLE') return
    const controller = new AbortController()
    setDetailLoading(true)
    setDetailError(null)
    void fetchOperationsPage({
      date,
      page,
      perPage: 20,
      type: filter === 'INCOME' ? 'INCOME' : undefined,
    }, controller.signal)
      .then(setPageData)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setDetailError(error instanceof Error ? error.message : 'Não foi possível carregar os movimentos do dia.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setDetailLoading(false)
      })
    return () => controller.abort()
  }, [date, page, filter, operations])
  const overdueOperationIds = new Set(overdueItems.flatMap((item) => item.operation_id === null ? [] : [item.operation_id]))
  const detailOperations = pageData.items.filter((operation) => filter !== 'INCOME' || operation.operation_type === 'INCOME')
  const detailInvoices = page === 1 && filter !== 'INCOME' && filter !== 'FIXED' && filter !== 'VARIABLE' ? invoices : []

  return <div className="route-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="route-day-modal" role="dialog" aria-modal="true" aria-labelledby="route-modal-title">
      <header className="route-modal-header"><div><span>Movimentos do dia</span><h2 id="route-modal-title">{formatFullDate(date)}</h2></div><button type="button" className="route-modal-close" aria-label="Fechar detalhes" onClick={onClose}>×</button></header>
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
            statusLabel={overdueOperationIds.has(operation.id) ? 'Vencido' : undefined}
          />)}
          {detailInvoices.map((invoice) => <article className="route-detail-row" key={'invoice-' + invoice.id}>
            <div className="route-detail-icon expense" aria-hidden="true">↓</div>
            <div className="route-detail-description"><strong>{invoice.card?.name ?? 'Cartão'} · Fatura</strong><span>Vencimento {formatFullDate(invoice.due_date)} · Projeção consolidada</span></div>
            <strong className="route-detail-expense">− {displayAmount(invoice.summary.open_amount, symbol)}</strong>
          </article>)}
        </div>
        {pageData.meta.total > 0 ? <nav className="route-detail-pagination" aria-label="Paginação dos movimentos do dia">
          <span>{pageData.meta.from ?? 0}–{pageData.meta.to ?? 0} de {pageData.meta.total}</span>
          <button type="button" disabled={detailLoading || page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Anterior</button>
          <span>Página {pageData.meta.current_page} de {pageData.meta.last_page}</span>
          <button type="button" disabled={detailLoading || page >= pageData.meta.last_page} onClick={() => setPage((current) => Math.min(pageData.meta.last_page, current + 1))}>Seguinte</button>
        </nav> : null}
      </> : <div className="route-detail-empty">Não existem movimentos para este filtro.</div>}
    </section>
  </div>
}