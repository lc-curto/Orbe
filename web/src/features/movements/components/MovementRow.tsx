import { useEffect, useRef, useState } from 'react'
import type { Account, Operation, TransferLeg } from '../../../api/types'
import { formatCurrency } from '../../currency/formatCurrency'
import { useCurrency } from '../../currency/useCurrency'
import { movementDate, movementName, typeLabel } from '../utils'
import { OperationConfirmationForm } from './OperationConfirmationForm'
import { PurchaseCancellationDialog } from './PurchaseCancellationDialog'
import { PurchaseRefundDialog } from './PurchaseRefundDialog'
import { PendingPurchaseRefundDialog } from './PendingPurchaseRefundDialog'
import type { PendingPurchaseRefundInput, PurchaseRefundConfirmationInput, PurchaseRefundInput } from '../../../api/finance'

 function formatMovementDate(value: string | null) {
  if (!value) return 'Sem data'
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  if (!year || !month || !day) return 'Sem data'
  return new Intl.DateTimeFormat('pt-PT', { day: '2-digit', month: 'long', year: 'numeric' })
    .format(new Date(year, month - 1, day))
    .replace(/ de /g, ' ')
}

type MovementRowProps = {
  operation: Operation
  accounts?: Account[]
  onConfirm?: (operationId: number, accountId: number, effectiveAt: string) => Promise<void>
  onCancelPurchase?: (purchaseId: number, idempotencyKey: string) => Promise<void>
  onRefundPurchase?: (purchaseId: number, input: PurchaseRefundInput) => Promise<void>
  onCreatePendingRefund?: (purchaseId: number, input: PendingPurchaseRefundInput) => Promise<void>
  onConfirmPendingRefund?: (refundId: number, input: PurchaseRefundConfirmationInput) => Promise<void>
  onCancelPendingRefund?: (refundId: number) => Promise<void>
  refundCardId?: number | null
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
}

function transferAccountLabel(legs: TransferLeg[] | undefined) {
  const outgoing = legs?.find((leg) => leg.direction === 'OUT')
  const incoming = legs?.find((leg) => leg.direction === 'IN')
  if (outgoing?.account?.name && incoming?.account?.name) {
    return `${outgoing.account.name} → ${incoming.account.name}`
  }
  return 'Transferência entre contas'
}

