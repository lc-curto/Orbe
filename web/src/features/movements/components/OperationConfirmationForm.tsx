import { useState, type FormEvent } from 'react'
import type { Account, Operation } from '../../../api/types'

function todayValue() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export function OperationConfirmationForm({ open = true, operation, occurrenceId, nature, accounts, onConfirm, onConfirmOccurrence, onCancel, onSuccess, onSubmittingChange, onDirtyChange }: {
  open?: boolean
  operation?: Operation
  occurrenceId?: number
  nature?: 'EXPENSE' | 'INCOME'
  accounts: Account[]
  onConfirm?: (operationId: number, accountId: number, effectiveAt: string) => Promise<void>
  onConfirmOccurrence?: (occurrenceId: number, accountId: number, effectiveAt: string) => Promise<void>
  onCancel: () => void
  onSuccess: () => void
  onSubmittingChange?: (submitting: boolean) => void
  onDirtyChange?: (dirty: boolean) => void
}) {
  const [accountId, setAccountId] = useState('')
  const [effectiveAt, setEffectiveAt] = useState(todayValue)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)

  function markDirty() {
    if (dirty) return
    setDirty(true)
    onDirtyChange?.(true)
  }
  const activeAccounts = accounts.filter((account) => account.status === 'ACTIVE')
  const isIncome = (operation?.operation_type === 'INCOME') || nature === 'INCOME'
  const label = isIncome ? 'recebimento' : 'pagamento'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting || !accountId || !effectiveAt) return
    setSubmitting(true)
    onSubmittingChange?.(true)
    setError(null)
    try {
      if (occurrenceId !== undefined && onConfirmOccurrence) {
        await onConfirmOccurrence(occurrenceId, Number(accountId), effectiveAt)
      } else if (operation && onConfirm) {
        await onConfirm(operation.id, Number(accountId), effectiveAt)
      } else {
        throw new Error('Não foi possível identificar o movimento a confirmar.')
      }
      onSuccess()
    } catch (confirmationError) {
      setError(confirmationError instanceof Error ? confirmationError.message : `Não foi possível confirmar o ${label}.`)
    } finally {
      setSubmitting(false)
      onSubmittingChange?.(false)
    }
  }

  if (!open) return null

  return <form className="movement-confirm-panel" onSubmit={submit}>
    <label>Conta efetiva
      <select value={accountId} onChange={(event) => { setAccountId(event.target.value); markDirty() }} required disabled={submitting}>
        <option value="">Selecionar conta</option>
        {activeAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
      </select>
    </label>
    <label>Data efetiva
      <input type="date" value={effectiveAt} max={todayValue()} onChange={(event) => { setEffectiveAt(event.target.value); markDirty() }} required disabled={submitting} />
    </label>
    {error ? <p className="movement-confirm-error" role="alert">{error}</p> : null}
    <div className="movement-confirm-actions">
      <button type="button" className="movement-confirm-cancel" onClick={() => { setDirty(false); onDirtyChange?.(false); onCancel() }} disabled={submitting}>Cancelar</button>
      <button type="submit" className="movement-confirm-submit" disabled={submitting || activeAccounts.length === 0 || !accountId || !effectiveAt}>
        {submitting ? 'A confirmar…' : isIncome ? 'Confirmar recebimento' : 'Confirmar pagamento'}
      </button>
    </div>
    {activeAccounts.length === 0 ? <p className="movement-confirm-error" role="status">Não existem contas ativas para confirmar este movimento.</p> : null}
  </form>
}
