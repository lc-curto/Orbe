import { useState, type FormEvent } from 'react'
import type { Account, Operation, TransferLeg } from '../../../api/types'
import { formatCurrency } from '../../currency/formatCurrency'
import { useCurrency } from '../../currency/useCurrency'
import { movementName, typeLabel } from '../utils'

function todayValue() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function operationDate(operation: Operation) {
  return operation.transaction_at ?? operation.effective_at ?? operation.planned_at ?? null
}

function formatMovementDate(value: string | null) {
  if (!value) return 'Sem data'
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  if (!year || !month || !day) return 'Sem data'
  return new Intl.DateTimeFormat('pt-PT', { day: '2-digit', month: 'short', year: 'numeric' })
    .format(new Date(year, month - 1, day))
    .replace(/ de /g, ' ')
}

type MovementRowProps = {
  operation: Operation
  accounts?: Account[]
  onConfirm?: (operationId: number, accountId: number, effectiveAt: string) => Promise<void>
  /** Contextual label used by views such as the Financial Route (e.g. overdue). */
  statusLabel?: string
  onEditOperation?: (operation: Operation) => void
  /** Hide edit/options menu in compact dashboard previews. */
  showMoreActions?: boolean
  /** Hide the per-row date when the parent renders date groups. */
  showDate?: boolean
}

function transferAccountLabel(legs: TransferLeg[] | undefined) {
  const outgoing = legs?.find((leg) => leg.direction === 'OUT')
  const incoming = legs?.find((leg) => leg.direction === 'IN')
  if (outgoing?.account?.name && incoming?.account?.name) {
    return `${outgoing.account.name} → ${incoming.account.name}`
  }
  return 'Transferência entre contas'
}