export function MovementRow({ operation, accounts = [], onConfirm, onCancelPurchase, onRefundPurchase, onCreatePendingRefund, onConfirmPendingRefund, onCancelPendingRefund, refundCardId, statusLabel, onEditOperation, onViewDetails, showMoreActions, showDate = true, amountOverride, installmentLabel, dateOverride }: MovementRowProps) {
  const { symbol } = useCurrency()
  const showRowActions = showMoreActions ?? !onViewDetails
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [cancelPurchaseOpen, setCancelPurchaseOpen] = useState(false)
  const [refundPurchaseOpen, setRefundPurchaseOpen] = useState(false)
  const [pendingRefundOpen, setPendingRefundOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!menuOpen) return
    function closeOnOutsidePointer(event: PointerEvent) {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) setMenuOpen(false)
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [menuOpen])

  const isTransfer = operation.operation_type === 'TRANSFER'
  const isExpense = operation.operation_type === 'EXPENSE'
  const isPurchase = operation.operation_type === 'PURCHASE'
  const isPurchaseRefund = operation.operation_type === 'PURCHASE_REFUND'
  const isPurchaseCredit = ['PURCHASE_REFUND', 'PURCHASE_REVERSAL'].includes(operation.operation_type)
  const isInvoicePayment = operation.operation_type === 'INVOICE_PAYMENT'
  const isInvoicePaymentReversal = operation.operation_type === 'PAYMENT_REVERSAL'
  const isIncome = operation.operation_type === 'INCOME'
  const isPendingPurchaseRefund = operation.operation_type === 'PURCHASE_REFUND' && operation.state === 'PENDING' && operation.source_operation_id !== null && operation.source_operation_id !== undefined
  const isAccountRefund = operation.operation_type === 'PURCHASE_REFUND' && operation.entries?.some((entry) => entry.account_id !== null && entry.account_id !== undefined) === true
  const isCashIncrease = isIncome || isInvoicePaymentReversal || isAccountRefund || (isPurchaseRefund && !isPendingPurchaseRefund && !isAccountRefund)
  const isOutgoing = isExpense || isPurchase || (isPurchaseCredit && !isAccountRefund && !isPendingPurchaseRefund && !isPurchaseRefund) || isInvoicePayment
  const canEdit = Boolean(onEditOperation) && (operation.operation_type === 'TRANSFER' ? ['PENDING', 'PARTIAL', 'REALIZED'].includes(operation.state) : ['EXPENSE', 'INCOME'].includes(operation.operation_type) && ['PENDING', 'REALIZED'].includes(operation.state))
  const canConfirm = Boolean(onConfirm) && operation.state === 'PENDING' && (isExpense || isIncome)
  const alreadyRefunded = Number(operation.refunded_amount ?? 0) > 0
  const pendingRefundAmount = Number(operation.pending_refund_amount ?? 0)
  const today = new Date()
  const localToday = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  const allocations = operation.purchase_allocations ?? []
  const purchaseCardName = allocations.find((allocation) => allocation.invoice?.card?.name)?.invoice?.card?.name ?? 'Cartão'
  const cancellationWindowOpen = allocations.length > 0 && allocations.every((allocation) => {
    const invoice = allocation.invoice
    return invoice !== null && invoice !== undefined
      && ['OPEN', 'PLANNED'].includes(invoice.cycle_state.toUpperCase())
      && invoice.period_end.slice(0, 10) >= localToday
  })
  const purchaseCanBeReversed = isPurchase && operation.state === 'REALIZED' && !operation.has_purchase_reversal
  // Cancellation and refund are distinct actions: keep both available while
  // the purchase is eligible. A confirmed or pending refund disables cancellation
  // and the remaining refundable amount prevents over-refunding.
  const canCancelPurchase = Boolean(onCancelPurchase) && purchaseCanBeReversed && !alreadyRefunded && pendingRefundAmount <= 0 && cancellationWindowOpen
  const canManagePendingRefund = isPendingPurchaseRefund && Boolean(onConfirmPendingRefund) && Boolean(onCancelPendingRefund)
  const refundableAmount = Number(operation.amount) - Number(operation.refunded_amount ?? 0) - pendingRefundAmount
  const canRefundPurchase = Boolean(onRefundPurchase) && Boolean(onCreatePendingRefund) && purchaseCanBeReversed
    && refundableAmount > 0
  const refundUnavailableReason = !purchaseCanBeReversed
    ? operation.has_purchase_reversal ? 'Compra já anulada' : operation.state !== 'REALIZED' ? 'Compra ainda não realizada' : 'Devolução indisponível'
    : refundableAmount <= 0
      ? pendingRefundAmount > 0 ? 'Já existe uma devolução pendente para o valor total' : 'Compra já devolvida integralmente'
      : !onRefundPurchase || !onCreatePendingRefund
        ? 'Ação indisponível nesta página'
        : ''
  const cancellationUnavailableReason = !purchaseCanBeReversed
    ? operation.has_purchase_reversal ? 'Compra já anulada' : operation.state !== 'REALIZED' ? 'Compra ainda não realizada' : 'Cancelamento indisponível'
    : alreadyRefunded
      ? 'Já foi registada uma devolução'
      : pendingRefundAmount > 0
        ? 'Existe uma devolução pendente'
        : !cancellationWindowOpen
          ? 'A fatura já fechou ou tem pagamento associado'
          : !onCancelPurchase
            ? 'Ação indisponível nesta página'
            : ''
  const refundListReason = canRefundPurchase
    ? 'disponível'
    : !purchaseCanBeReversed
      ? operation.has_purchase_reversal ? 'compra anulada' : 'compra não realizada'
      : refundableAmount <= 0
        ? alreadyRefunded ? 'já devolvida' : 'devolução pendente'
        : 'indisponível'
  const cancelListReason = canCancelPurchase
    ? 'disponível'
    : !purchaseCanBeReversed
      ? operation.has_purchase_reversal ? 'compra anulada' : 'compra não realizada'
      : alreadyRefunded
        ? 'devolução registada'
        : pendingRefundAmount > 0
          ? 'devolução pendente'
          : !cancellationWindowOpen
            ? 'fatura fechada ou paga'
            : 'indisponível'
  const showPurchaseActionHint = isPurchase && Boolean(onViewDetails)
    && (Boolean(onRefundPurchase && onCreatePendingRefund) || Boolean(onCancelPurchase))

  const date = dateOverride ?? movementDate(operation)
  const transferLabel = isTransfer ? transferAccountLabel(operation.transfer_legs) : null
  const accountLabel = operation.account?.name
    ?? operation.entries?.find((entry) => entry.account)?.account?.name
    ?? null
  const plannedAccountLabel = operation.planned_account?.name ?? null
  const defaultStateText = operation.state === 'REALIZED'
    ? isTransfer ? 'Realizada' : isPurchase ? 'Compra realizada' : isPendingPurchaseRefund ? 'Devolução pendente' : isAccountRefund ? 'Devolução recebida' : isPurchaseRefund ? 'Crédito na fatura' : isPurchaseCredit ? 'Crédito de cartão' : isInvoicePaymentReversal ? 'Revertido' : 'Pago'
     : operation.state === 'PENDING'
      ? isPendingPurchaseRefund ? 'Devolução pendente' : 'Pendente'
      : operation.state === 'PARTIAL'
        ? isTransfer || isPurchase ? 'Parcial' : isIncome ? 'Parcialmente recebido' : isOutgoing ? 'Parcialmente pago' : 'Parcial'
        : operation.state === 'CANCELLED'
          ? 'Cancelado'
          : operation.state
  const stateText = statusLabel ?? defaultStateText
  const stateClass = operation.state.toLowerCase()
  const amountClass = isOutgoing ? 'expense' : isCashIncrease ? 'income' : 'transfer'

  function openConfirmation() {
    setConfirmOpen((open) => !open)
    setMenuOpen(false)
  }

  const confirmationLabel = isIncome ? 'Registar recebimento' : 'Registar pagamento'

  return (
    <article className={`movement-row movement-row-wrap${onViewDetails ? ' movement-row-clickable' : ''}${!showDate ? ' movement-row-compact' : ''}${menuOpen ? ' movement-row-menu-open' : ''}`}>
      {onViewDetails && !confirmOpen ? <button
        className="movement-row-details-overlay"
        type="button"
        onClick={() => onViewDetails(operation)}
        aria-label={`Ver detalhes de ${movementName(operation) || typeLabel(operation.operation_type)}`}
      /> : null}
      {showDate ? <div className="movement-date-row movement-row-toolbar"><time className="movement-date" dateTime={date ?? undefined}>{formatMovementDate(date)}</time></div> : null}

      <div className="movement-content">
        <div className={`movement-icon ${isTransfer ? 'transfer' : isCashIncrease ? 'income' : 'expense'}`} aria-hidden="true">
          {isTransfer ? '↔' : isCashIncrease ? '↙' : '↗'}
        </div>
        <div className="movement-content-main">
          <div className="movement-title-line">
            <strong className="movement-description">{movementName(operation) || typeLabel(operation.operation_type)}</strong>
            {showRowActions ? <div className="movement-more-wrap" ref={menuRef}>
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
                {onViewDetails ? <button type="button" role="menuitem" onClick={() => { onViewDetails(operation); setMenuOpen(false) }}>Ver detalhes</button> : null}
                {canEdit ? <button type="button" role="menuitem" onClick={() => { onEditOperation?.(operation); setMenuOpen(false) }}>Editar movimento</button> : null}
                {canConfirm ? <button type="button" role="menuitem" onClick={openConfirmation}>{confirmationLabel}</button> : null}
                {isPurchase && (onCancelPurchase || onRefundPurchase || onCreatePendingRefund) ? <>
                  <div className="movement-more-action">
                    <button type="button" role="menuitem" disabled={!canRefundPurchase} onClick={() => { setRefundPurchaseOpen(true); setMenuOpen(false) }}>Devolver compra</button>
                    {!canRefundPurchase ? <small>{refundUnavailableReason}</small> : null}
                  </div>
                  <div className="movement-more-action">
                    <button type="button" role="menuitem" disabled={!canCancelPurchase} onClick={() => { setCancelPurchaseOpen(true); setMenuOpen(false) }}>Anular compra</button>
                    {!canCancelPurchase ? <small>{cancellationUnavailableReason}</small> : null}
                  </div>
                </> : null}
              </div> : null}
            </div> : null}
          </div>
          <div className="movement-status-line">
            <div className="movement-status-left">
              {!isPurchase ? <em className={`state-badge ${stateClass}`}>{stateText}</em> : null}
              {isTransfer
                ? <span className="movement-meta movement-transfer-meta">{transferLabel}</span>
                : isPurchase
                  ? <><span className="movement-meta movement-purchase-card">{purchaseCardName}</span>{dateOverride ? <span className="movement-meta movement-purchase-invoice">Fatura {new Intl.DateTimeFormat('pt-PT', { month: 'long', year: 'numeric' }).format(new Date(`${dateOverride.slice(0, 10)}T00:00:00`))}</span> : null}</>
                  : isPendingPurchaseRefund
                    ? <span className="movement-meta">A aguardar confirmação{operation.planned_at ? ` · previsto ${formatMovementDate(operation.planned_at)}` : ''}</span>
                    : isPurchaseRefund
                    ? <span className="movement-meta">{isAccountRefund ? 'Recebido na conta' : 'Crédito na fatura'}</span>
                    : isPurchaseCredit
                    ? <span className="movement-meta">Crédito cartão</span>
                    : accountLabel
                      ? <span className="movement-meta">{accountLabel}</span>
                      : plannedAccountLabel
                        ? <span className="movement-meta">Prevista · {plannedAccountLabel}</span>
                        : null}
            </div>
            <div className="movement-status-actions">
              {canConfirm && !onViewDetails ? <button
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
              <strong className={`movement-amount ${amountClass}`}>
                {isOutgoing ? '− ' : isCashIncrease ? '+ ' : ''}{formatCurrency(amountOverride ?? operation.amount, symbol)}
              </strong>
            </div>
          </div>
          {isPurchase ? <div className="movement-purchase-context" aria-label="Prestação e valor da compra"><span className="movement-purchase-context-item movement-installment">{installmentLabel ? `Prestação ${installmentLabel}` : 'Compra no cartão'}</span><span className="movement-purchase-context-item movement-purchase-total">Compra {formatCurrency(operation.amount, symbol)}</span></div> : null}
          {showPurchaseActionHint ? <div className="movement-purchase-action-hint" aria-label="Disponibilidade das ações da compra">
            {onRefundPurchase && onCreatePendingRefund ? <span className={canRefundPurchase ? 'available' : 'unavailable'}>Devolver: {refundListReason}</span> : null}
            {onCancelPurchase ? <span className={canCancelPurchase ? 'available' : 'unavailable'}>Anular: {cancelListReason}</span> : null}
          </div> : null}
        </div>
      </div>

      {canConfirm && onConfirm ? <OperationConfirmationForm open={confirmOpen} operation={operation} accounts={accounts} onConfirm={onConfirm} onCancel={() => setConfirmOpen(false)} onSuccess={() => setConfirmOpen(false)} onSubmittingChange={setSubmitting} /> : null}
      {canCancelPurchase && onCancelPurchase ? <PurchaseCancellationDialog open={cancelPurchaseOpen} purchaseId={operation.id} purchase={operation} onClose={() => setCancelPurchaseOpen(false)} onConfirm={onCancelPurchase} /> : null}
      {refundPurchaseOpen && canRefundPurchase && onRefundPurchase && onCreatePendingRefund ? <PurchaseRefundDialog open={true} purchase={operation} cardId={refundCardId ?? operation.purchase_allocations?.[0]?.invoice?.card_id ?? null} accounts={accounts} onClose={() => setRefundPurchaseOpen(false)} onConfirm={onRefundPurchase} /> : null}
      {pendingRefundOpen && canManagePendingRefund && onConfirmPendingRefund && onCancelPendingRefund ? <PendingPurchaseRefundDialog open={true} refund={operation} cardId={operation.source?.purchase_allocations?.[0]?.invoice?.card_id ?? null} accounts={accounts} onClose={() => setPendingRefundOpen(false)} onConfirm={onConfirmPendingRefund} onCancel={onCancelPendingRefund} /> : null}
    </article>
  )
}
