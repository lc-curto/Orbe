import { useState } from 'react'
import type { Account, CardInvoice, Operation } from '../../../api/types'
import { formatCurrency } from '../../currency/formatCurrency'
import { useCurrency } from '../../currency/useCurrency'
import { movementName, stateLabel, typeLabel } from '../utils'
import { OperationConfirmationForm } from './OperationConfirmationForm'
import { ConfirmDialog, ResponsiveFormContainer } from './MovementForm'
import { PurchaseRefundDialog } from './PurchaseRefundDialog'
import { PurchaseCancellationDialog } from './PurchaseCancellationDialog'
import { cancelTransfer, type PurchaseRefundInput } from '../../../api/finance'
import '../styles/movement-details.css'

function operationTypeName(operation: Operation) {
  if (operation.operation_type === 'PURCHASE') return 'Compra no cartão'
  if (operation.operation_type === 'PURCHASE_REFUND') return 'Devolução de compra'
  if (operation.operation_type === 'PURCHASE_REVERSAL') return 'Compra anulada'
  if (operation.operation_type === 'CARD_OPENING_BALANCE') return 'Saldo inicial do cartão'
  if (operation.operation_type === 'ACCOUNT_OPENING_BALANCE') return 'Saldo inicial da conta'
  return typeLabel(operation.operation_type)
}

function operationStateName(operation: Operation) {
  if (operation.state === 'PARTIAL') return 'Parcial'
  return stateLabel(operation.state)
}

function operationDate(operation: Operation) {
  return operation.state === 'REALIZED'
    ? operation.effective_at ?? operation.transaction_at ?? operation.planned_at ?? null
    : operation.planned_at ?? operation.transaction_at ?? operation.effective_at ?? null
}

function formatDate(value: string | null | undefined) {
  if (!value) return 'Sem data'
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  if (!year || !month || !day) return 'Sem data'
  return new Intl.DateTimeFormat('pt-PT', { day: '2-digit', month: 'short', year: 'numeric' })
    .format(new Date(year, month - 1, day))
    .replace(/ de /g, ' ')
}

function accountName(operation: Operation) {
  return operation.account?.name
    ?? operation.entries?.find((entry) => entry.account)?.account?.name
    ?? null
}

