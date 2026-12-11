import { useEffect, useRef, useState } from 'react'
import type { Account, Operation, TransferLeg } from '../../../api/types'
import { formatCurrency } from '../../currency/formatCurrency'
import { useCurrency } from '../../currency/useCurrency'
import { movementDate, movementName, typeLabel } from '../utils'
import { OperationConfirmationForm } from './OperationConfirmationForm'
import { ConfirmDialog } from './MovementForm'
import { PurchaseCancellationDialog } from './PurchaseCancellationDialog'
import { PurchaseRefundDialog } from './PurchaseRefundDialog'
import type { PurchaseRefundInput } from '../../../api/finance'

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
  onCancelPending?: (operationId: number) => Promise<void>
  onCancelPurchase?: (purchaseId: number, idempotencyKey: string) => Promise<void>
  onRefundPurchase?: (purchaseId: number, input: PurchaseRefundInput) => Promise<void>
  onCancelRefund?: (refundId: number) => Promise<void>
  refundCardId?: number | null
  /** Contextual label used by views such as the Financial Route (e.g. overdue). */
  statusLabel?: string
  onEditOperation?: (operation: Operation) => void
  onViewDetails?: (operation: Operation) => void
  /** Enable purchase management actions only in the card invoice context. */
  allowPurchaseActions?: boolean
  /** Hide edit/options menu in compact dashboard previews. */
  showMoreActions?: boolean
  /** Hide the per-row date when the parent renders date groups. */
  showDate?: boolean
  amountOverride?: string | null
  installmentLabel?: string | null
  installmentAdjustment?: { originalAmount: string; discountAmount: string; action: 'REDUCED' | 'CANCELLED' } | null
  showInstallmentAdjustment?: boolean
  /** Hide the redundant card-type badge when the row is already inside a card invoice. */
  showPurchaseCardBadge?: boolean
  openingReconstruction?: boolean
  openingBalanceResidual?: boolean
  onIdentifyOpeningBalance?: () => void
  onCancelOpeningReconstruction?: () => Promise<void>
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

