import { useState, type FormEvent } from 'react'
import type { Account, RecurrenceOccurrence } from '../../../api/types'
import { formatCurrency } from '../../currency/formatCurrency'
import { useCurrency } from '../../currency/useCurrency'

function todayValue() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export function RecurrenceOccurrenceRow({ occurrence, accounts, onConfirm, isOverdue = false }: {
  occurrence: RecurrenceOccurrence
  accounts: Account[]
  onConfirm: (occurrenceId: number, accountId: number, effectiveAt: string) => Promise<void>
  isOverdue?: boolean
}) {
  const { symbol } = useCurrency()
  const [open, setOpen] = useState(false)
  const [accountId, setAccountId] = useState('')
  const [effectiveAt, setEffectiveAt] = useState(todayValue)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isIncome = occurrence.schedule?.nature === 'INCOME'
  const activeAccounts = accounts.filter((account) => account.status === 'ACTIVE')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting || !accountId || !effectiveAt) return
    setSubmitting(true)
    setError(null)
    try {
      await onConfirm(occurrence.id, Number(accountId), effectiveAt)
      setOpen(false)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível confirmar esta ocorrência.')
    } finally {
      setSubmitting(false)
    }
  }

  return <article className="route-detail-row">
    <div className={`route-detail-icon ${isIncome ? 'income' : 'expense'}`} aria-hidden="true">{isIncome ? '↑' : '↓'}</div>
    <div className="route-detail-description">
      <strong>{occurrence.description || occurrence.category?.name || (isIncome ? 'Receita' : 'Despesa')}</strong>
      <span>{isOverdue ? 'Vencido' : 'Pendente'}</span>
      {open ? <form className="movement-confirm-panel" onSubmit={submit}>
        <label>Conta efetiva
          <select value={accountId} onChange={(event) => setAccountId(event.target.value)} required disabled={submitting}>
            <option value="">Selecionar conta</option>
            {activeAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
          </select>
        </label>
        <label>Data efetiva
          <input type="date" value={effectiveAt} max={todayValue()} onChange={(event) => setEffectiveAt(event.target.value)} required disabled={submitting} />
        </label>
        {error ? <p className="movement-confirm-error" role="alert">{error}</p> : null}
        <div className="movement-confirm-actions">
          <button type="button" className="movement-confirm-cancel" onClick={() => setOpen(false)} disabled={submitting}>Cancelar</button>
          <button type="submit" className="movement-confirm-submit" disabled={submitting || activeAccounts.length === 0 || !accountId || !effectiveAt}>
            {submitting ? 'A confirmar…' : isIncome ? 'Confirmar recebimento' : 'Confirmar pagamento'}
          </button>
        </div>
        {activeAccounts.length === 0 ? <p className="movement-confirm-error" role="status">Não existem contas ativas para confirmar esta ocorrência.</p> : null}
      </form> : null}
    </div>
    <div className="route-detail-occurrence-actions">
      <strong className={isIncome ? 'route-detail-income' : 'route-detail-expense'}>{isIncome ? '+' : '−'} {formatCurrency(occurrence.amount, symbol)}</strong>
      <button type="button" className="movement-confirm-submit" onClick={() => setOpen((value) => !value)} disabled={submitting}>
        {open ? 'Fechar' : isIncome ? 'Receber' : 'Pagar'}
      </button>
    </div>
  </article>
}
