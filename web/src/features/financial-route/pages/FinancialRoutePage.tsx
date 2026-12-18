import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PageHeader } from '../../../shared/components/PageHeader'
import type { Account, Category, Operation } from '../../../api/types'
import { cancelRecurrenceOccurrence, materializeRecurrenceOccurrence, updateRecurrenceOccurrence } from '../../../api/finance'
import { MonthSelector } from '../../../shared/components/MonthSelector'
import { RouteDayModal } from '../components/RouteDayModal'
import { FinancialRouteHelpModal } from '../components/FinancialRouteHelpModal'
import { RouteMonthCard } from '../components/RouteMonthCard'
import { useFinancialRouteData } from '../hooks/useFinancialRouteData'
import type { RouteFilter, RouteFlowFilter } from '../types'
import { formatDay, formatMonth, formatMonthRange, shiftMonth } from '../utils'
import { formatMoneyUnits, isDisplayedNegative, localDateKey, parseMoneyUnits } from '../projection'
import { useCurrency } from '../../currency/useCurrency'
import { Box } from '@mui/material'
import { FinancialWorkspaceSwitcher } from '../../financial-workspace/components/FinancialWorkspaceSwitcher'

const DESKTOP_VISIBLE_MONTHS = 3
const DESKTOP_PREFETCH_MONTHS = 3
const MOBILE_VISIBLE_MONTHS = 1
const MOBILE_PREFETCH_MONTHS = 1

function formatAmount(value: string | null): string {
  const units = value === null ? null : parseMoneyUnits(value)
  return units === null ? 'Indisponível' : formatMoneyUnits(units)
}

function hasPositiveAmount(value: string): boolean {
  const units = parseMoneyUnits(value)
  return units !== null && units > 0n
}