export function MovementDetailsModal({ operation, selectedInvoiceId, accounts, invoices = [], onClose, onEditOperation, onConfirmOperation, onCancelPurchase, onRefundPurchase, onCancelTransfer, onViewPurchase }: {
  operation: Operation
  selectedInvoiceId?: number | null
  accounts: Account[]
  invoices?: CardInvoice[]
  onClose: () => void
  onEditOperation: (operation: Operation) => void
  onConfirmOperation: (operationId: number, accountId: number, effectiveAt: string) => Promise<void>
  onCancelPurchase?: (purchaseId: number, idempotencyKey: string) => Promise<void>
  onRefundPurchase?: (purchaseId: number, input: PurchaseRefundInput) => Promise<void>
  onCancelTransfer?: (transferId: number) => Promise<void>
  onViewPurchase?: (cardId: number, invoiceId: number, purchaseId: number) => void
}) {
  const { symbol } = useCurrency()
  const [confirmationOpen, setConfirmationOpen] = useState(false)
  const [confirmationDirty, setConfirmationDirty] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [refundOpen, setRefundOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [transferCancelling, setTransferCancelling] = useState(false)
  const [transferCancelConfirmOpen, setTransferCancelConfirmOpen] = useState(false)
  const [transferError, setTransferError] = useState('')
  const isTransfer = operation.operation_type === 'TRANSFER'
  const isPurchase = operation.operation_type === 'PURCHASE'
  const isPurchaseRefund = operation.operation_type === 'PURCHASE_REFUND'
  const isPurchaseCredit = ['PURCHASE_REFUND', 'PURCHASE_REVERSAL'].includes(operation.operation_type)
  const isExpense = operation.operation_type === 'EXPENSE'
  const isIncome = operation.operation_type === 'INCOME'
  const canEdit = (isExpense || isIncome) && ['PENDING', 'REALIZED'].includes(operation.state)
  const canConfirm = (isExpense || isIncome) && operation.state === 'PENDING'
  const allocations = operation.purchase_allocations ?? []
  const today = new Date()
  const localToday = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  const canRefund = isPurchase && operation.state === 'REALIZED' && !operation.has_purchase_reversal && Number(operation.amount) - Number(operation.refunded_amount ?? 0) - Number(operation.pending_refund_amount ?? 0) > 0 && Boolean(onRefundPurchase)
  const canCancel = isPurchase && operation.state === 'REALIZED' && !operation.has_purchase_reversal && Number(operation.refunded_amount ?? 0) === 0 && Number(operation.pending_refund_amount ?? 0) === 0 && allocations.length > 0 && allocations.every((allocation) => allocation.invoice && ['OPEN', 'PLANNED'].includes(allocation.invoice.cycle_state.toUpperCase()) && allocation.invoice.period_end.slice(0, 10) >= localToday) && Boolean(onCancelPurchase)
  const typeName = operationTypeName(operation)
  const dateLabel = operation.state === 'REALIZED' ? 'Data efetiva' : 'Data prevista'
  const transferLegs = operation.transfer_legs ?? []
  const outgoing = transferLegs.find((leg) => leg.direction === 'OUT')
  const incoming = transferLegs.find((leg) => leg.direction === 'IN')
  const creditEntries = (operation.entries ?? [])
    .filter((entry) => entry.invoice_id && entry.invoice)
    .sort((left, right) => (left.invoice?.due_date ?? '').localeCompare(right.invoice?.due_date ?? ''))
  const primaryActionLabel = isIncome ? 'Confirmar recebimento' : 'Confirmar pagamento'
  const selectedAllocation = allocations.find((allocation) => allocation.invoice_id === selectedInvoiceId) ?? allocations[0]
  const transferCanCancel = isTransfer && operation.state === 'REALIZED' && Boolean(onCancelTransfer)
  async function handleCancelTransfer() {
    if (!onCancelTransfer || transferCancelling) return
    setTransferCancelling(true)
    setTransferError('')
    try {
      await onCancelTransfer(operation.id)
      onClose()
    } catch (error) {
      setTransferError(error instanceof Error ? error.message : 'Não foi possível cancelar a transferência.')
    } finally {
      setTransferCancelling(false)
    }
  }

  function editOperation() {
    onClose()
    onEditOperation(operation)
  }

  return <ResponsiveFormContainer
    open
    title={movementName(operation) || typeName}
    description={typeName}
    headerActions={<div className="movement-details-toolbar-actions">
      {canEdit ? <button type="button" className="movement-details-icon-action" onClick={editOperation} aria-label="Editar movimento" title="Editar movimento" disabled={submitting}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5 4 4M4 20l4-.8L19 8a2.1 2.1 0 0 0-3-3L5 16l-1 4Z" /></svg>
      </button> : null}
      {(canRefund || canCancel) && !isPurchase ? <details className="movement-details-more">
        <summary aria-label="Mais ações" title="Mais ações">⋯</summary>
        <div className="movement-details-more-menu" role="group" aria-label="Mais ações do movimento">
          {canRefund ? <button type="button" onClick={() => setRefundOpen(true)}>Devolver compra</button> : null}
          {canCancel ? <button type="button" onClick={() => setCancelOpen(true)}>Anular compra</button> : null}
        </div>
      </details> : null}
    </div>}
    onClose={onClose}
    dirty={confirmationDirty}
    submitting={submitting}
  >
    <div className="movement-details-content">
      <section className="movement-details-panel">
        <div className="movement-details-overview">
          <div className="movement-details-amount">
            <span>{isPurchaseRefund ? 'Valor devolvido' : isPurchaseCredit ? 'Valor do crédito' : isPurchase ? 'Valor da prestação' : isTransfer ? 'Valor transferido' : isIncome ? 'Valor recebido' : 'Valor da despesa'}</span>
            <strong>{formatCurrency(isPurchase ? (selectedAllocation?.amount ?? operation.amount) : operation.amount, symbol)}</strong>
          </div>
          <div className="movement-details-overview-meta">
            {!isTransfer ? <span className={`movement-details-state movement-details-state-${operation.state.toLowerCase()}`}>{operationStateName(operation)}</span> : null}
            <span className="movement-details-type">{typeName}</span>
            <span className="movement-details-date">{formatDate(operationDate(operation))}</span>
          </div>
        </div>

        <dl className="movement-details-fields">
          <div className="movement-details-field-description"><dt>Descrição</dt><dd>{movementName(operation) || typeName}</dd></div>
          {isPurchase ? null : <>
            <div><dt>Categoria</dt><dd>{operation.category?.name ?? 'Sem categoria disponível'}</dd></div>
            <div><dt>{dateLabel}</dt><dd>{formatDate(operationDate(operation))}</dd></div>
            {operation.transaction_at && operation.transaction_at !== operationDate(operation) ? <div><dt>Data da operação</dt><dd>{formatDate(operation.transaction_at)}</dd></div> : null}
            {accountName(operation) ? <div><dt>Conta efetiva</dt><dd>{accountName(operation)}</dd></div> : null}
            {operation.planned_account?.name ? <div><dt>Conta prevista</dt><dd>{operation.planned_account.name}</dd></div> : null}
          </>}
        </dl>

        {isPurchase ? <section className="movement-details-purchase-plan" aria-label="Plano de pagamento">
          <header className="movement-details-purchase-plan-header">
            <div><h3>Plano de pagamento</h3></div>
            <span className="movement-details-purchase-card">{selectedAllocation?.invoice?.card?.name ?? 'Cartão'}</span>
          </header>
          <div className="movement-details-installment-summary">
            <span>{allocations.length} {allocations.length === 1 ? 'prestação' : 'prestações'}</span>
            <strong>{formatCurrency(selectedAllocation?.amount ?? operation.amount, symbol)}{allocations.length > 1 ? ' / prestação' : ''}</strong>
          </div>
          <div className="movement-details-purchase-extra">
            <div><dt>Valor total da compra</dt><dd>{formatCurrency(operation.amount, symbol)}</dd></div>
            <div><dt>Categoria</dt><dd>{operation.category?.name ?? 'Sem categoria disponível'}</dd></div>
            <div><dt>{dateLabel}</dt><dd>{formatDate(operationDate(operation))}</dd></div>
            {operation.transaction_at && operation.transaction_at !== operationDate(operation) ? <div><dt>Data da operação</dt><dd>{formatDate(operation.transaction_at)}</dd></div> : null}
          </div>
        </section> : null}

        {isTransfer ? <div className="movement-details-related">
          <h3>Contas da transferência</h3>
          <p><span>Origem</span><strong>{outgoing?.account?.name ?? (outgoing ? `Conta #${outgoing.account_id}` : 'Não disponível')}</strong></p>
          <p><span>Destino</span><strong>{incoming?.account?.name ?? (incoming ? `Conta #${incoming.account_id}` : 'Não disponível')}</strong></p>
        </div> : null}

        {isPurchaseCredit ? creditEntries.length ? <div className="movement-details-related">
          <h3>Crédito associado à fatura ({creditEntries.length})</h3>
          {creditEntries.map((entry) => {
            const invoice = invoices.find((item) => item.id === entry.invoice_id) ?? entry.invoice
            return <p key={entry.id}><span>{invoice?.card?.name ?? 'Cartão'} · {formatDate(invoice?.period_start)} · Venc. {formatDate(invoice?.due_date)}</span><strong>{formatCurrency(entry.amount, symbol)}</strong></p>
          })}
          <p className="movement-details-info">Este crédito está associado à compra original{operation.source_operation_id ? ` #${operation.source_operation_id}` : ''} e não é rendimento comum.</p>
        </div> : isPurchaseRefund && accountName(operation) ? <p className="movement-details-info">Devolução recebida na conta {accountName(operation)}. Este valor não é rendimento comum.</p> : <p className="movement-details-info">Este crédito está relacionado com uma compra e não é rendimento comum.</p> : null}

        {isPurchase && selectedAllocation?.invoice && onViewPurchase ? <section className="movement-details-primary-action movement-details-primary-action-compact" aria-label="Abrir compra">
          <button type="button" className="orbe-button orbe-button-primary" onClick={() => onViewPurchase(selectedAllocation.invoice!.card_id, selectedAllocation.invoice_id, operation.id)}>Ver compra</button>
        </section> : null}

        {transferCanCancel ? <section className="movement-details-primary-action movement-details-primary-action-compact" aria-label="Cancelar transferência">
          {transferError ? <p className="movement-details-info" role="alert">{transferError}</p> : null}
          <button type="button" className="orbe-button orbe-button-danger" onClick={() => setTransferCancelConfirmOpen(true)} disabled={transferCancelling}>{transferCancelling ? 'A cancelar…' : 'Cancelar transferência'}</button>
        </section> : null}

        {canConfirm && !confirmationOpen ? <section className="movement-details-primary-action" aria-label="Ação disponível">
          <div className="movement-details-primary-copy">
            <strong>{isIncome ? 'Recebimento por confirmar' : 'Pagamento por confirmar'}</strong>
            <span>{isIncome ? 'Este rendimento ainda não foi recebido.' : 'Esta despesa ainda não foi paga.'}</span>
          </div>
          <button type="button" className="orbe-button orbe-button-primary" onClick={() => setConfirmationOpen(true)} disabled={submitting}>{primaryActionLabel}</button>
        </section> : null}

        {confirmationOpen && canConfirm ? <OperationConfirmationForm
          operation={operation}
          accounts={accounts}
          onConfirm={onConfirmOperation}
          onCancel={() => { setConfirmationOpen(false); setConfirmationDirty(false) }}
          onSuccess={onClose}
          onSubmittingChange={setSubmitting}
          onDirtyChange={setConfirmationDirty}
        /> : null}
      </section>
      {transferCancelConfirmOpen ? <ConfirmDialog open title="Cancelar transferência?" description="Os efeitos serão revertidos nas duas contas. A ação só será concluída se a conta de destino ainda tiver saldo suficiente." confirmLabel={transferCancelling ? 'A cancelar…' : 'Cancelar transferência'} danger onCancel={() => setTransferCancelConfirmOpen(false)} onConfirm={() => { void handleCancelTransfer().then(() => setTransferCancelConfirmOpen(false)) }} /> : null}
      {refundOpen && canRefund && onRefundPurchase ? <PurchaseRefundDialog open purchase={operation} cardId={allocations[0]?.invoice?.card_id ?? null} accounts={accounts} onClose={() => setRefundOpen(false)} onConfirm={onRefundPurchase} /> : null}
      {cancelOpen && canCancel && onCancelPurchase ? <PurchaseCancellationDialog open purchaseId={operation.id} purchase={operation} onClose={() => setCancelOpen(false)} onConfirm={onCancelPurchase} /> : null}
    </div>
  </ResponsiveFormContainer>
}
