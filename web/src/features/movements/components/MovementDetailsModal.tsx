import { useState } from 'react'
import type { Account, CardInvoice, Operation } from '../../../api/types'
import { formatCurrency } from '../../currency/formatCurrency'
import { useCurrency } from '../../currency/useCurrency'
import { movementName, stateLabel, typeLabel } from '../utils'
import { OperationConfirmationForm } from './OperationConfirmationForm'
import { ConfirmDialog, ResponsiveFormContainer } from './MovementForm'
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

function subtractCurrencyAmounts(amount: string | number, refunded: string | number) {
  const toCents = (value: string | number) => {
    const [whole = '0', fraction = ''] = String(value).split('.')
    return BigInt(whole || '0') * 100n + BigInt((fraction + '00').slice(0, 2))
  }
  const remaining = toCents(amount) - toCents(refunded)
  return `${remaining / 100n}.${String(remaining % 100n).padStart(2, '0')}`
}

function accountName(operation: Operation) {
  return operation.account?.name
    ?? operation.entries?.find((entry) => entry.account)?.account?.name
    ?? null
}

export function MovementDetailsModal({ operation, selectedInvoiceId, accounts, invoices = [], onClose, onEditOperation, onConfirmOperation, onCancelTransfer, onViewPurchase }: {
  operation: Operation
  selectedInvoiceId?: number | null
  accounts: Account[]
  invoices?: CardInvoice[]
  onClose: () => void
  onEditOperation: (operation: Operation) => void
  onConfirmOperation: (operationId: number, accountId: number, effectiveAt: string) => Promise<void>
  onCancelTransfer?: (transferId: number) => Promise<void>
  onViewPurchase?: (cardId: number, invoiceId: number, purchaseId: number) => void
}) {
  const { symbol } = useCurrency()
  const [confirmationOpen, setConfirmationOpen] = useState(false)
  const [confirmationDirty, setConfirmationDirty] = useState(false)
  const [submitting, setSubmitting] = useState(false)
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
  const refundedAmount = Number(operation.refunded_amount ?? 0)
  const updatedPurchaseTotal = isPurchase && refundedAmount > 0
    ? subtractCurrencyAmounts(operation.amount, operation.refunded_amount ?? '0')
    : operation.amount
  const originalInstallmentValues = allocations.map((allocation) => Number(allocation.amount)).filter(Number.isFinite)
  const updatedInstallmentValues = allocations
    .map((allocation) => Number(allocation.adjusted_amount ?? allocation.amount))
    .filter((amount) => Number.isFinite(amount) && amount > 0)
  const planLabel = (values: number[], cancelledCount = 0) => {
    if (!values.length) return `${cancelledCount} prestações canceladas`
    const minimum = Math.min(...values)
    const maximum = Math.max(...values)
    const valueLabel = minimum === maximum
      ? formatCurrency(minimum.toFixed(2), symbol)
      : `${formatCurrency(minimum.toFixed(2), symbol)}–${formatCurrency(maximum.toFixed(2), symbol)}`
    const label = `${values.length} × ${valueLabel}`
    return cancelledCount > 0 ? `${label} + ${cancelledCount} canceladas` : label
  }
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
    title={isPurchaseRefund ? 'Devolução de compra' : movementName(operation) || typeName}
    description={isPurchaseRefund ? undefined : typeName}
    headerActions={<div className="movement-details-toolbar-actions">
      {canEdit ? <button type="button" className="movement-details-icon-action" onClick={editOperation} aria-label="Editar movimento" title="Editar movimento" disabled={submitting}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5 4 4M4 20l4-.8L19 8a2.1 2.1 0 0 0-3-3L5 16l-1 4Z" /></svg>
      </button> : null}
    </div>}
    onClose={onClose}
    dirty={confirmationDirty}
    submitting={submitting}
  >
    <div className="movement-details-content">
      <section className={`movement-details-panel${isPurchase && refundedAmount > 0 ? ' movement-details-panel-refunded-purchase' : ''}`}>
        <div className="movement-details-overview">
          <div className="movement-details-amount">
            <span>{isPurchaseRefund ? 'Valor devolvido' : isPurchaseCredit ? 'Valor do crédito' : isPurchase ? (refundedAmount > 0 ? 'Valor da prestação atualizada' : 'Valor da prestação') : isTransfer ? 'Valor transferido' : isIncome ? 'Valor recebido' : 'Valor da despesa'}</span>
            <strong>{formatCurrency(isPurchase ? (selectedAllocation?.adjusted_amount ?? selectedAllocation?.amount ?? operation.amount) : operation.amount, symbol)}</strong>
          </div>
          {!(isPurchase && refundedAmount > 0) ? <div className="movement-details-overview-meta">
            {!isTransfer ? <span className={`movement-details-state movement-details-state-${operation.state.toLowerCase()}`}>{operationStateName(operation)}</span> : null}
            {!isPurchase && !isPurchaseRefund ? <span className="movement-details-type">{typeName}</span> : null}
            <span className="movement-details-date">{formatDate(operationDate(operation))}</span>
          </div> : null}
        </div>

        {isPurchase ? null : isPurchaseRefund ? <section className="movement-details-refund-summary" aria-label="Compra original">
          <div className="movement-details-refund-source">
            <span>Compra original</span>
            <strong>{operation.source?.description || (operation.source_operation_id ? `Compra #${operation.source_operation_id}` : 'Compra associada')}</strong>
            {operation.source ? <span>Valor original: {formatCurrency(operation.source.amount, symbol)}</span> : null}
            {operation.source?.installments_count ? <span>Plano original: {operation.source.installments_count} prestações</span> : null}
          </div>
        </section> : <dl className="movement-details-fields">
          <div className="movement-details-field-description"><dt>Descrição</dt><dd>{movementName(operation) || typeName}</dd></div>
          {isPurchase ? null : <>
            <div><dt>Categoria</dt><dd>{operation.category?.name ?? 'Sem categoria disponível'}</dd></div>
            <div><dt>{dateLabel}</dt><dd>{formatDate(operationDate(operation))}</dd></div>
            {operation.transaction_at && operation.transaction_at !== operationDate(operation) ? <div><dt>Data da operação</dt><dd>{formatDate(operation.transaction_at)}</dd></div> : null}
            {accountName(operation) ? <div><dt>Conta efetiva</dt><dd>{accountName(operation)}</dd></div> : null}
            {operation.planned_account?.name ? <div><dt>Conta prevista</dt><dd>{operation.planned_account.name}</dd></div> : null}
          </>}
        </dl>}

        {isPurchase ? <>{refundedAmount > 0 ? <section className="movement-details-refund-summary" aria-label="Resumo da devolução">
          <div className="movement-details-refund-heading">
            <strong>Devolução parcial</strong>
            <span>{formatCurrency(operation.refunded_amount ?? '0', symbol)} devolvidos</span>
          </div>
          <p>{selectedAllocation?.plan_adjustment_action === 'REDUCED'
            ? 'As prestações futuras foram reduzidas.'
            : selectedAllocation?.plan_adjustment_action === 'CANCELLED'
              ? 'As prestações futuras foram canceladas.'
              : operation.plan_adjustment?.action === 'KEEP'
                ? 'O plano de pagamento foi mantido.'
                : 'Devolução registada.'}</p>
        </section> : null}<section className="movement-details-purchase-plan" aria-label="Plano de pagamento">
          <header className="movement-details-purchase-plan-header">
            <h3>Plano de pagamento</h3>
            <span className="movement-details-purchase-card">{selectedAllocation?.invoice?.card?.name ?? 'Cartão'}</span>
          </header>
          <div className="movement-details-purchase-plan-values">
            <div><span>Plano original</span><strong>{planLabel(originalInstallmentValues)}</strong></div>
            {refundedAmount > 0
              ? <div><span>Novo plano</span><strong>{formatCurrency(updatedPurchaseTotal, symbol)} no total</strong></div>
              : <div><span>Plano atual</span><strong>{planLabel(updatedInstallmentValues, allocations.length - updatedInstallmentValues.length)}</strong></div>}
          </div>
        </section>
        <section className="movement-details-purchase-meta" aria-label="Resumo da compra">
          <div className="movement-details-purchase-totals">
            <div><span>Compra original</span><strong>{formatCurrency(operation.amount, symbol)}</strong></div>
            {refundedAmount > 0 ? <div><span>Compra atualizada</span><strong>{formatCurrency(updatedPurchaseTotal, symbol)}</strong></div> : null}
          </div>
          <div className="movement-details-purchase-context">
            <div><span>Categoria</span><strong>{operation.category?.name ?? 'Sem categoria disponível'}</strong></div>
            <div><span>Data efetiva</span><strong>{formatDate(operationDate(operation))}</strong></div>
          </div>
        </section></> : null}

        {isTransfer ? <div className="movement-details-related">
          <h3>Contas da transferência</h3>
          <p><span>Origem</span><strong>{outgoing?.account?.name ?? (outgoing ? `Conta #${outgoing.account_id}` : 'Não disponível')}</strong></p>
          <p><span>Destino</span><strong>{incoming?.account?.name ?? (incoming ? `Conta #${incoming.account_id}` : 'Não disponível')}</strong></p>
        </div> : null}

        {isPurchaseCredit ? creditEntries.length ? <section className="movement-details-refund-destination" aria-label="Destino do crédito">
          <h3>Destino do crédito</h3>
          {creditEntries.map((entry) => {
            const invoice = invoices.find((item) => item.id === entry.invoice_id) ?? entry.invoice
            return <div className="movement-details-refund-destination-row" key={entry.id}>
              <div><strong>{invoice?.card?.name ?? 'Cartão de crédito'}</strong><span>Fatura de {formatDate(invoice?.period_start)}</span></div>
              <strong>{formatCurrency(entry.amount, symbol)}</strong>
            </div>
          })}
        </section> : isPurchaseRefund && accountName(operation) ? <section className="movement-details-refund-destination" aria-label="Destino do crédito">
          <h3>Destino do crédito</h3>
          <div className="movement-details-refund-destination-row"><div><strong>{accountName(operation)}</strong><span>Conta de recebimento</span></div><strong>{formatCurrency(operation.amount, symbol)}</strong></div>
        </section> : <section className="movement-details-refund-destination"><h3>Destino do crédito</h3><span>Destino não disponível</span></section> : null}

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
    </div>
  </ResponsiveFormContainer>
}
