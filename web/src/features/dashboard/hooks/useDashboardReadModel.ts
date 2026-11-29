import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../../../api/client'
import { fetchDashboardReadModel } from '../../../api/finance'
import type { AuthUser, DashboardReadModel } from '../../../api/types'

type DashboardState = {
  data: DashboardReadModel | null
  loading: boolean
  error: string | null
  userId: number | null
  month: string | null
}

function messageFor(error: unknown): string {
  if (error instanceof ApiError) return error.message
  return error instanceof Error ? error.message : 'Não foi possível carregar o Dashboard.'
}

export function useDashboardReadModel(user: AuthUser | null, month: string): DashboardState {
  const [state, setState] = useState<DashboardState>({ data: null, loading: false, error: null, userId: null, month: null })
  const [refreshVersion, setRefreshVersion] = useState(0)
  const refresh = useCallback(() => setRefreshVersion((version) => version + 1), [])

  useEffect(() => {
    if (!user) return
    const controller = new AbortController()
    setState((current) => ({
      data: current.userId === user.id && current.month === month ? current.data : null,
      loading: true,
      error: null,
      userId: user.id,
      month,
    }))

    void fetchDashboardReadModel(month, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ data, loading: false, error: null, userId: user.id, month })
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setState((current) => ({
          data: current.userId === user.id && current.month === month ? current.data : null,
          loading: false,
          error: messageFor(error),
          userId: user.id,
          month,
        }))
      })

    return () => controller.abort()
  }, [user, month, refreshVersion])

  const current = user !== null && state.userId === user.id && state.month === month
  return {
    data: current ? state.data : null,
    loading: user !== null && (!current || state.loading),
    error: current ? state.error : null,
    userId: current ? state.userId : null,
    month: current ? state.month : null,
    refresh,
  }
}