export function MovementRow({ operation, accounts = [], onConfirm, onCancelPending, onCancelPurchase, onRefundPurchase, onCancelRefund, refundCardId, statusLabel, onEditOperation, onViewDetails, allowPurchaseActions = false, showMoreActions, showDate = true, amountOverride, installmentLabel, installmentAdjustment, showInstallmentAdjustment = true, showPurchaseCardBadge = true, openingReconstruction = false, openingBalanceResidual = false, onIdentifyOpeningBalance, onCancelOpeningReconstruction, dateOverride }: MovementRowProps) {
  const { symbol } = useCurrency()
  const showRowActions = showMoreActions ?? !onViewDetails
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [cancelPendingOpen, setCancelPendingOpen] = useState(false)
  const [cancelPendingError, setCancelPendingError] = useState('')
  const [cancelPurchaseOpen, setCancelPurchaseOpen] = useState(false)
  const [cancelOpeningReconstructionOpen, setCancelOpeningReconstructionOpen] = useState(false)
  const [openingReconstructionActionError, setOpeningReconstructionActionError] = useState('')
  const [cancelRefundOpen, setCancelRefundOpen] = useState(false)
  const [refundPurchaseOpen, setRefundPurchaseOpen] = useState(false)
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
  const isOpeningReconstruction = operation.operation_type === 'OPENING_BALANCE_RECONSTRUCTION'
  const isPurchase = operation.operation_type === 'PURCHASE'
  const isAccountInstallment = Boolean(operation.installment)
  const isPurchaseRefund = operation.operation_type === 'PURCHASE_REFUND'
  const isPurchaseCredit = ['PURCHASE_REFUND', 'PURCHASE_REVERSAL'].includes(operation.operation_type)
  const isInvoicePayment = operation.operation_type === 'INVOICE_PAYMENT'
  const isInvoicePaymentReversal = operation.operation_type === 'PAYMENT_REVERSAL'
  const isIncome = operation.operation_type === 'INCOME'
  const isAccountRefund = operation.operation_type === 'PURCHASE_REFUND' && operation.entries?.some((entry) => entry.account_id !== null && entry.account_id !== undefined) === true
  const isCashIncrease = isIncome || isInvoicePaymentReversal || isAccountRefund || (isPurchaseRefund && !isAccountRefund)
  const isOutgoing = isExpense || isPurchase || isOpeningReconstruction || (isPurchaseCredit && !isAccountRefund && !isPurchaseRefund) || isInvoicePayment
  const canEdit = Boolean(onEditOperation) && ['EXPENSE', 'INCOME'].includes(operation.operation_type) && ['PENDING', 'REALIZED'].includes(operation.state) && !isAccountInstallment
  const canConfirm = Boolean(onConfirm) && operation.state === 'PENDING' && (isExpense || isIncome) && !isAccountInstallment
  const canCancelPending = Boolean(onCancelPending) && operation.state === 'PENDING' && (isExpense || isIncome) && !isAccountInstallment
  const alreadyRefunded = Number(operation.refunded_amount ?? 0) > 0
  const today = new Date()
  const localToday = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  const allocations = operation.purchase_allocations ?? []
  const cancellationWindowOpen = allocations.length > 0 && allocations.every((allocation) => {
    const invoice = allocation.invoice
    return invoice !== null && invoice !== undefined
      && ['OPEN', 'PLANNED'].includes(invoice.cycle_state.toUpperCase())
      && invoice.period_end.slice(0, 10) >= localToday
  })
  const purchaseCanBeReversed = isPurchase && operation.state === 'REALIZED' && !operation.has_purchase_reversal
  // Purchase management is enabled only inside the invoice context.
  const canCancelPurchase = allowPurchaseActions && Boolean(onCancelPurchase) && purchaseCanBeReversed && !alreadyRefunded && cancellationWindowOpen
  const refundableAmount = Number(operation.amount) - Number(operation.refunded_amount ?? 0)
  const canRefundPurchase = allowPurchaseActions && Boolean(onRefundPurchase) && purchaseCanBeReversed && refundableAmount > 0
  const canCancelRefund = isPurchaseRefund && operation.state === 'REALIZED' && Boolean(onCancelRefund)
  const date = dateOverride ?? movementDate(operation)
  const transferLabel = isTransfer ? transferAccountLabel(operation.transfer_legs) : null
  const accountLabel = operation.account?.name
    ?? operation.entries?.find((entry) => entry.account)?.account?.name
    ?? null
  const plannedAccountLabel = operation.planned_account?.name ?? null
  const defaultStateText = isOpeningReconstruction ? 'Saldo inicial reconstruído' : operation.state === 'REALIZED'
    ? isTransfer ? 'Realizada' : isPurchase ? 'Compra realizada' : isAccountRefund ? 'Devolução recebida' : isPurchaseRefund ? (operation.plan_adjustment?.action === 'REDUCED' || operation.plan_adjustment?.action === 'CANCELLED' ? 'Aplicada às prestações' : 'Crédito na fatura') : isPurchaseCredit ? 'Crédito de cartão' : isInvoicePaymentReversal ? 'Revertido' : 'Pago'
     : operation.state === 'PENDING'
      ? 'Pendente'
      : operation.state === 'PARTIAL'
        ? isTransfer || isPurchase ? 'Parcial' : isIncome ? 'Parcialmente recebido' : isOutgoing ? 'Parcialmente pago' : 'Parcial'
        : operation.state === 'CANCELLED'
          ? 'Cancelado'
          : operation.state
  const stateText = statusLabel ?? defaultStateText
  const stateClass = operation.state.toLowerCase()
  const amountClass = isOutgoing ? 'expense' : isCashIncrease ? 'income' : 'transfer'
  const cancelledInstallment = installmentAdjustment?.action === 'CANCELLED'
  const refundSource = isPurchaseRefund ? operation.source : null

  function openConfirmation() {
    setConfirmOpen((open) => !open)
    setMenuOpen(false)
  }

  const confirmationLabel = isIncome ? 'Registar recebimento' : 'Registar pagamento'

  return (
    <article className={`movement-row movement-row-wrap${onViewDetails ? ' movement-row-clickable' : ''}${!showDate ? ' movement-row-compact' : ''}${menuOpen ? ' movement-row-menu-open' : ''}`}>
      {onViewDetails && !isOpeningReconstruction && !confirmOpen ? <button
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
            {showRowActions && !isOpeningReconstruction ? <div className="movement-more-wrap" ref={menuRef}>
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
                {openingBalanceResidual && onIdentifyOpeningBalance ? <button type="button" role="menuitem" onClick={() => { onIdentifyOpeningBalance(); setMenuOpen(false) }}>Identificar valor</button> : null}
                {openingReconstruction && onCancelOpeningReconstruction ? <button type="button" role="menuitem" onClick={() => { setOpeningReconstructionActionError(''); setCancelOpeningReconstructionOpen(true); setMenuOpen(false) }}>Eliminar</button> : !openingReconstruction && canEdit ? <button type="button" role="menuitem" onClick={() => { onEditOperation?.(operation); setMenuOpen(false) }}>Editar movimento</button> : null}
                {canConfirm ? <button type="button" role="menuitem" onClick={openConfirmation}>{confirmationLabel}</button> : null}
                {canCancelPending ? <button type="button" role="menuitem" onClick={() => { setCancelPendingError(''); setCancelPendingOpen(true); setMenuOpen(false) }}>Cancelar previsão</button> : null}
                {canRefundPurchase ? <button type="button" role="menuitem" onClick={() => { setRefundPurchaseOpen(true); setMenuOpen(false) }}>Devolver compra</button> : null}
                {canCancelRefund ? <button type="button" role="menuitem" onClick={() => { setCancelRefundOpen(true); setMenuOpen(false) }}>Anular devolução</button> : null}
                {canCancelPurchase ? <button type="button" role="menuitem" onClick={() => { setCancelPurchaseOpen(true); setMenuOpen(false) }}>Anular compra</button> : null}
              </div> : null}
            </div> : null}
          </div>
          {<div className="movement-status-line">
            <div className="movement-status-left">
              {isOpeningReconstruction ? <em className="state-badge partial">Saldo inicial</em> : isPurchase ? (openingBalanceResidual ? <em className="state-badge partial">Saldo inicial</em> : showPurchaseCardBadge ? <em className="state-badge card-credit">Cartão de crédito</em> : null) : <em className={`state-badge ${stateClass}`}>{stateText}</em>}
              {isOpeningReconstruction
                ? <><span className="movement-meta">{operation.card_name} · Fatura {operation.invoice_period}</span><span className="movement-meta movement-installment">Prestação {operation.installment_number}/{operation.installments_count}</span></>
                : isPurchase
                ? openingBalanceResidual
                  ? null
                  : <>
                    <span className="movement-meta movement-purchase-total">Compra {formatCurrency(operation.amount, symbol)}</span>
                    {installmentLabel ? <span className="movement-meta movement-installment">Prestação {installmentLabel}</span> : null}
                  </>
                : isPurchaseRefund
                  ? refundSource ? <span className="movement-meta">Compra original {formatCurrency(refundSource.amount, symbol)}</span> : null
                  : isTransfer
                    ? <span className="movement-meta movement-transfer-meta">{transferLabel}</span>
                    : isAccountInstallment
                      ? <><span className="movement-meta movement-installment">Prestação {operation.installment!.sequence}{operation.installment!.plan?.installments_count ? '/' + operation.installment!.plan.installments_count : ''}</span>{accountLabel ? <span className="movement-meta">{accountLabel}</span> : null}</>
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
                {cancelledInstallment
                ? <span className="movement-installment-cancelled">Cancelada</span>
                : <>{isOutgoing ? '− ' : isCashIncrease ? '+ ' : ''}{formatCurrency(amountOverride ?? operation.amount, symbol)}</>}
              </strong>
            </div>
          </div>}
          {isPurchase && showInstallmentAdjustment && installmentAdjustment ? <div className="movement-purchase-context">
            <span className="movement-meta">{installmentAdjustment.action === 'CANCELLED'
              ? `Prestação original ${formatCurrency(installmentAdjustment.originalAmount, symbol)} · Cancelada`
              : `Prestação: ${formatCurrency(installmentAdjustment.originalAmount, symbol)} → ${formatCurrency(amountOverride ?? operation.amount, symbol)}`}</span>
          </div> : null}

        </div>
      </div>

      {canCancelPending && onCancelPending ? <ConfirmDialog
        open={cancelPendingOpen}
        title="Cancelar previsão"
        description={cancelPendingError || 'A previsão será marcada como cancelada e deixará de afetar a Rota Financeira. O registo e a data original serão preservados no histórico.'}
        confirmLabel={submitting ? 'A cancelar…' : 'Cancelar previsão'}
        danger
        onCancel={() => { if (!submitting) setCancelPendingOpen(false) }}
        onConfirm={() => {
          if (submitting) return
          setSubmitting(true)
          void onCancelPending(operation.id)
            .then(() => setCancelPendingOpen(false))
            .catch((error: unknown) => setCancelPendingError(error instanceof Error ? error.message : 'Não foi possível cancelar a previsão.'))
            .finally(() => setSubmitting(false))
        }}
      /> : null}
      {canConfirm && onConfirm ? <OperationConfirmationForm open={confirmOpen} operation={operation} accounts={accounts} onConfirm={onConfirm} onCancel={() => setConfirmOpen(false)} onSuccess={() => setConfirmOpen(false)} onSubmittingChange={setSubmitting} /> : null}
      {cancelOpeningReconstructionOpen && onCancelOpeningReconstruction ? <ConfirmDialog
        open
        title="Eliminar identificação"
        description={openingReconstructionActionError || 'A identificação será eliminada e os valores voltarão a ficar por identificar. A dívida total da fatura não será alterada.'}
        confirmLabel={submitting ? 'A eliminar…' : 'Eliminar'}
        danger
        onCancel={() => { if (!submitting) setCancelOpeningReconstructionOpen(false) }}
        onConfirm={() => {
          if (submitting) return
          setSubmitting(true)
          void onCancelOpeningReconstruction()
            .then(() => setCancelOpeningReconstructionOpen(false))
            .catch((cause) => setOpeningReconstructionActionError(cause instanceof Error ? cause.message : 'Não foi possível eliminar esta identificação.'))
            .finally(() => setSubmitting(false))
        }}
      /> : null}
      {canCancelRefund && onCancelRefund ? <ConfirmDialog open={cancelRefundOpen} title="Anular devolução" description="O crédito será desfeito e a compra original será mantida. A devolução deixará de aparecer nos movimentos." confirmLabel="Anular devolução" danger onCancel={() => setCancelRefundOpen(false)} onConfirm={() => { setSubmitting(true); void onCancelRefund(operation.id).then(() => setCancelRefundOpen(false)).catch(() => undefined).finally(() => setSubmitting(false)) }} /> : null}
      {canCancelPurchase && onCancelPurchase ? <PurchaseCancellationDialog open={cancelPurchaseOpen} purchaseId={operation.id} purchase={operation} onClose={() => setCancelPurchaseOpen(false)} onConfirm={onCancelPurchase} /> : null}
      {refundPurchaseOpen && canRefundPurchase && onRefundPurchase ? <PurchaseRefundDialog open={true} purchase={operation} cardId={refundCardId ?? operation.purchase_allocations?.[0]?.invoice?.card_id ?? null} accounts={accounts} onClose={() => setRefundPurchaseOpen(false)} onConfirm={onRefundPurchase} /> : null}
    </article>
  )
}
