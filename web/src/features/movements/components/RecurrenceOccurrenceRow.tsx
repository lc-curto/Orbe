import { useState, type FormEvent, type ReactNode } from 'react'
import type { Account } from '../../../api/types'
import { formatCurrency } from '../../currency/formatCurrency'
import { useCurrency } from '../../currency/useCurrency'

type Props = {
  id: string | number
  scheduledAt: string
  amount: string | number
  state: string
  accounts: Account[]
  canConfirm?: boolean
  onConfirm?: (accountId: number, effectiveAt: string) => Promise<boolean | void>
  onCancel: () => void
  onEdit?: () => void
  onEditFollowing?: () => void
  onCancelOccurrence?: () => void
  error?: string | null
  children?: ReactNode
}

function today(): string {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function RecurrenceOccurrenceRow({ id, scheduledAt, amount, state, accounts, canConfirm = true, onConfirm, onCancel, onEdit, onEditFollowing, onCancelOccurrence, error, children }: Props) {
  const { symbol } = useCurrency()
  const [expanded, setExpanded] = useState(false)
  const [accountId, setAccountId] = useState('')
  const [effectiveAt, setEffectiveAt] = useState(today())
  const [submitting, setSubmitting] = useState(false)
  const pending = state === 'PENDING'
  const dateLabel = new Intl.DateTimeFormat('pt-PT', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(scheduledAt))
  const stateLabel = ({ PENDING: 'Pendente', REALIZED: 'Realizada', CANCELLED: 'Cancelada' } as Record<string, string>)[state] ?? state

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!onConfirm || !accountId || !effectiveAt || submitting) return
    setSubmitting(true)
    try {
      const saved = await onConfirm(Number(accountId), effectiveAt)
      if (saved !== false) setExpanded(false)
    } catch {
      // The caller owns the contextual error message.
    } finally { setSubmitting(false) }
  }

  return <article className="occurrence-item" key={id}>
    <div className="occurrence-line">
      <span>{dateLabel}</span>
      <strong>{formatCurrency(amount, symbol)}</strong>
      <em className={`state-badge ${state.toLowerCase()}`}>{stateLabel}</em>
    </div>
    {pending ? <div className="occurrence-actions">
      {onEdit ? <button type="button" className="secondary-button" onClick={onEdit}>Editar esta</button> : null}
      {onEditFollowing ? <button type="button" className="secondary-button" onClick={onEditFollowing}>Esta e seguintes</button> : null}
      {onCancelOccurrence ? <button type="button" className="secondary-button" onClick={onCancelOccurrence}>Cancelar ocorrência</button> : null}
      {canConfirm && onConfirm ? <button type="button" className="secondary-button" onClick={() => { setExpanded(true); setAccountId(''); setEffectiveAt(today()) }}>Confirmar como realizado</button> : null}
    </div> : null}
    {children}
    {expanded && onConfirm ? <form className="occurrence-action-form" onSubmit={(event) => void submit(event)}>
      <label>Conta onde foi pago/recebido<select className="orbe-input" required value={accountId} onChange={(event) => setAccountId(event.target.value)}><option value="">Selecionar conta</option>{accounts.filter((account) => account.status === 'ACTIVE').map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
      <label>Data efetiva<input className="orbe-input" type="date" required max={today()} value={effectiveAt} onChange={(event) => setEffectiveAt(event.target.value)} /></label>
      {error ? <span className="route-detail-error" role="alert">{error}</span> : null}
      <div className="occurrence-actions"><button type="submit" className="primary-button" disabled={submitting || !accounts.some((account) => account.status === 'ACTIVE')}>{submitting ? 'A confirmar…' : 'Confirmar realização'}</button><button type="button" className="secondary-button" disabled={submitting} onClick={() => { setExpanded(false); onCancel() }}>Fechar</button></div>
    </form> : null}
  </article>
}
