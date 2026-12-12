import { PageHeader } from '../../../shared/components/PageHeader'
import { useEffect, useState } from 'react'
import { fetchOperationsPage, fetchOperationsSummary, type OperationsSummary } from '../../../api/finance'
import { MonthSelector } from '../../../shared/components/MonthSelector'
import type { Account, Category, Operation, OperationPage } from '../../../api/types'
import { formatCurrency } from '../../currency/formatCurrency'
import { useCurrency } from '../../currency/useCurrency'
import type { CurrencySymbol } from '../../currency/types'
import { MovementRow } from '../components/MovementRow'
import { groupOperationsByDate, purchaseAllocationForMonth, purchaseAllocationAdjustmentForMonth, purchaseInstallmentLabelForMonth, purchaseInstallmentDateForMonth, stateLabel, typeLabel } from '../utils'

type Props = {
  refreshVersion: number
  accounts: Account[]
  categories: Category[]
  month: string
  onMonthChange: (month: string) => void
  onConfirmOperation: (operationId: number, accountId: number, effectiveAt: string) => Promise<void>
  onEditOperation: (operation: Operation) => void
  onViewOperation: (operation: Operation) => void
  onHelpClick: () => void
}

const currentLocalMonth = () => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}` }

const money = (value: string | number, sign = '', symbol: CurrencySymbol = '€') => `${sign}${formatCurrency(value, symbol)}`

function MovementFinancialSummary({ income, expenses, symbol }: { income: number; expenses: number; symbol: CurrencySymbol }) {
  const result = income - expenses
  return <section className="orbe-financial-highlight-card movement-financial-summary" aria-label="Resumo financeiro dos movimentos">
    <div className="movement-financial-result">
      <span>Resultado</span>
      <strong>{money(Math.abs(result), result >= 0 ? '+ ' : '− ', symbol)}</strong>
    </div>
    <div className="movement-financial-breakdown">
      <div><span>Ganhos</span><strong>{money(income, '+ ', symbol)}</strong></div>
      <div><span>Gastos</span><strong>{money(expenses, '− ', symbol)}</strong></div>
    </div>
  </section>
}

export function MovementsPage({ refreshVersion, accounts, categories, month, onMonthChange, onConfirmOperation, onEditOperation, onViewOperation, onHelpClick }: Props) {
  const { symbol } = useCurrency()
  const [search, setSearch] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [typeFilter, setTypeFilter] = useState('ALL')
  const [accountFilter, setAccountFilter] = useState('ALL')
  const [categoryFilter, setCategoryFilter] = useState('ALL')
  const [pageState, setPageState] = useState({ key: '', page: 1 })
  const [pageResult, setPageResult] = useState<{ key: string; data?: OperationPage; error?: string }>({ key: '' })
  const [summaryState, setSummaryState] = useState<{ month: string; data?: OperationsSummary; error?: string }>({ month: '' })
  const [debouncedSearch, setDebouncedSearch] = useState(search)
  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedSearch(search), 300)
    return () => window.clearTimeout(timeout)
  }, [search])
  const filtersKey = JSON.stringify([month, typeFilter, accountFilter, categoryFilter, debouncedSearch])
  // Reset the page when the active month/filter key changes. This guarded render update
  // avoids an effect-driven extra render and never restores a stale page for old filters.
  if (pageState.key !== filtersKey) setPageState({ key: filtersKey, page: 1 })
  const page = pageState.key === filtersKey ? pageState.page : 1
  const queryKey = JSON.stringify([filtersKey, page])

  const operationsPage = pageResult.key === queryKey ? pageResult.data ?? null : null
  const pageError = pageResult.key === queryKey ? pageResult.error ?? null : null
  const pageLoading = pageResult.key !== queryKey
  useEffect(() => {
    const controller = new AbortController()
    void fetchOperationsSummary(month, controller.signal)
      .then((data) => setSummaryState({ month, data }))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setSummaryState({ month, error: error instanceof Error ? error.message : 'Não foi possível carregar o resumo.' })
      })
    return () => controller.abort()
  }, [month, refreshVersion])
  useEffect(() => {
    const controller = new AbortController()
    void fetchOperationsPage({
      month,
      page,
      perPage: 25,
      state: 'REALIZED',
      type: typeFilter === 'ALL' ? undefined : typeFilter,
      accountId: accountFilter === 'ALL' ? undefined : accountFilter,
      categoryId: categoryFilter === 'ALL' ? undefined : categoryFilter,
      search: debouncedSearch,
    }, controller.signal)
      .then((response) => setPageResult({ key: queryKey, data: response }))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setPageResult({ key: queryKey, error: error instanceof Error ? error.message : 'Não foi possível carregar os movimentos.' })
      })
    return () => controller.abort()
  }, [queryKey, month, page, typeFilter, accountFilter, categoryFilter, debouncedSearch, refreshVersion])
  const kpis = { income: Number(summaryState.month === month ? summaryState.data?.income ?? '0.0000' : '0.0000'), expenses: Number(summaryState.month === month ? summaryState.data?.expenses ?? '0.0000' : '0.0000') }
  const visibleOperations = [
    ...(operationsPage?.items ?? []),
    ...(operationsPage?.reconstructed_items ?? []).map((item) => ({
      id: item.id,
      operation_type: item.operation_type,
      state: item.state,
      amount: item.amount,
      description: item.description,
      transaction_at: item.transaction_at,
      effective_at: item.effective_at,
      is_opening_balance_reconstruction: true,
      installment_number: item.installment_number,
      installments_count: item.installments_count,
      purchase_amount: item.purchase_amount,
      card_name: item.card_name,
      invoice_id: item.invoice_id,
      invoice_period: item.invoice_period,
    } as Operation)),
  ]
  const movementGroups = groupOperationsByDate(visibleOperations, month)
  return <section className="movements-page">
    <PageHeader title="Movimentos" className="movements-header" onHelpClick={onHelpClick} helpLabel="Ajuda sobre Movimentos" period={<MonthSelector month={month} onMonthChange={onMonthChange} maxMonth={currentLocalMonth()} nextDisabledReason="Movimentos só estão disponíveis até ao mês atual." className="movement-month-selector" />} />
    
    <>
      {summaryState.month !== month ? <div className="empty-state" role="status">A carregar resumo financeiro…</div> : summaryState.error ? <div className="empty-state" role="alert">{summaryState.error}</div> : <MovementFinancialSummary income={kpis.income} expenses={kpis.expenses} symbol={symbol} />}
      <div className="movement-toolbar movement-search-form" role="search"><label className="search-control"><span>Pesquisar</span><input type="search" aria-label="Pesquisar movimentos" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Pesquisar movimentos por descrição ou conta…" /></label></div>
      <div className="movement-filter-row"><button className="secondary-button toolbar-filter filter-icon-button" type="button" aria-label="Abrir filtros de movimentos" title="Filtros" aria-expanded={showFilters} onClick={() => setShowFilters((value) => !value)}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 6h16M7 12h10m-7 6h4"/><circle cx="8" cy="6" r="1.5" fill="currentColor"/><circle cx="15" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="18" r="1.5" fill="currentColor"/></svg></button></div>
      {showFilters ? <div className="filter-panel"><label>Tipo<select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}><option value="ALL">Todos</option><option value="EXPENSE">Despesa</option><option value="INCOME">Receita</option><option value="CARD">Cartão de crédito</option><option value="TRANSFER">Transferência</option><option value="INSTALLMENT">Parcelamento</option></select></label><label>Conta<select value={accountFilter} onChange={(event) => setAccountFilter(event.target.value)}><option value="ALL">Todas</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label><label>Categoria<select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}><option value="ALL">Todas</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label></div> : null}
      <div className="movement-list movement-day-list">{pageLoading ? <div className="empty-state">A carregar movimentos…</div> : pageError ? <div className="empty-state" role="alert">{pageError}</div> : visibleOperations.length === 0 ? <div className="empty-state">Não existem movimentos para os critérios selecionados.</div> : movementGroups.map((group) => <section className="movement-day-group" key={group.key} aria-label={`Movimentos de ${group.label}`}>
        <header className="movement-day-heading">
          <time className="movement-day-title" dateTime={group.key === 'undated' ? undefined : group.key}>{group.label}</time>
          <span className="movement-day-count">{group.operations.length} {group.operations.length === 1 ? 'movimento' : 'movimentos'}</span>
        </header>
        <div className="movement-day-items">{group.operations.map((operation) => <MovementRow operation={operation} amountOverride={purchaseAllocationForMonth(operation, month)} installmentAdjustment={purchaseAllocationAdjustmentForMonth(operation, month)} showInstallmentAdjustment={false} installmentLabel={purchaseInstallmentLabelForMonth(operation, month)} dateOverride={purchaseInstallmentDateForMonth(operation, month)} accounts={accounts} onConfirm={onConfirmOperation} onEditOperation={onEditOperation} onViewDetails={onViewOperation} showDate={false} key={operation.id} />)}</div>
      </section>)}</div>
      {operationsPage && operationsPage.meta.total > 0 ? <nav className="movement-pagination" aria-label="Paginação de movimentos">
        <div className="movement-pagination-controls">
          <button type="button" className="secondary-button" disabled={pageLoading || page <= 1} onClick={() => setPageState({ key: filtersKey, page: Math.max(1, page - 1) })}>Anterior</button>
          <span>Página {operationsPage.meta.current_page} de {operationsPage.meta.last_page}</span>
          <button type="button" className="secondary-button" disabled={pageLoading || page >= operationsPage.meta.last_page} onClick={() => setPageState({ key: filtersKey, page: Math.min(operationsPage.meta.last_page, page + 1) })}>Seguinte</button>
        </div>
      </nav> : null}
    </>}
  </section>
}
