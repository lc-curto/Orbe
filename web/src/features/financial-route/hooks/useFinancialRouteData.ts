import { useEffect, useMemo, useState } from 'react'
import { ApiError } from '../../../api/client'
import { fetchFinancialRouteReadModel } from '../../../api/finance'
import type { FinancialRouteMonthReadModel, FinancialRouteReadModel, Operation } from '../../../api/types'
import type { RouteDay, RouteMonth, RouteProjection } from '../types'
import { shiftMonth } from '../utils'

type RouteDataState = {
  month: string | null
  visibleCount: number | null
  refreshKey: number | null
  response: FinancialRouteReadModel | null
  loading: boolean
  error: string | null
}

type CachedMonth = {
  month: FinancialRouteMonthReadModel
  referenceDate: string
  referenceBalance: string | null
  operations: Operation[]
  invoices: FinancialRouteReadModel['invoices']
  recurrenceItems: FinancialRouteReadModel['recurrence_items']
  overdueItems: FinancialRouteReadModel['overdue_items']
  overdueTotal: string
  loadedAt: number
}

const MONTH_CACHE_TTL_MS = 60_000
const monthCache = new Map<string, CachedMonth>()
let cacheRefreshKey: number | null = null

function isCached(month: string): boolean {
  const cached = monthCache.get(month)
  if (!cached) return false
  if (Date.now() - cached.loadedAt > MONTH_CACHE_TTL_MS) {
    monthCache.delete(month)
    return false
  }
  return true
}

function cachedResponse(month: string, count: number): FinancialRouteReadModel | null {
  const keys = Array.from({ length: count }, (_, index) => shiftMonth(month, index))
  if (!keys.every(isCached)) return null
  const cached = keys.map((key) => monthCache.get(key)!)
  const first = monthCache.get(month)
  if (!first) return null
  const operations = new Map<number, Operation>()
  const invoices = new Map<number, FinancialRouteReadModel['invoices'][number]>()
  const recurrenceItems = new Map<string, FinancialRouteReadModel['recurrence_items'][number]>()
  cached.forEach((item) => {
    item.operations.forEach((operation) => operations.set(operation.id, operation))
    item.invoices.forEach((invoice) => invoices.set(invoice.id, invoice))
    item.recurrenceItems.forEach((recurrence) => recurrenceItems.set(recurrence.id, recurrence))
  })
  return {
    reference_date: first.referenceDate,
    reference_balance: first.referenceBalance,
    months: cached.map((item) => item.month),
    operations: [...operations.values()],
    invoices: [...invoices.values()],
    recurrence_items: [...recurrenceItems.values()],
    overdue_items: first.overdueItems,
    overdue_total: first.overdueTotal,
  }
}

function storeResponse(response: FinancialRouteReadModel) {
  const loadedAt = Date.now()
  response.months.forEach((month) => {
    monthCache.set(month.month, {
      month,
      referenceDate: response.reference_date,
      referenceBalance: response.reference_balance,
      operations: response.operations,
      invoices: response.invoices,
      recurrenceItems: response.recurrence_items,
      overdueItems: response.overdue_items,
      overdueTotal: response.overdue_total,
      loadedAt,
    })
  })
}

function messageFor(error: unknown): string {
  if (error instanceof ApiError) return error.message
  return error instanceof Error ? error.message : 'Não foi possível carregar a projeção financeira.'
}

export function useFinancialRouteData(month: string, visibleCount: number, prefetchCount: number, refreshKey = 0) {
  const [refreshTick, setRefreshTick] = useState(0)
  const [state, setState] = useState<RouteDataState>({
    month: null,
    visibleCount: null,
    refreshKey: null,
    response: null,
    loading: true,
    error: null,
  })

  useEffect(() => {
    if (cacheRefreshKey !== refreshKey) {
      monthCache.clear()
      cacheRefreshKey = refreshKey
    }
  }, [refreshKey])

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') setRefreshTick((tick) => tick + 1)
    }
    const intervalId = window.setInterval(refresh, MONTH_CACHE_TTL_MS)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(intervalId)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    let cancelled = false
    const load = async () => {
      try {
        let visibleResponse = cachedResponse(month, visibleCount)
        if (!visibleResponse) {
          const response = await fetchFinancialRouteReadModel(month, controller.signal, visibleCount)
          if (controller.signal.aborted) return
          storeResponse(response)
          visibleResponse = cachedResponse(month, visibleCount) ?? response
        }
        if (!cancelled) setState({ month, visibleCount, refreshKey, response: visibleResponse, loading: false, error: null })
        if (prefetchCount > 0) {
          const prefetchMonth = shiftMonth(month, visibleCount)
          if (!cachedResponse(prefetchMonth, prefetchCount)) {
            try {
              const response = await fetchFinancialRouteReadModel(prefetchMonth, controller.signal, prefetchCount)
              if (!controller.signal.aborted) storeResponse(response)
            } catch {
              // A falha no pré-carregamento não deve ocultar o mês visível já carregado.
            }
          }
        }
      } catch (error) {
        if (!controller.signal.aborted && !cancelled) setState({ month, visibleCount, refreshKey, response: null, loading: false, error: messageFor(error) })
      }
    }
    void load()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [month, visibleCount, prefetchCount, refreshKey, refreshTick])

  const stateMatchesRequest = state.month === month && state.visibleCount === visibleCount && state.refreshKey === refreshKey
  const response = stateMatchesRequest ? state.response : null
  const projection = useMemo<RouteProjection | null>(() => {
    if (!response) return null
    const operationById = new Map(response.operations.map((operation) => [operation.id, operation]))
    const invoiceById = new Map(response.invoices.map((invoice) => [invoice.id, invoice]))
    const recurrenceById = new Map(response.recurrence_items.map((recurrence) => [recurrence.id, recurrence]))
    const months: RouteMonth[] = response.months.map((monthData) => {
      const days: RouteDay[] = monthData.days.map((day) => ({
        date: day.date,
        income: day.income,
        expenses: day.expenses,
        overdueItems: response.overdue_items.filter((item) => item.date === day.date),
        balance: day.balance,
        operations: day.operation_ids.map((id) => operationById.get(id)).filter((operation): operation is Operation => operation !== undefined),
        invoices: day.invoice_ids.map((id) => invoiceById.get(id)).filter((invoice) => invoice !== undefined),
        // Associate recurrence items by their scheduled date. The date is the
        // source of truth for the day detail, including already-realized items.
        recurrences: response.recurrence_items.filter((item) => item.date === day.date),
      }))
      return {
        month: monthData.month,
        days,
        totals: monthData.totals,
        openingBalance: monthData.opening_balance,
        endingBalance: monthData.ending_balance,
      }
    })
    return {
      referenceDate: response.reference_date,
      referenceBalance: response.reference_balance,
      months,
      overdueItems: response.overdue_items,
      overdueTotal: response.overdue_total,
    }
  }, [response])

  return {
    projection,
    loading: !stateMatchesRequest || state.loading,
    error: stateMatchesRequest ? state.error : null,
  }
}
