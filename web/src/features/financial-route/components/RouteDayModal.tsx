import type { Account, CardInvoice, FinancialRouteOverdueItem, Operation } from '../../../api/types'
import { MovementRow } from '../../movements/components/MovementRow'
import type { Operation } from '../../../api/types'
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
  const overdueOperationIds = new Set(overdueItems.flatMap((item) => item.operation_id === null ? [] : [item.operation_id]))
  const detailOperations = operations.filter((operation) => {
    if (filter === 'INCOME') return operation.operation_type === 'INCOME'
    if (filter === 'FIXED' || filter === 'VARIABLE') return false
    return true
  })
  const detailInvoices = filter === 'INCOME' || filter === 'FIXED' || filter === 'VARIABLE' ? [] : invoices

  return <div className="route-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="route-day-modal" role="dialog" aria-modal="true" aria-labelledby="route-modal-title">
      <header className="route-modal-header"><div><span>Movimentos do dia</span><h2 id="route-modal-title">{formatFullDate(date)}</h2></div><button type="button" className="route-modal-close" aria-label="Fechar detalhes" onClick={onClose}>×</button></header>
      <nav className="route-detail-filters" aria-label="Filtrar movimentos">
        {routeFilterOptions.map((option) => <button key={option.value} type="button" className={filter === option.value ? 'active' : ''} aria-pressed={filter === option.value} onClick={() => onFilterChange(option.value)}>{option.label}</button>)}
      </nav>
      {filter === 'FIXED' || filter === 'VARIABLE' ? <div className="route-detail-notice">A classificação entre gastos fixos e variáveis ainda não está disponível nos dados financeiros.</div> : detailOperations.length || detailInvoices.length ? <div className="route-detail-list">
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
      </div> : <div className="route-detail-empty">Não existem movimentos para este filtro.</div>}
    </section>
  </div>
}