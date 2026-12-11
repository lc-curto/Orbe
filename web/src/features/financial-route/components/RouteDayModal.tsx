import { useMemo, useState, type FormEvent } from 'react'
import { fetchRecurrenceOccurrences, generateRecurrence, materializeRecurrenceOccurrence } from '../../../api/finance'
import type { Account, CardInvoice, FinancialRouteOverdueItem, FinancialRouteRecurrenceItem, Operation } from '../../../api/types'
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

function localToday(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function formatDayModalTitle(value: string): string {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  if (!year || !month || !day) return value
  const title = new Intl.DateTimeFormat('pt-PT', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(year, month - 1, day))
  return title.charAt(0).toLocaleUpperCase('pt-PT') + title.slice(1)
}

export function RouteDayModal({ date, operations, accounts, onConfirmOperation, onCancelPendingOperation, onEditOperation, onViewOperation, invoices = [], recurrences = [], overdueItems = [], filter, onFilterChange, onClose, onRecurrencesChange }: {
  date: string
  operations: Operation[]
  accounts: Account[]
  onConfirmOperation: (operationId: number, accountId: number, effectiveAt: string) => Promise<void>
  onCancelPendingOperation?: (operationId: number) => Promise<void>
  onEditOperation: (operation: Operation) => void
  onViewOperation: (operation: Operation) => void
  invoices?: CardInvoice[]
  recurrences?: FinancialRouteRecurrenceItem[]
  overdueItems?: FinancialRouteOverdueItem[]
  filter: RouteFilter
  onFilterChange: (filter: RouteFilter) => void
  onClose: () => void
  onRecurrencesChange: () => void
}) {
  const { symbol } = useCurrency()
  const [pageState, setPageState] = useState({ key: '', page: 1 })
  const [materializingRecurrenceId, setMaterializingRecurrenceId] = useState<string | null>(null)
  const [materializeAccount, setMaterializeAccount] = useState('')
  const [effectiveAt, setEffectiveAt] = useState(() => localToday())
  const [materializeError, setMaterializeError] = useState<string | null>(null)
  const [materializing, setMaterializing] = useState(false)
  const filtersKey = JSON.stringify([date, filter])
  const page = pageState.key === filtersKey ? pageState.page : 1
  const pageSize = 20
  const overdueOperationIds = new Set(overdueItems.flatMap((item) => item.operation_id === null ? [] : [item.operation_id]))
  const overdueRecurrenceIds = new Set(overdueItems.filter((item) => item.type === 'recurrence').map((item) => item.id))
  const overdueInvoiceIds = new Set(overdueItems.flatMap((item) => item.type === 'invoice' && item.invoice_id !== null ? [item.invoice_id] : []))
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
  const detailRecurrences = currentPage === 1
    ? recurrences.filter((item) => filter === 'ALL' || (filter === 'INCOME' && item.nature === 'INCOME'))
    : []

  async function submitRecurrenceMaterialization(event: FormEvent<HTMLFormElement>, item: FinancialRouteRecurrenceItem) {
    event.preventDefault()
    if (!materializeAccount || !effectiveAt || materializing) return
    setMaterializing(true)
    setMaterializeError(null)
    try {
      let occurrenceId = item.recurrence_occurrence_id
      if (occurrenceId === null) {
        await generateRecurrence(item.recurrence_schedule_id, item.date)
        const occurrences = await fetchRecurrenceOccurrences(item.recurrence_schedule_id)
        const occurrence = occurrences.find((candidate) =>
          candidate.scheduled_at.slice(0, 10) === item.date && candidate.state === 'PENDING',
        )
        if (!occurrence) throw new Error('Não foi possível preparar esta ocorrência. Atualize a Rota Financeira e tente novamente.')
        occurrenceId = occurrence.id
      }
      await materializeRecurrenceOccurrence(occurrenceId, {
        account_id: Number(materializeAccount),
        effective_at: effectiveAt,
      })
      setMaterializingRecurrenceId(null)
      setMaterializeAccount('')
      onRecurrencesChange()
    } catch (error) {
      setMaterializeError(error instanceof Error ? error.message : 'Não foi possível confirmar a ocorrência.')
    } finally {
      setMaterializing(false)
    }
  }

  return <div className="route-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="route-day-modal" role="dialog" aria-modal="true" aria-labelledby="route-modal-title">
      <header className="route-modal-header"><div><span>Movimentos do dia</span><h2 id="route-modal-title">{formatDayModalTitle(date)}</h2></div><button type="button" className="route-modal-close" aria-label="Fechar detalhes" onClick={onClose}>×</button></header>
      <nav className="route-detail-filters" aria-label="Filtrar movimentos">
        {routeFilterOptions.map((option) => <button key={option.value} type="button" className={filter === option.value ? 'active' : ''} aria-pressed={filter === option.value} onClick={() => onFilterChange(option.value)}>{option.label}</button>)}
      </nav>
      {filter === 'FIXED' || filter === 'VARIABLE' ? <div className="route-detail-notice">A classificação entre gastos fixos e variáveis ainda não está disponível nos dados financeiros.</div> : detailOperations.length || detailInvoices.length || detailRecurrences.length ? <>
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
                onCancelPending={onCancelPendingOperation}
                onEditOperation={onEditOperation}
                onViewDetails={onViewOperation}
                statusLabel={overdueOperationIds.has(operation.id) ? 'Vencido' : undefined}
                showDate={false}
              />)}
          {detailRecurrences.map((item) => <article className={`route-detail-row route-detail-recurrence ${overdueRecurrenceIds.has(item.id) ? 'route-detail-row-overdue' : ''}`} key={item.id}>
            <div className={`route-detail-icon ${item.nature === 'INCOME' ? 'income' : 'expense'}`} aria-hidden="true">{item.nature === 'INCOME' ? '↑' : '↓'}</div>
            <div className="route-detail-description"><strong>{item.label}</strong><span>{overdueRecurrenceIds.has(item.id) ? 'Previsão recorrente · Vencida' : 'Previsão recorrente · Por confirmar'}</span></div>
            <strong className={item.nature === 'INCOME' ? 'route-detail-income' : 'route-detail-expense'}>{item.nature === 'INCOME' ? '+ ' : '− '}{displayAmount(item.amount, symbol)}</strong>
            <button type="button" className="secondary-button" onClick={() => { setMaterializingRecurrenceId(item.id); setMaterializeAccount(''); setEffectiveAt(localToday()); setMaterializeError(null) }}>Confirmar realização</button>
            {materializingRecurrenceId === item.id ? <form className="occurrence-action-form route-recurrence-confirm-form" onSubmit={(event) => void submitRecurrenceMaterialization(event, item)}>
              <label>Conta onde foi pago/recebido<select className="orbe-input" required value={materializeAccount} onChange={(event) => setMaterializeAccount(event.target.value)}><option value="">Selecionar conta</option>{accounts.filter((account) => account.status === 'ACTIVE').map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
              <label>Data efetiva<input className="orbe-input" type="date" required max={localToday()} value={effectiveAt} onChange={(event) => setEffectiveAt(event.target.value)} /></label>
              {materializeError ? <span className="route-detail-error" role="alert">{materializeError}</span> : null}
              <div className="occurrence-actions"><button type="submit" className="primary-button" disabled={materializing || !accounts.some((account) => account.status === 'ACTIVE')}>{materializing ? 'A confirmar…' : 'Confirmar'}</button><button type="button" className="secondary-button" disabled={materializing} onClick={() => setMaterializingRecurrenceId(null)}>Cancelar</button></div>
            </form> : null}
          </article>)}
          {detailInvoices.map((invoice) => <article className={`route-detail-row ${overdueInvoiceIds.has(invoice.id) ? 'route-detail-row-overdue' : ''}`} key={'invoice-' + invoice.id}>
            <div className="route-detail-icon expense" aria-hidden="true">↓</div>
            <div className="route-detail-description"><strong>{invoice.card?.name ?? 'Cartão'} · Fat {formatInvoicePeriod(invoice.period_end)}</strong>{overdueInvoiceIds.has(invoice.id) ? <span>Fatura vencida · Por pagar</span> : null}</div>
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