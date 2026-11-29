import { useState, type FormEvent } from 'react'
import type { Account, Operation } from '../../../api/types'
import { formatCurrency } from '../../currency/formatCurrency'
import { useCurrency } from '../../currency/useCurrency'
import { movementAccount, movementName, stateLabel, typeLabel } from '../utils'

function todayValue() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

type MovementRowProps = {
  operation: Operation
  accounts?: Account[]
  onConfirm?: (operationId: number, accountId: number, effectiveAt: string) => Promise<void>
}

export function MovementRow({ operation, accounts = [], onConfirm }: MovementRowProps) {
  const { symbol } = useCurrency()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [accountId, setAccountId] = useState('')
  const [effectiveAt, setEffectiveAt] = useState(todayValue)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isExpense = operation.operation_type === 'EXPENSE'
  const isIncome = operation.operation_type === 'INCOME'
  const canConfirm = Boolean(onConfirm) && operation.state === 'PENDING' && (isExpense || isIncome)
  const activeAccounts = accounts.filter((account) => account.status === 'ACTIVE')
  const sign = isExpense ? '− ' : isIncome ? '+ ' : ''
  const tone = isExpense ? '#c2415d' : isIncome ? '#16805b' : '#175cd3'

  async function submitConfirmation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting || !accountId || !effectiveAt) return
    setSubmitting(true)
    setError(null)
    try {
      if (!onConfirm) return
      await onConfirm(operation.id, Number(accountId), effectiveAt)
      setConfirmOpen(false)
    } catch (confirmationError) {
      setError(confirmationError instanceof Error ? confirmationError.message : 'Não foi possível confirmar o movimento.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="movement-row-wrap">
      <div className="movement-row">
        <div className={`movement-icon ${isExpense ? 'expense' : isIncome ? 'income' : 'transfer'}`}>
          {isExpense ? '↓' : isIncome ? '↑' : '↔'}
        </div>
        <div className="movement-main">
          <strong>{movementName(operation)}</strong>
          <span>{operation.category?.name ?? typeLabel(operation.operation_type)} · {movementAccount(operation)}</span>
          <div className="movement-badges">
            {operation.state !== 'REALIZED' ? <em className={`state-badge ${operation.state.toLowerCase()}`}>{stateLabel(operation.state)}</em> : null}
            {operation.state === 'PARTIAL' ? <em className="state-badge partial">Parcial</em> : null}
          </div>
        </div>
        <strong className="movement-amount" style={{ color: tone }}>{sign}{formatCurrency(operation.amount, symbol)}</strong>
        {canConfirm ? <div className="movement-row-actions">
          <button className="movement-pay-trigger" type="button" onClick={() => { setConfirmOpen((open) => !open); setError(null); setMenuOpen(false) }} aria-expanded={confirmOpen} aria-label={`Pagar ${movementName(operation)}`} disabled={submitting}>
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>
            <span>Pagar</span>
          </button>
          <div className="movement-more-wrap">
            <button className="movement-more-trigger" type="button" onClick={() => setMenuOpen((open) => !open)} aria-expanded={menuOpen} aria-label={`Mais opções para ${movementName(operation)}`} disabled={submitting}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>
            </button>
            {menuOpen ? <div className="movement-more-menu" role="menu">
              <button type="button" role="menuitem" onClick={() => { setConfirmOpen(true); setMenuOpen(false); setError(null) }}>Confirmar pagamento</button>
            </div> : null}
          </div>
        </div> : null}
      </div>
      {confirmOpen && canConfirm ? <form className="movement-confirm-panel" onSubmit={submitConfirmation}>
        <label>Conta efetiva
          <select value={accountId} onChange={(event) => setAccountId(event.target.value)} required disabled={submitting}>
            <option value="">Selecionar conta</option>
            {activeAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
          </select>
        </label>
        <label>Data efetiva
          <input type="date" value={effectiveAt} onChange={(event) => setEffectiveAt(event.target.value)} required disabled={submitting} />
        </label>
        {error ? <p className="movement-confirm-error" role="alert">{error}</p> : null}
        <div className="movement-confirm-actions">
          <button type="button" className="movement-confirm-cancel" onClick={() => setConfirmOpen(false)} disabled={submitting}>Cancelar</button>
          <button type="submit" className="movement-confirm-submit" disabled={submitting || activeAccounts.length === 0 || !accountId || !effectiveAt}>{submitting ? 'A confirmar…' : 'Confirmar realizado'}</button>
        </div>
        {activeAccounts.length === 0 ? <p className="movement-confirm-error" role="status">Não existem contas ativas para confirmar este movimento.</p> : null}
      </form> : null}
    </div>
  )
}
