import { useEffect, useState } from 'react'
import { fetchOperationsPage } from '../../../api/finance'
import type { Account, CardInvoice, FinancialRouteOverdueItem, Operation, OperationPage } from '../../../api/types'
import { MovementRow } from '../../movements/components/MovementRow'
import { routeFilterOptions, type RouteFilter } from '../types'
import { formatFullDate } from '../utils'
import { formatMoneyUnits, parseMoneyUnits } from '../projection'
import { useCurrency } from '../../currency/useCurrency'

async function fetchAllDayOperations(date: string, page: number, signal: AbortSignal): Promise<OperationPage> {
  const types = ['INCOME', 'EXPENSE', 'TRANSFER', 'ACCOUNT_OPENING_BALANCE', 'INVOICE_PAYMENT', 'PAYMENT_REVERSAL']
  const firstPages = await Promise.all(types.map((type) => fetchOperationsPage({ date, page: 1, perPage: 100, type }, signal)))
  const allPages = await Promise.all(firstPages.map(async (first, index) => {
    const items = [...first.items]
    for (let page = 2; page <= first.meta.last_page; page += 1) {
      const result = await fetchOperationsPage({ date, page, perPage: 100, type: types[index] }, signal)
      items.push(...result.items)
    }
    return items
  }))
  const unique = new Map<number, Operation>()
  allPages.flat().forEach((operation) => unique.set(operation.id, operation))
  const items = [...unique.values()].sort((left, right) => {
    const leftDate = left.transaction_at ?? left.effective_at ?? left.planned_at ?? ''
    const rightDate = right.transaction_at ?? right.effective_at ?? right.planned_at ?? ''
    return rightDate.localeCompare(leftDate) || right.id - left.id
  })
  const perPage = 20
  const offset = (page - 1) * perPage
  return {
    items: items.slice(offset, offset + perPage),
    meta: { current_page: page, last_page: Math.max(1, Math.ceil(items.length / perPage)), per_page: perPage, total: items.length, from: items.length ? offset + 1 : null, to: Math.min(offset + perPage, items.length) || null },
  }
}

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
      type: filter === 'INCOME' ? 'INCOME' : filter === 'ADJUSTMENTS' ? 'ACCOUNT_OPENING_BALANCE' : undefined,
    }, controller.signal)
      .then(async (response) => {
        const resolved = filter === 'ALL' && response.meta.total === 0
          ? await fetchAllDayOperations(date, page, controller.signal)
          : response
        if (!controller.signal.aborted) setPageResult({ key: queryKey, data: resolved })
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setPageResult({ key: queryKey, error: error instanceof Error ? error.message : 'Não foi possível carregar os movimentos do dia.' })
      })
    return () => controller.abort()
  }, [date, page, filter, queryKey])
  const overdueOperationIds = new Set(overdueItems.flatMap((item) => item.operation_id === null ? [] : [item.operation_id]))
  const detailOperations = pageData.items.filter((operation) => {
    if (['PURCHASE', 'PURCHASE_REFUND', 'PURCHASE_REVERSAL', 'CARD_OPENING_BALANCE'].includes(operation.operation_type)) return false
    if (filter === 'INCOME') return operation.operation_type === 'INCOME'
    if (filter === 'ADJUSTMENTS') return operation.operation_type === 'ACCOUNT_OPENING_BALANCE'
    return true
  })
  const detailInvoices = page === 1 && filter !== 'INCOME' && filter !== 'FIXED' && filter !== 'VARIABLE' && filter !== 'ADJUSTMENTS' ? invoices : []

  return <div className="route-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="route-day-modal" role="dialog" aria-modal="true" aria-labelledby="route-modal-title">
      <header className="route-modal-header"><div><span>Movimentos do dia</span><h2 id="route-modal-title">{formatDayModalTitle(date)}</h2></div><button type="button" className="route-modal-close" aria-label="Fechar detalhes" onClick={onClose}>×</button></header>
      <nav className="route-detail-filters" aria-label="Filtrar movimentos">
        {routeFilterOptions.map((option) => <button key={option.value} type="button" className={filter === option.value ? 'active' : ''} aria-pressed={filter === option.value} onClick={() => onFilterChange(option.value)}>{option.label}</button>)}
      </nav>
      {filter === 'FIXED' || filter === 'VARIABLE' ? <div className="route-detail-notice">A classificação entre gastos fixos e variáveis ainda não está disponível nos dados financeiros.</div> : detailLoading ? <div className="route-detail-empty">A carregar movimentos do dia…</div> : detailError ? <div className="route-detail-empty" role="alert">{detailError}</div> : detailOperations.length || detailInvoices.length ? <>
        <div className="route-detail-list">
          {detailOperations.map((operation) => operation.operation_type === 'ACCOUNT_OPENING_BALANCE'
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