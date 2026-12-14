import { useEffect, useMemo, useRef, useState } from 'react'
import { ApiError } from '../../../api/client'
import { fetchFinancialRouteReadModel, fetchRecurrences, generateRecurrenceSchedule } from '../../../api/finance'
import type { FinancialRouteMonthReadModel, FinancialRouteReadModel, Operation, RecurrenceOccurrence } from '../../../api/types'
import type { RouteDay, RouteMonth, RouteProjection } from '../types'
import { shiftMonth } from '../utils'
import { localDateKey } from '../projection'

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
  occurrences: RecurrenceOccurrence[]
  overdueItems: FinancialRouteReadModel['overdue_items']
  overdueTotal: string
  loadedAt: number
}

const MONTH_CACHE_TTL_MS = 60_000
const RECURRENCE_CACHE_TTL_MS = 30_000
const monthCache = new Map<string, CachedMonth>()
let cacheRefreshKey: number | null = null
let recurrenceSnapshot: string | null = null
let recurrenceSchedulesCache: { schedules: Awaited<ReturnType<typeof fetchRecurrences>>; loadedAt: number } | null = null
let recurrenceSchedulesRequest: Promise<Awaited<ReturnType<typeof fetchRecurrences>>> | null = null
let recurrenceCacheVersion = 0
const recurrenceGeneration = new Map<number, { until: string; request: Promise<unknown> | null }>()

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
  const occurrences = new Map<number, RecurrenceOccurrence>()
  cached.forEach((item) => {
    item.operations.forEach((operation) => operations.set(operation.id, operation))
    item.invoices.forEach((invoice) => invoices.set(invoice.id, invoice))
    item.occurrences.forEach((occurrence) => occurrences.set(occurrence.id, occurrence))
  })
  return {
    reference_date: first.referenceDate,
    reference_balance: first.referenceBalance,
    months: cached.map((item) => item.month),
    operations: [...operations.values()],
    invoices: [...invoices.values()],
    occurrences: [...occurrences.values()],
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
      occurrences: response.occurrences,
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

function monthWindowEnd(month: string, count: number): string {
  const [year, monthNumber] = month.split('-').map(Number)
  const lastDay = new Date(year, monthNumber - 1 + count, 0).getDate()
  const endMonth = new Date(year, monthNumber - 1 + count - 1, 1)
  return `${endMonth.getFullYear()}-${String(endMonth.getMonth() + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
}

async function getRecurrenceSchedules(): Promise<Awaited<ReturnType<typeof fetchRecurrences>>> {
  if (recurrenceSchedulesCache && Date.now() - recurrenceSchedulesCache.loadedAt < RECURRENCE_CACHE_TTL_MS) {
    return recurrenceSchedulesCache.schedules
  }
  if (!recurrenceSchedulesRequest) {
    const version = recurrenceCacheVersion
    const request = fetchRecurrences()
      .then((schedules) => {
        if (version === recurrenceCacheVersion) recurrenceSchedulesCache = { schedules, loadedAt: Date.now() }
        return schedules
      })
      .finally(() => {
        if (recurrenceSchedulesRequest === request) recurrenceSchedulesRequest = null
      })
    recurrenceSchedulesRequest = request
  }
  return recurrenceSchedulesRequest
}

function invalidateRecurrencePreparation(): void {
  recurrenceCacheVersion += 1
  recurrenceSchedulesCache = null
  recurrenceSchedulesRequest = null
  recurrenceGeneration.clear()
  recurrenceSnapshot = null
}

async function ensureRecurrenceGenerated(scheduleId: number, until: string): Promise<void> {
  const current = recurrenceGeneration.get(scheduleId)
  if (current?.request) {
    await current.request
    return ensureRecurrenceGenerated(scheduleId, until)
  }
  if (current && current.until >= until) return

  const request = generateRecurrenceSchedule(scheduleId, until)
  recurrenceGeneration.set(scheduleId, { until, request })
  try {
    await request
    recurrenceGeneration.set(scheduleId, { until, request: null })
  } catch (error) {
    if (recurrenceGeneration.get(scheduleId)?.request === request) recurrenceGeneration.delete(scheduleId)
    throw error
  }
}

async function prepareRecurrences(month: string, count: number, signal: AbortSignal): Promise<void> {
  const schedules = await getRecurrenceSchedules()
  if (signal.aborted) return
  const snapshot = JSON.stringify(schedules.map((schedule) => ({
    id: schedule.id,
    status: schedule.status,
    firstOccurrenceAt: schedule.first_occurrence_at,
    endAt: schedule.end_at,
    amount: schedule.amount,
    categoryId: schedule.category_id,
    description: schedule.description,
  })))
  if (recurrenceSnapshot !== snapshot) {
    monthCache.clear()
    recurrenceGeneration.clear()
    recurrenceSnapshot = snapshot
  }
  const until = monthWindowEnd(month, count)
  const eligible = schedules.filter((schedule) =>
    schedule.status === 'ACTIVE' && schedule.first_occurrence_at.slice(0, 10) <= until,
  )
  await Promise.all(eligible.map((schedule) => ensureRecurrenceGenerated(schedule.id, until)))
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
      invalidateRecurrencePreparation()
      cacheRefreshKey = refreshKey
    }
  }, [refreshKey])

  const lastRefreshAt = useRef(0)

  useEffect(() => {
    const refresh = () => {
      const now = Date.now()
      if (document.visibilityState !== 'visible' || now - lastRefreshAt.current < 1_000) return
      lastRefreshAt.current = now
      setRefreshTick((tick) => tick + 1)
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
        // Serve valid cached data immediately; recurrence preparation is only
        // needed when the requested window is not already available.
        let visibleResponse = cachedResponse(month, visibleCount)
        if (!visibleResponse) {
          await prepareRecurrences(month, visibleCount, controller.signal)
          if (controller.signal.aborted) return
          visibleResponse = cachedResponse(month, visibleCount)
        }
        if (!visibleResponse) {
          const response = await fetchFinancialRouteReadModel(month, controller.signal, visibleCount)
          if (controller.signal.aborted) return
          storeResponse(response)
          visibleResponse = cachedResponse(month, visibleCount) ?? response
        }
        if (!cancelled) setState({ month, visibleCount, refreshKey, response: visibleResponse, loading: false, error: null })

        const horizonEnd = shiftMonth(localDateKey().slice(0, 7), 23)
        const prefetchMonth = shiftMonth(month, visibleCount)
        let safePrefetchCount = 0
        while (safePrefetchCount < prefetchCount && shiftMonth(prefetchMonth, safePrefetchCount) <= horizonEnd) {
          safePrefetchCount += 1
        }
        if (safePrefetchCount > 0) {
          try {
            await prepareRecurrences(prefetchMonth, safePrefetchCount, controller.signal)
            if (controller.signal.aborted) return
            if (!cachedResponse(prefetchMonth, safePrefetchCount)) {
              const response = await fetchFinancialRouteReadModel(prefetchMonth, controller.signal, safePrefetchCount)
              if (!controller.signal.aborted) storeResponse(response)
            }
          } catch {
            // A falha no pré-carregamento não deve ocultar o mês visível já carregado.
          }
        }
      } catch (error) {
        if (!controller.signal.aborted && !cancelled) setState({ month, visibleCount, refreshKey, response: null, loading: false, error: messageFor(error) })
      }
    }
    // Debounce month changes so rapid navigation only loads the final selected window.
    const timeoutId = window.setTimeout(() => { void load() }, 180)
    return () => {
      cancelled = true
      window.clearTimeout(timeoutId)
      controller.abort()
    }
  }, [month, visibleCount, prefetchCount, refreshKey, refreshTick])

  const stateMatchesRequest = state.month === month && state.visibleCount === visibleCount && state.refreshKey === refreshKey
  const cachedVisibleResponse = cachedResponse(month, visibleCount)
  const response = stateMatchesRequest ? state.response : cachedVisibleResponse
  const projection = useMemo<RouteProjection | null>(() => {
    if (!response) return null
    const operationById = new Map(response.operations.map((operation) => [operation.id, operation]))
    const invoiceById = new Map(response.invoices.map((invoice) => [invoice.id, invoice]))
    const occurrenceById = new Map(response.occurrences.map((occurrence) => [occurrence.id, occurrence]))
    const months: RouteMonth[] = response.months.map((monthData) => {
      const days: RouteDay[] = monthData.days.map((day) => ({
        date: day.date,
        income: day.income,
        expenses: day.expenses,
        overdueItems: response.overdue_items.filter((item) => item.date === day.date),
        balance: day.balance,
        operations: day.operation_ids.map((id) => operationById.get(id)).filter((operation): operation is Operation => operation !== undefined),
        invoices: day.invoice_ids.map((id) => invoiceById.get(id)).filter((invoice) => invoice !== undefined),
        recurrenceOccurrences: day.occurrence_ids.map((id) => occurrenceById.get(id)).filter((occurrence) => occurrence !== undefined),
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
    loading: cachedVisibleResponse ? false : (!stateMatchesRequest || state.loading),
    error: stateMatchesRequest ? state.error : null,
    refresh: () => { monthCache.clear(); invalidateRecurrencePreparation(); setRefreshTick((tick) => tick + 1) },
  }
}
