import { useCallback, useEffect, useState } from 'react'
import { ApiError } from './client'
import { fetchOperations } from './finance'
import type { AuthUser, Operation } from './types'

type OperationsState = {
  operations: Operation[]
  loading: boolean
  error: string | null
  userId: number | null
}

const emptyState: OperationsState = { operations: [], loading: false, error: null, userId: null }

function messageFor(error: unknown): string {
  if (error instanceof ApiError) return error.message
  return error instanceof Error ? error.message : 'Não foi possível carregar as operações.'
}

export function useOperationsData(user: AuthUser | null, enabled: boolean): OperationsState & { refresh: () => void } {
  const [state, setState] = useState<OperationsState>(emptyState)
  const [refreshVersion, setRefreshVersion] = useState(0)

  const refresh = useCallback(() => {
    if (!user || !enabled) return
    setState((current) => ({ ...current, loading: true, error: null, userId: user.id }))
    setRefreshVersion((version) => version + 1)
  }, [user, enabled])

  useEffect(() => {
    if (!user || !enabled) return
    const controller = new AbortController()
    setState((current) => ({
      operations: current.userId === user.id ? current.operations : [],
      loading: true,
      error: null,
      userId: user.id,
    }))

    void fetchOperations(controller.signal)
      .then((operations) => {
        if (!controller.signal.aborted) setState({ operations, loading: false, error: null, userId: user.id })
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setState((current) => ({
          operations: current.userId === user.id ? current.operations : [],
          loading: false,
          error: messageFor(error),
          userId: user.id,
        }))
      })

    return () => controller.abort()
  }, [user, enabled, refreshVersion])

  const currentUser = user !== null && state.userId === user.id
  return {
    operations: enabled && currentUser ? state.operations : [],
    loading: enabled && user !== null && (!currentUser || state.loading),
    error: enabled && currentUser ? state.error : null,
    userId: currentUser ? state.userId : null,
    refresh,
  }
}