export function FinancialRoutePage({ accounts, categories, onConfirmOperation, onEditOperation, onViewOperation, onNavigateToMovements, loading: financeLoading, error: financeError, month, onMonthChange, refreshKey }: {
  accounts: Account[]
  categories: Category[]
  onConfirmOperation: (operationId: number, accountId: number, effectiveAt: string) => Promise<void>
  onEditOperation: (operation: Operation) => void
  onViewOperation: (operation: Operation) => void
  onNavigateToMovements: () => void
  loading: boolean
  error: string | null
  month: string
  onMonthChange: (month: string) => void
  refreshKey: number
}) {
  const { symbol } = useCurrency()
  const [isHelpOpen, setIsHelpOpen] = useState(false)
  const closeHelp = useCallback(() => setIsHelpOpen(false), [])
  const [onlyMovementDays, setOnlyMovementDays] = useState(false)
  const [flowFilter, setFlowFilter] = useState<RouteFlowFilter>('ALL')
  const [selectedDay, setSelectedDay] = useState<{ date: string; periodMonth: string } | null>(null)
  const [detailFilter, setDetailFilter] = useState<RouteFilter>('ALL')
  const desktopMonthsRef = useRef<HTMLDivElement>(null)
  const mobileMonthRef = useRef<HTMLDivElement>(null)
  const initialTodayPositioned = useRef(false)
  const [isDesktopRoute, setIsDesktopRoute] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1025px)').matches)
  const visibleMonthCount = isDesktopRoute ? DESKTOP_VISIBLE_MONTHS : MOBILE_VISIBLE_MONTHS
  const prefetchMonthCount = isDesktopRoute ? DESKTOP_PREFETCH_MONTHS : MOBILE_PREFETCH_MONTHS
  const routeData = useFinancialRouteData(month, visibleMonthCount, prefetchMonthCount, refreshKey)
  const projection = routeData.projection

  async function confirmRecurrenceOccurrence(occurrenceId: number, accountId: number, effectiveAt: string) {
    await materializeRecurrenceOccurrence(occurrenceId, { account_id: accountId, effective_at: effectiveAt })
    routeData.refresh()
  }

  async function updateOccurrence(occurrenceId: number, input: { amount: string; category_id: number; description: string; scheduled_at?: string }, andFollowing: boolean) {
    await updateRecurrenceOccurrence(occurrenceId, input, andFollowing)
    routeData.refresh()
  }

  async function cancelOccurrence(occurrenceId: number, andFollowing: boolean) {
    await cancelRecurrenceOccurrence(occurrenceId, andFollowing)
    routeData.refresh()
  }
  const months = projection?.months

  useEffect(() => {
    const media = window.matchMedia('(min-width: 1025px)')
    const update = () => setIsDesktopRoute(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  const filteredMonths = useMemo(() => (months ?? []).slice(0, visibleMonthCount).map((item) => {
    let days = onlyMovementDays
      ? item.days.filter((day) => hasPositiveAmount(day.income) || hasPositiveAmount(day.expenses) || day.overdueItems.length > 0)
      : item.days
    if (flowFilter === 'INCOME') days = days.filter((day) => hasPositiveAmount(day.income) || day.overdueItems.some((item) => item.nature === 'INCOME'))
    if (flowFilter === 'EXPENSE') days = days.filter((day) => hasPositiveAmount(day.expenses) || day.overdueItems.some((item) => item.nature === 'EXPENSE'))
    return { month: item, days }
  }), [months, visibleMonthCount, onlyMovementDays, flowFilter])
  const mobileMonth = filteredMonths[0]?.month
  const todayMonth = localDateKey().slice(0, 7)
  const projectionHorizonEnd = shiftMonth(todayMonth, 23)
  const maxNavigableMonth = shiftMonth(todayMonth, 24 - visibleMonthCount)
  const desktopWindowEnd = shiftMonth(month, DESKTOP_VISIBLE_MONTHS - 1)
  const canNavigateForward = month < maxNavigableMonth
  const showReturnToToday = isDesktopRoute
    ? todayMonth < month || todayMonth > desktopWindowEnd
    : month !== todayMonth
  const mobileVisibleDays = filteredMonths[0]?.days ?? []
  const loading = financeLoading || routeData.loading
  const error = routeData.error ?? financeError

  useEffect(() => {
    if (!projection || initialTodayPositioned.current) return

    const today = localDateKey()
    const isMobile = window.matchMedia('(max-width: 1024px)').matches
    const container = isMobile ? mobileMonthRef.current : desktopMonthsRef.current
    const todayRow = container?.querySelector<HTMLTableRowElement>(`[data-route-date="${today}"]`)

    if (todayRow) {
      todayRow.scrollIntoView({ block: 'center', behavior: 'auto' })
      initialTodayPositioned.current = true
    }
  }, [projection])

  const activeDay = selectedDay?.periodMonth === month
    ? months?.flatMap((item) => item.days).find((day) => day.date === selectedDay.date)
    : undefined

  function selectDay(date: string) {
    setSelectedDay({ date, periodMonth: month })
    setDetailFilter('ALL')
  }

  function changePeriod(offset: number) {
    const nextMonth = shiftMonth(month, isDesktopRoute ? offset * DESKTOP_VISIBLE_MONTHS : offset)
    if (offset > 0 && nextMonth > maxNavigableMonth) return
    onMonthChange(nextMonth)
  }

  const filterOptions: Array<{ value: RouteFlowFilter; label: string }> = [
    { value: 'ALL', label: 'Todos' },
    { value: 'INCOME', label: 'Entradas' },
    { value: 'EXPENSE', label: 'Saídas' },
  ]
  const mobileEndingBalance = mobileMonth?.endingBalance ?? null
  const mobileEndingUnits = mobileEndingBalance === null ? null : parseMoneyUnits(mobileEndingBalance)
  const mobileEndingNegative = mobileEndingUnits !== null && isDisplayedNegative(mobileEndingUnits)

  return <section className="financial-route-page">
    <PageHeader title="Rota Financeira" className="financial-route-header" onHelpClick={() => setIsHelpOpen(true)} actions={<div className="route-period-selector route-desktop-period">
      <button type="button" aria-label="Período anterior" onClick={() => changePeriod(-1)}>‹</button>
      <span>{formatMonthRange(month, shiftMonth(month, DESKTOP_VISIBLE_MONTHS - 1))}</span>
      <button type="button" aria-label="Período seguinte" disabled={!canNavigateForward} onClick={() => changePeriod(1)}>›</button>
    </div>} mobilePeriod={<MonthSelector month={month} onMonthChange={onMonthChange} maxMonth={maxNavigableMonth} nextDisabledReason={`Limite de projeção: ${formatMonth(projectionHorizonEnd, true)}`} className="route-month-selector-mobile" />} />

    <Box sx={{ display: 'flex', justifyContent: { xs: 'flex-start', md: 'flex-end' }, px: { xs: 2, md: 3 }, mb: 1 }}>

      <FinancialWorkspaceSwitcher value="route" onNavigateToMovements={onNavigateToMovements} />

    </Box>

    {loading ? <div className="route-status" role="status">A carregar projeção financeira…</div> : null}
    {!loading && error ? <div className="route-status route-status-error" role="alert">Não foi possível carregar a projeção financeira. {error}</div> : null}
    {!loading && !error && !projection ? <div className="route-status" role="status">A projeção financeira está indisponível.</div> : null}

    {!loading && projection ? <>
      <div className="route-desktop-controls">
        <div className="route-flow-filters" aria-label="Filtrar meses por movimento">
          {filterOptions.map((option) => <button key={option.value} type="button" className={flowFilter === option.value ? 'active' : ''} aria-pressed={flowFilter === option.value} onClick={() => setFlowFilter(option.value)}>{option.label}</button>)}
        </div>
        <div className="route-desktop-control-actions">
          {showReturnToToday ? <button type="button" className="route-return-today" onClick={() => onMonthChange(todayMonth)}>Hoje</button> : null}
          <label className="route-switch"><input type="checkbox" checked={onlyMovementDays} onChange={(event) => setOnlyMovementDays(event.target.checked)} /><span className="route-switch-track" aria-hidden="true" /><span>Só dias com movimento</span></label>
        </div>
      </div>

      {!isDesktopRoute ? <>
      <div className="route-mobile-summary orbe-financial-highlight-card">
        <div className="route-mobile-ending"><span>Saldo final projetado · até {mobileMonth?.days[mobileMonth.days.length - 1]?.date ? formatDay(mobileMonth.days[mobileMonth.days.length - 1].date) + ' · ' + formatMonth(mobileMonth.days[mobileMonth.days.length - 1].date.slice(0, 7), true) : 'fim do mês selecionado'}</span><strong className={mobileEndingNegative ? 'route-balance-negative' : ''}>{formatAmount(mobileEndingBalance)} {mobileEndingBalance === null ? '' : symbol}</strong></div>
        <div className="route-mobile-totals">
          <span className="route-month-income">+ {formatAmount(mobileMonth?.totals.income ?? null)} {symbol} entradas</span>
          <span className="route-month-expenses">− {formatAmount(mobileMonth?.totals.expenses ?? null)} {symbol} saídas</span>
        </div>
      </div>
      </> : null}
      <div className="route-mobile-flow-filters" aria-label="Filtrar o mês por movimento">
        {filterOptions.map((option) => <button key={option.value} type="button" className={flowFilter === option.value ? 'active' : ''} aria-pressed={flowFilter === option.value} onClick={() => setFlowFilter(option.value)}>{option.label}</button>)}
      </div>

      {isDesktopRoute ? <div className="route-desktop-months" ref={desktopMonthsRef}>
        {filteredMonths.map((item) => <RouteMonthCard key={item.month.month} month={item.month} days={item.days} flowFilter={flowFilter} onSelectDay={selectDay} />)}
      </div> : null}

      <div className="route-mobile-month" ref={mobileMonthRef}>
        <div className="route-mobile-toolbar">
          {showReturnToToday ? <button type="button" className="route-return-today" onClick={() => onMonthChange(todayMonth)}>Hoje</button> : null}
          <label className="route-switch"><input type="checkbox" checked={onlyMovementDays} onChange={(event) => setOnlyMovementDays(event.target.checked)} /><span className="route-switch-track" aria-hidden="true" /><span>Só dias com movimento</span></label>
          <span className="route-days-count">{mobileVisibleDays.length} dias</span>
        </div>
        {mobileMonth ? <RouteMonthCard month={mobileMonth} days={mobileVisibleDays} flowFilter={flowFilter} onSelectDay={selectDay} mobile /> : null}
      </div>
    </> : null}

    {isHelpOpen ? <FinancialRouteHelpModal onClose={closeHelp} /> : null}

    {selectedDay && selectedDay.periodMonth === month && activeDay ? <RouteDayModal date={selectedDay.date} operations={activeDay.operations} accounts={accounts} categories={categories} onUpdateOccurrence={updateOccurrence} onCancelOccurrence={cancelOccurrence} onConfirmOperation={onConfirmOperation} onEditOperation={onEditOperation} onViewOperation={onViewOperation} onConfirmOccurrence={confirmRecurrenceOccurrence} invoices={activeDay.invoices} recurrenceOccurrences={activeDay.recurrenceOccurrences} overdueItems={activeDay.overdueItems} filter={detailFilter} onFilterChange={setDetailFilter} onClose={() => setSelectedDay(null)} /> : null}
  </section>
}
