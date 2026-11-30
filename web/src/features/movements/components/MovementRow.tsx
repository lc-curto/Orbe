import { useState } from 'react'
import type { Account, Operation, TransferLeg } from '../../../api/types'
import { formatCurrency } from '../../currency/formatCurrency'
import { useCurrency } from '../../currency/useCurrency'
import { movementDate, movementName, typeLabel } from '../utils'
import { OperationConfirmationForm } from './OperationConfirmationForm'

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
  onViewDetails?: (operation: Operation) => void
  /** Hide edit/options menu in compact dashboard previews. */
  showMoreActions?: boolean
  /** Hide the per-row date when the parent renders date groups. */
  showDate?: boolean
  amountOverride?: string | null
  installmentLabel?: string | null
  /** Invoice-cycle date used for installment rows in invoice detail. */
  dateOverride?: string | null
  /** Original purchase date shown as secondary context for invoice installments. */
  purchaseOriginalDate?: string | null
}

function transferAccountLabel(legs: TransferLeg[] | undefined) {
  const outgoing = legs?.find((leg) => leg.direction === 'OUT')
  const incoming = legs?.find((leg) => leg.direction === 'IN')
  if (outgoing?.account?.name && incoming?.account?.name) {
    return `${outgoing.account.name} → ${incoming.account.name}`
  }
  return 'Transferência entre contas'
}

export function MovementRow({ operation, accounts = [], onConfirm, statusLabel, onEditOperation, onViewDetails, showMoreActions = true, showDate = true, amountOverride, installmentLabel, dateOverride, purchaseOriginalDate }: MovementRowProps) {
  const { symbol } = useCurrency()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const isTransfer = operation.operation_type === 'TRANSFER'
  const isExpense = operation.operation_type === 'EXPENSE'
  const isPurchase = operation.operation_type === 'PURCHASE'
  const isPurchaseCredit = ['PURCHASE_REFUND', 'PURCHASE_REVERSAL'].includes(operation.operation_type)
  const isIncome = operation.operation_type === 'INCOME'
  const isOutgoing = isExpense || isPurchase || isPurchaseCredit
  const canEdit = Boolean(onEditOperation) && (operation.operation_type === 'TRANSFER' ? ['PENDING', 'PARTIAL', 'REALIZED'].includes(operation.state) : ['EXPENSE', 'INCOME'].includes(operation.operation_type) && ['PENDING', 'REALIZED'].includes(operation.state))
  const canConfirm = Boolean(onConfirm) && operation.state === 'PENDING' && (isExpense || isIncome)
  const date = dateOverride ?? movementDate(operation)
  const transferLabel = isTransfer ? transferAccountLabel(operation.transfer_legs) : null
  const accountLabel = operation.account?.name
    ?? operation.entries?.find((entry) => entry.account)?.account?.name
    ?? null
  const plannedAccountLabel = operation.planned_account?.name ?? null
  const defaultStateText = operation.state === 'REALIZED'
    ? isTransfer ? 'Realizada' : isPurchase ? 'Compra realizada' : isPurchaseCredit ? 'Crédito de cartão' : 'Pago'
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

  function openConfirmation() {
    setConfirmOpen((open) => !open)
    setMenuOpen(false)
  }

  const confirmationLabel = isIncome ? 'Registar recebimento' : 'Registar pagamento'

  return (
    <article className={`movement-row movement-row-wrap${onViewDetails ? ' movement-row-clickable' : ''}${!showDate ? ' movement-row-compact' : ''}${showMoreActions && !showDate ? ' movement-row-has-actions' : ''}`}>
      {onViewDetails ? <button
        className="movement-row-details-overlay"
        type="button"
        onClick={() => onViewDetails(operation)}
        aria-label={`Ver detalhes de ${movementName(operation) || typeLabel(operation.operation_type)}`}
      /> : null}
      {showDate || showMoreActions ? <div className={`movement-date-row movement-row-toolbar${showDate ? '' : ' movement-row-toolbar-actions-only'}`}>
        {showDate ? <time className="movement-date" dateTime={date ?? undefined}>{formatMovementDate(date)}</time> : null}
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
                {isOutgoing ? '− ' : isIncome ? '+ ' : ''}{formatCurrency(amountOverride ?? operation.amount, symbol)}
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
                ? <span className="movement-meta">{installmentLabel ? `Prestação ${installmentLabel}` : `Cartão${operation.installments_count && operation.installments_count > 1 ? ` · ${operation.installments_count} prestações` : ''}`}</span>
                : isPurchaseCredit
                  ? <span className="movement-meta">Crédito cartão</span>
                  : accountLabel
                  ? <span className="movement-meta">{accountLabel}</span>
                  : plannedAccountLabel
                    ? <span className="movement-meta">Prevista · {plannedAccountLabel}</span>
                    : null}
          </div>
        </div>
        {isPurchase && purchaseOriginalDate ? <div className="movement-original-purchase-date"><span className="movement-meta">Compra original: {formatMovementDate(purchaseOriginalDate)}</span></div> : null}
      </div>

      {canConfirm && onConfirm ? <OperationConfirmationForm open={confirmOpen} operation={operation} accounts={accounts} onConfirm={onConfirm} onCancel={() => setConfirmOpen(false)} onSuccess={() => setConfirmOpen(false)} onSubmittingChange={setSubmitting} /> : null}
    </article>
  )
}