export function MovementRow({ operation, accounts = [], onConfirm, statusLabel, onEditOperation, showMoreActions = true, showDate = true }: MovementRowProps) {
  const { symbol } = useCurrency()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [accountId, setAccountId] = useState('')
  const [effectiveAt, setEffectiveAt] = useState(todayValue)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isTransfer = operation.operation_type === 'TRANSFER'
  const isExpense = operation.operation_type === 'EXPENSE'
  const isPurchase = operation.operation_type === 'PURCHASE'
  const isIncome = operation.operation_type === 'INCOME'
  const isOutgoing = isExpense || isPurchase
  const canEdit = Boolean(onEditOperation) && (operation.operation_type === 'TRANSFER' ? ['PENDING', 'PARTIAL', 'REALIZED'].includes(operation.state) : ['EXPENSE', 'INCOME'].includes(operation.operation_type) && ['PENDING', 'REALIZED'].includes(operation.state))
  const canConfirm = Boolean(onConfirm) && operation.state === 'PENDING' && (isExpense || isIncome)
  const activeAccounts = accounts.filter((account) => account.status === 'ACTIVE')
  const date = operationDate(operation)
  const transferLabel = isTransfer ? transferAccountLabel(operation.transfer_legs) : null
  const accountLabel = operation.account?.name
    ?? operation.entries?.find((entry) => entry.account)?.account?.name
    ?? null
  const plannedAccountLabel = operation.planned_account?.name ?? null
  const defaultStateText = operation.state === 'REALIZED'
    ? isTransfer ? 'Realizada' : isPurchase ? 'Compra realizada' : 'Pago'
    : operation.state === 'PENDING'
      ? 'Pendente'
      : operation.state === 'PARTIAL'
        ? isTransfer || isPurchase ? 'Parcial' : isIncome ? 'Parcialmente recebido' : isOutgoing ? 'Parcialmente pago' : 'Parcial'
        : operation.state === 'CANCELLED'
          ? 'Cancelado'
          : operation.state
  const stateText = statusLabel ?? defaultStateText
  const stateClass = operation.state.toLowerCase()
  const amountClass = isOutgoing ? 'expense' : isIncome ? 'income' : 'transfer'

  async function submitConfirmation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting || !accountId || !effectiveAt || !onConfirm) return

    setSubmitting(true)
    setError(null)
    try {
      await onConfirm(operation.id, Number(accountId), effectiveAt)
      setConfirmOpen(false)
    } catch (confirmationError) {
      setError(confirmationError instanceof Error ? confirmationError.message : 'Não foi possível confirmar o movimento.')
    } finally {
      setSubmitting(false)
    }
  }

  function openConfirmation() {
    setConfirmOpen((open) => !open)
    setError(null)
    setMenuOpen(false)
  }

  const confirmationLabel = isIncome ? 'Registar recebimento' : 'Registar pagamento'
  const confirmationButtonLabel = isIncome ? 'Confirmar recebimento' : 'Confirmar pagamento'

  return (
    <article className="movement-row movement-row-wrap">
      {showDate ? <div className="movement-date-row">
        <time className="movement-date" dateTime={date ?? undefined}>{formatMovementDate(date)}</time>
        {showMoreActions ? <div className="movement-more-wrap">
          <button
            className="movement-more-trigger"
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            aria-label={`Mais opções para ${movementName(operation)}`}
            disabled={submitting}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
              <circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" />
            </svg>
          </button>
          {menuOpen ? <div className="movement-more-menu" role="menu">
            {canEdit ? <button type="button" role="menuitem" onClick={() => { onEditOperation?.(operation); setMenuOpen(false) }}>Editar movimento</button> : null}
            {canConfirm ? <button type="button" role="menuitem" onClick={openConfirmation}>{confirmationLabel}</button> : null}
            {!canEdit && !canConfirm ? <span className="movement-more-empty">Sem ações disponíveis</span> : null}
          </div> : null}
        </div> : null}
      </div> : null}

      <div className="movement-content">
        <div className={`movement-icon ${isTransfer ? 'transfer' : isIncome ? 'income' : 'expense'}`} aria-hidden="true">
          {isTransfer ? '↔' : isIncome ? '↙' : '↗'}
        </div>
        <div className="movement-content-main">
          <div className="movement-title-line">
            <strong className="movement-description">{movementName(operation) || typeLabel(operation.operation_type)}</strong>
            <div className="movement-amount-column">
              <strong className={`movement-amount ${amountClass}`}>
                {isOutgoing ? '− ' : isIncome ? '+ ' : ''}{formatCurrency(operation.amount, symbol)}
              </strong>
              {canConfirm ? <button
                className="movement-confirm-icon"
                type="button"
                onClick={openConfirmation}
                aria-label={confirmationLabel}
                title={confirmationLabel}
                aria-expanded={confirmOpen}
                disabled={submitting}
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m5 12 4 4L19 6" />
                </svg>
              </button> : null}
            </div>
          </div>
          <div className="movement-status-line">
            <em className={`state-badge ${stateClass}`}>{stateText}</em>
            {isTransfer
              ? <span className="movement-meta movement-transfer-meta">{transferLabel}</span>
              : isPurchase
                ? <span className="movement-meta">Cartão</span>
                : accountLabel
                  ? <span className="movement-meta">{accountLabel}</span>
                  : plannedAccountLabel
                    ? <span className="movement-meta">Prevista · {plannedAccountLabel}</span>
                    : null}
          </div>
        </div>
      </div>

      {confirmOpen && canConfirm ? <form className="movement-confirm-panel" onSubmit={submitConfirmation}>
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
          <button type="button" className="movement-confirm-cancel" onClick={() => setConfirmOpen(false)} disabled={submitting}>Cancelar</button>
          <button type="submit" className="movement-confirm-submit" disabled={submitting || activeAccounts.length === 0 || !accountId || !effectiveAt}>
            {submitting ? 'A confirmar…' : confirmationButtonLabel}
          </button>
        </div>
        {activeAccounts.length === 0 ? <p className="movement-confirm-error" role="status">Não existem contas ativas para confirmar este movimento.</p> : null}
      </form> : null}
    </article>
  )
}
