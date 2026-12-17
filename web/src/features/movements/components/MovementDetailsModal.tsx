import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '@mui/material'
import type { Account, CardInvoice, Category, Installment, Operation, RecurrenceOccurrence } from '../../../api/types'
import { fetchInstallments, type PurchaseRefundInput } from '../../../api/finance'
import { formatCurrency } from '../../currency/formatCurrency'
import { useCurrency } from '../../currency/useCurrency'
import { movementName, stateLabel, typeLabel } from '../utils'
import { OperationConfirmationForm } from './OperationConfirmationForm'
import { PurchaseRefundDialog } from './PurchaseRefundDialog'
import { PurchaseCancellationDialog } from './PurchaseCancellationDialog'
import { PurchaseRefundCancellationDialog } from './PurchaseRefundCancellationDialog'
import { RecurrenceOccurrenceEditForm } from '../../financial-route/components/RecurrenceOccurrenceEditForm'
import { ConfirmDialog, DateInput, FormField, MoneyInput, ResponsiveFormContainer, SelectInput } from './MovementForm'
import '../styles/movement-details.css'

function currentDateKey() {
  const date = new Date()
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0')
}

function amountToCents(value: string | number): bigint | null {
  const match = /^(\d+)(?:[.,](\d{1,4}))?$/.exec(String(value).trim())
  if (!match || /[1-9]/.test((match[2] ?? '').slice(2))) return null
  return BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0').slice(0, 2))
}

function centsToAmount(value: bigint): string {
  return String(value / 100n) + '.' + String(value % 100n).padStart(2, '0')
}

function monthlyDates(firstDate: string, count: number, anchorDay?: number): string[] {
  const [year, month, day] = firstDate.slice(0, 10).split('-').map(Number)
  const referenceDay = anchorDay ?? day
  return Array.from({ length: count }, (_, index) => {
    const target = new Date(year, month - 1 + index, 1)
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
    return target.getFullYear() + '-' + String(target.getMonth() + 1).padStart(2, '0') + '-' + String(Math.min(referenceDay, lastDay)).padStart(2, '0')
  })
}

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

export function MovementDetailsModal({ operation, selectedInvoiceId, accounts, invoices = [], onClose, onEditOperation, onConfirmOperation, onCancelTransfer, onPayInstallment, onReverseInstallmentPayment, onUpdateInstallmentPlan, onViewPurchase, recurrenceOccurrence, onConfirmOccurrence, categories = [], onUpdateOccurrence, onCancelOccurrence, onCancelPurchase, onRefundPurchase, onCancelRefund }: {
  operation: Operation
  selectedInvoiceId?: number | null
  accounts: Account[]
  invoices?: CardInvoice[]
  onClose: () => void
  onEditOperation: (operation: Operation) => void
  onConfirmOperation: (operationId: number, accountId: number, effectiveAt: string) => Promise<void>
  onCancelTransfer?: (transferId: number) => Promise<void>
  onPayInstallment?: (installmentId: number, accountId: number, paidAt: string) => Promise<void>
  onReverseInstallmentPayment?: (installmentId: number) => Promise<void>
  onUpdateInstallmentPlan?: (planId: number, remainingAmount: string, nextDueAt: string) => Promise<void>
  onViewPurchase?: (cardId: number, invoiceId: number, purchaseId: number) => void
  recurrenceOccurrence?: RecurrenceOccurrence
  onConfirmOccurrence?: (occurrenceId: number, accountId: number, effectiveAt: string) => Promise<void>
  categories?: Category[]
  onUpdateOccurrence?: (occurrenceId: number, input: { amount: string; category_id: number; description: string; scheduled_at?: string }, andFollowing: boolean) => Promise<void>
  onCancelOccurrence?: (occurrenceId: number, andFollowing: boolean) => Promise<void>
  onCancelPurchase?: (purchaseId: number, idempotencyKey: string) => Promise<void>
  onRefundPurchase?: (purchaseId: number, input: PurchaseRefundInput) => Promise<void>
  onCancelRefund?: (refundId: number) => Promise<void>
}) {
  const { symbol } = useCurrency()
  const [confirmationOpen, setConfirmationOpen] = useState(false)
  const [recurrenceMenuOpen, setRecurrenceMenuOpen] = useState(false)
  const [recurrenceEditMode, setRecurrenceEditMode] = useState<'single' | 'following' | null>(null)
  const [recurrenceCancelMode, setRecurrenceCancelMode] = useState<'single' | 'following' | null>(null)
  const [recurrenceActionError, setRecurrenceActionError] = useState('')
  const [recurrenceActionSubmitting, setRecurrenceActionSubmitting] = useState(false)
  const [confirmationDirty, setConfirmationDirty] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [purchaseRefundOpen, setPurchaseRefundOpen] = useState(false)
  const [purchaseCancellationOpen, setPurchaseCancellationOpen] = useState(false)
  const [refundCancellationOpen, setRefundCancellationOpen] = useState(false)
  const [transferCancelling, setTransferCancelling] = useState(false)
  const [transferCancelConfirmOpen, setTransferCancelConfirmOpen] = useState(false)
  const [transferError, setTransferError] = useState('')
  const [installmentAccount, setInstallmentAccount] = useState('')
  const [installmentPaidAt, setInstallmentPaidAt] = useState(() => { const date = new Date(); return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0') })
  const [installmentError, setInstallmentError] = useState('')
  const [installmentSubmitting, setInstallmentSubmitting] = useState(false)
  const [reverseInstallmentOpen, setReverseInstallmentOpen] = useState(false)
  const [editPlanOpen, setEditPlanOpen] = useState(false)
  const [planInstallments, setPlanInstallments] = useState<Installment[]>([])
  const [planLoading, setPlanLoading] = useState(Boolean(operation.installment?.plan))
  const [editRemainingAmount, setEditRemainingAmount] = useState('')
  const [editNextDueAt, setEditNextDueAt] = useState('')
  const [editPlanError, setEditPlanError] = useState('')
  const [editPlanSubmitting, setEditPlanSubmitting] = useState(false)
  const isTransfer = operation.operation_type === 'TRANSFER'
  const isPurchase = operation.operation_type === 'PURCHASE'
  const isPurchaseRefund = operation.operation_type === 'PURCHASE_REFUND'
  const isPurchaseCredit = ['PURCHASE_REFUND', 'PURCHASE_REVERSAL'].includes(operation.operation_type)
  const isExpense = operation.operation_type === 'EXPENSE'
  const isIncome = operation.operation_type === 'INCOME'
  const canEdit = !recurrenceOccurrence && (isExpense || isIncome) && ['PENDING', 'REALIZED'].includes(operation.state) && !operation.installment
  const canConfirm = recurrenceOccurrence
    ? recurrenceOccurrence.state === 'PENDING' && Boolean(onConfirmOccurrence)
    : (isExpense || isIncome) && operation.state === 'PENDING' && !operation.installment
  const allocations = operation.purchase_allocations ?? []
  const todayKey = currentDateKey()
  const cancellationWindowOpen = allocations.length > 0 && allocations.every((allocation) => {
    const invoice = allocation.invoice
    return invoice !== null && invoice !== undefined
      && ['OPEN', 'PLANNED'].includes(invoice.cycle_state.toUpperCase())
      && invoice.period_end.slice(0, 10) >= todayKey
  })
  const purchaseCanBeReversed = isPurchase && operation.state === 'REALIZED' && !operation.has_purchase_reversal
  const canCancelPurchase = purchaseCanBeReversed && !Boolean(operation.refunded_amount && Number(operation.refunded_amount) > 0)
    && cancellationWindowOpen && Boolean(onCancelPurchase)
  const canRefundPurchase = purchaseCanBeReversed
    && Number(operation.amount) > Number(operation.refunded_amount ?? 0)
    && Boolean(onRefundPurchase)
  const purchaseCardId = selectedAllocation?.invoice?.card_id
    ?? allocations.find((allocation) => allocation.invoice)?.invoice?.card_id
    ?? null
  const typeName = operation.installment ? 'Despesa parcelada' : operationTypeName(operation)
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
  const installment = operation.installment
  const installmentPlanId = installment?.installment_plan_id
  const installmentDueAt = installment?.due_at
  const installmentPlan = installment?.plan
  const activeAccounts = accounts.filter((account) => account.status === 'ACTIVE').map((account) => ({ value: String(account.id), label: account.name }))
  const futurePlanInstallments = planInstallments.filter((item) => item.state === 'PENDING' && item.due_at >= currentDateKey())
  const futurePlanInstallmentCount = futurePlanInstallments.length
  const currentFutureAmountCents = futurePlanInstallments.reduce((total, item) => total + (amountToCents(item.amount) ?? 0n), 0n)
  const currentFirstFutureDueAt = futurePlanInstallments[0]?.due_at ?? ''
  const remainingPreviewCents = amountToCents(editRemainingAmount)
  const canPreviewPlanUpdate = futurePlanInstallmentCount > 0 && Boolean(editNextDueAt) && remainingPreviewCents !== null && remainingPreviewCents >= BigInt(futurePlanInstallmentCount)
    && (remainingPreviewCents !== currentFutureAmountCents || editNextDueAt !== currentFirstFutureDueAt)
  const paidPlanAmountCents = planInstallments.filter((item) => item.state === 'PAID').reduce((total, item) => total + (amountToCents(item.amount) ?? 0n), 0n)
  const pendingPlanAmountCents = planInstallments.filter((item) => item.state === 'PENDING').reduce((total, item) => total + (amountToCents(item.amount) ?? 0n), 0n)
  const pendingPlanCount = planInstallments.filter((item) => item.state === 'PENDING').length

  useEffect(() => {
    if (!installmentPlanId || !installmentPlan) return
    let active = true
    fetchInstallments(installmentPlanId, { page: 1, perPage: 120 })
      .then((result) => {
        if (!active) return
        setPlanInstallments(result.items)
        const todayKey = currentDateKey()
        const future = result.items.filter((item) => item.state === 'PENDING' && item.due_at >= todayKey)
        const amount = future.reduce((total, item) => total + (amountToCents(item.amount) ?? 0n), 0n)
        setEditRemainingAmount(centsToAmount(amount))
        setEditNextDueAt(future[0]?.due_at ?? installmentDueAt ?? '')
      })
      .catch((error) => {
        if (active) setEditPlanError(error instanceof Error ? error.message : 'Não foi possível carregar as prestações.')
      })
      .finally(() => { if (active) setPlanLoading(false) })
    return () => { active = false }
  }, [installmentDueAt, installmentPlan, installmentPlanId])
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

  async function handleInstallmentPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!installment || !installment.plan || !onPayInstallment || installmentSubmitting) return
    if (!installmentAccount || !installmentPaidAt) {
      setInstallmentError('Seleciona a conta e a data efetiva do pagamento.')
      return
    }
    setInstallmentSubmitting(true)
    setInstallmentError('')
    try {
      await onPayInstallment(installment.id, Number(installmentAccount), installmentPaidAt)
    } catch (error) {
      setInstallmentError(error instanceof Error ? error.message : 'Não foi possível registar o pagamento.')
    } finally {
      setInstallmentSubmitting(false)
    }
  }

  async function handleInstallmentReversal() {
    if (!installment || !installment.plan || !onReverseInstallmentPayment || installmentSubmitting) return
    setInstallmentSubmitting(true)
    setInstallmentError('')
    try {
      await onReverseInstallmentPayment(installment.id)
      setReverseInstallmentOpen(false)
    } catch (error) {
      setInstallmentError(error instanceof Error ? error.message : 'Não foi possível reverter o pagamento.')
    } finally {
      setInstallmentSubmitting(false)
    }
  }

  async function handlePlanUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!installment || !installment.plan || !onUpdateInstallmentPlan || editPlanSubmitting) return
    const amount = amountToCents(editRemainingAmount)
    if (amount === null || amount <= 0n || !editNextDueAt) {
      setEditPlanError('Introduz um valor restante válido e a data da próxima prestação.')
      return
    }
    setEditPlanSubmitting(true)
    setEditPlanError('')
    try {
      await onUpdateInstallmentPlan(installment.installment_plan_id, centsToAmount(amount), editNextDueAt)
    } catch (error) {
      setEditPlanError(error instanceof Error ? error.message : 'Não foi possível alterar o plano.')
    } finally {
      setEditPlanSubmitting(false)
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
      {recurrenceOccurrence && recurrenceOccurrence.state === 'PENDING' ? <div className="movement-more-wrap">
        <Button type="button" className="movement-more-trigger" onClick={() => setRecurrenceMenuOpen((open) => !open)} aria-label="Mais opções da ocorrência" aria-expanded={recurrenceMenuOpen} aria-haspopup="menu">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></svg>
        </Button>
        {recurrenceMenuOpen ? <div className="movement-more-menu" role="menu">
          {onUpdateOccurrence ? <>
            <Button type="button" role="menuitem" onClick={() => { setRecurrenceEditMode('single'); setRecurrenceMenuOpen(false) }}>Editar esta ocorrência</Button>
            <Button type="button" role="menuitem" onClick={() => { setRecurrenceEditMode('following'); setRecurrenceMenuOpen(false) }}>Editar esta e as seguintes</Button>
          </> : null}
          {onCancelOccurrence ? <>
            <Button type="button" role="menuitem" onClick={() => { setRecurrenceCancelMode('single'); setRecurrenceMenuOpen(false) }}>Cancelar ocorrência</Button>
            <Button type="button" role="menuitem" onClick={() => { setRecurrenceCancelMode('following'); setRecurrenceMenuOpen(false) }}>Cancelar esta e as seguintes</Button>
          </> : null}
        </div> : null}
      </div> : canEdit ? <Button type="button" className="movement-details-icon-action" onClick={editOperation} aria-label="Editar movimento" title="Editar movimento" disabled={submitting}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5 4 4M4 20l4-.8L19 8a2.1 2.1 0 0 0-3-3L5 16l-1 4Z" /></svg>
      </Button> : null}
    </div>}
    onClose={onClose}
    dirty={confirmationDirty}
    submitting={submitting}
  >
    <div className="movement-details-content">
      <section className={`movement-details-panel${isPurchase && refundedAmount > 0 ? ' movement-details-panel-refunded-purchase' : ''}`}>
        <div className="movement-details-overview">
          <div className="movement-details-amount">
            <span>{isPurchaseRefund ? 'Valor devolvido' : isPurchaseCredit ? 'Valor do crédito'  : isPurchase ? (refundedAmount > 0 ? 'Valor da prestação atualizada' : 'Valor da prestação') : operation.installment ? 'Valor da prestação' : isTransfer ? 'Valor transferido' : isIncome ? 'Valor recebido' : 'Valor da despesa'}</span>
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
          {operation.recurrence_occurrence ? <div><dt>Origem</dt><dd>Recorrência · {operation.recurrence_occurrence.schedule?.frequency === 'DAILY' ? 'Diária' : operation.recurrence_occurrence.schedule?.frequency === 'WEEKLY' ? 'Semanal' : 'Mensal'}{operation.recurrence_occurrence.scheduled_at ? ` · Prevista: ${formatDate(operation.recurrence_occurrence.scheduled_at)}` : ''}</dd></div> : null}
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

        {installment && !installment.plan ? <p className="movement-details-info">Para pagar, reverter ou alterar esta prestação, abre o movimento correspondente em Movimentos.</p> : null}
        {installment && installment.plan ? <section className="movement-details-installment-plan" aria-label="Plano de prestações">
          <header><h3>Plano de prestações</h3><span>Prestação {installment.sequence} de {installment.plan?.installments_count ?? '—'}</span></header>
          <div className="movement-details-installment-values">
            <div><span>Valor total</span><strong>{formatCurrency(installment.plan?.total_amount ?? installment.amount, symbol)}</strong></div>
            <div><span>Esta prestação</span><strong>{formatCurrency(installment.amount, symbol)}</strong></div>
            <div><span>Vencimento</span><strong>{formatDate(installment.due_at)}</strong></div>
            <div><span>Data da despesa</span><strong>{formatDate(installment.plan?.incurred_at)}</strong></div>
            <div><span>Já pago</span><strong>{planLoading ? 'A carregar…' : formatCurrency(centsToAmount(paidPlanAmountCents), symbol)}</strong></div>
            <div><span>Por pagar</span><strong>{planLoading ? 'A carregar…' : formatCurrency(centsToAmount(pendingPlanAmountCents), symbol)}</strong></div>
            <div><span>Prestações em falta</span><strong>{planLoading ? 'A carregar…' : pendingPlanCount}</strong></div>
          </div>
          {installmentError ? <p className="movement-details-info" role="alert">{installmentError}</p> : null}
          {editPlanError && !editPlanOpen ? <p className="movement-details-info" role="alert">{editPlanError}</p> : null}
          {installment.state === 'PENDING' && onPayInstallment && !editPlanOpen ? <form className="movement-details-installment-form" onSubmit={(event) => void handleInstallmentPayment(event)}>
            <FormField label="Conta utilizada no pagamento" name="installment-account" required>
              <SelectInput id="installment-account" value={installmentAccount} onChange={setInstallmentAccount} options={activeAccounts} placeholder={activeAccounts.length ? 'Selecionar conta' : 'Não existem contas ativas.'} disabled={installmentSubmitting} />
            </FormField>
            <FormField label="Data efetiva do pagamento" name="installment-paid-at" required>
              <DateInput id="installment-paid-at" value={installmentPaidAt} onChange={setInstallmentPaidAt} min={installment.plan?.incurred_at ?? undefined} max={currentDateKey()} disabled={installmentSubmitting} />
            </FormField>
            <Button type="submit" className="orbe-button orbe-button-primary" disabled={installmentSubmitting || !installmentAccount}>{installmentSubmitting ? 'A registar…' : 'Pagar prestação'}</Button>
          </form> : null}
          {installment.state === 'PAID' && onReverseInstallmentPayment && !editPlanOpen ? <Button type="button" className="orbe-button orbe-button-danger" onClick={() => setReverseInstallmentOpen(true)} disabled={installmentSubmitting}>Reverter pagamento</Button> : null}
          {installment.plan.state === 'ACTIVE' && onUpdateInstallmentPlan && !editPlanOpen ? <Button type="button" className="orbe-button orbe-button-secondary" onClick={() => { setEditPlanError(''); setEditPlanOpen(true) }} disabled={planLoading || planInstallments.length === 0}>Alterar prestações futuras</Button> : null}
          {editPlanOpen ? <form className="movement-details-installment-form" onSubmit={(event) => void handlePlanUpdate(event)}>
            <strong>Reorganizar prestações futuras</strong>
            <p className="movement-details-info">A quantidade de prestações mantém-se. Prestações pagas e vencidas não são alteradas.</p>
            {planLoading ? <p className="movement-details-info">A carregar prestações…</p> : <>
              <FormField label="Novo total das prestações futuras (€)" name="installment-remaining-amount" required>
                <MoneyInput id="installment-remaining-amount" value={editRemainingAmount} onChange={setEditRemainingAmount} disabled={editPlanSubmitting} />
              </FormField>
              <FormField label="Novo vencimento da próxima prestação" name="installment-next-due" required>
                <DateInput id="installment-next-due" value={editNextDueAt} onChange={setEditNextDueAt} min={currentDateKey()} disabled={editPlanSubmitting} />
              </FormField>
              {(() => {
                const todayKey = currentDateKey()
                const future = planInstallments.filter((item) => item.state === 'PENDING' && item.due_at >= todayKey)
                const fixed = planInstallments.filter((item) => !future.some((futureItem) => futureItem.id === item.id))
                const fixedCents = fixed.reduce((total, item) => total + (amountToCents(item.amount) ?? 0n), 0n)
                const remainingCents = amountToCents(editRemainingAmount)
                const preview = remainingCents !== null && future.length > 0 && remainingCents >= BigInt(future.length)
                  ? Array.from({ length: future.length }, (_, index) => {
                    const base = remainingCents / BigInt(future.length)
                    const remainder = remainingCents % BigInt(future.length)
                    return base + (BigInt(index) < remainder ? 1n : 0n)
                  })
                  : []
                const previewAnchorDay = editNextDueAt === currentFirstFutureDueAt ? installment.plan?.due_day ?? Number(installment.plan?.first_due_at.slice(8, 10)) : Number(editNextDueAt.slice(8, 10))
                const dates = editNextDueAt ? monthlyDates(editNextDueAt, future.length, previewAnchorDay) : []
                return <div className="movement-details-installment-preview">
                  <div><span>Prestações futuras</span><strong>{future.length}</strong></div>
                  <div><span>Total atual futuro</span><strong>{formatCurrency(centsToAmount(future.reduce((total, item) => total + (amountToCents(item.amount) ?? 0n), 0n)), symbol)}</strong></div>
                  <div><span>Novo total futuro</span><strong>{formatCurrency(centsToAmount(remainingCents ?? 0n), symbol)}</strong></div>
                  <div><span>Novo total do plano</span><strong>{formatCurrency(centsToAmount(fixedCents + (remainingCents ?? 0n)), symbol)}</strong></div>
                  {preview.length ? preview.map((value, index) => <p key={future[index].id}>Prestação {future[index].sequence}: {formatCurrency(future[index].amount, symbol)} → {formatCurrency(centsToAmount(value), symbol)} · {formatDate(future[index].due_at)} → {formatDate(dates[index])}</p>) : <p>O valor restante deve cobrir pelo menos 0,01 € por prestação futura.</p>}
                </div>
              })()}
            </>}
            {editPlanError ? <p className="movement-details-info" role="alert">{editPlanError}</p> : null}
            <div className="movement-details-installment-actions">
              <Button type="button" className="orbe-button orbe-button-secondary" onClick={() => setEditPlanOpen(false)} disabled={editPlanSubmitting}>Cancelar</Button>
              <Button type="submit" className="orbe-button orbe-button-primary" disabled={planLoading || editPlanSubmitting || !canPreviewPlanUpdate}>{editPlanSubmitting ? 'A guardar…' : 'Confirmar alteração'}</Button>
            </div>
          </form> : null}
        </section> : null}
        {reverseInstallmentOpen ? <ConfirmDialog open title="Reverter pagamento?" description="O pagamento será invalidado, a prestação voltará a ficar pendente e o movimento original será preservado no histórico de auditoria." confirmLabel={installmentSubmitting ? 'A reverter…' : 'Reverter pagamento'} danger onCancel={() => setReverseInstallmentOpen(false)} onConfirm={() => void handleInstallmentReversal()} /> : null}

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
          <Button type="button" className="orbe-button orbe-button-primary" onClick={() => onViewPurchase(selectedAllocation.invoice!.card_id, selectedAllocation.invoice_id, operation.id)}>Ver compra</Button>
        </section> : null}

        {isPurchase && (canRefundPurchase || canCancelPurchase) ? <section className="movement-details-primary-action movement-details-primary-action-compact" aria-label="Gerir compra no cartão">
          {canRefundPurchase ? <Button type="button" className="orbe-button orbe-button-primary" onClick={() => setPurchaseRefundOpen(true)}>Devolver compra</Button> : null}
          {canCancelPurchase ? <Button type="button" className="orbe-button orbe-button-danger" onClick={() => setPurchaseCancellationOpen(true)}>Anular compra</Button> : null}
        </section> : null}
        {isPurchaseRefund && operation.state === 'REALIZED' && onCancelRefund ? <section className="movement-details-primary-action movement-details-primary-action-compact" aria-label="Anular devolução">
          <Button type="button" className="orbe-button orbe-button-danger" onClick={() => setReverseInstallmentOpen(false) || setRefundCancellationOpen(true)}>Anular devolução</Button>
        </section> : null}
        {transferCanCancel ? <section className="movement-details-primary-action movement-details-primary-action-compact" aria-label="Cancelar transferência">
          {transferError ? <p className="movement-details-info" role="alert">{transferError}</p> : null}
          <Button type="button" className="orbe-button orbe-button-danger" onClick={() => setTransferCancelConfirmOpen(true)} disabled={transferCancelling}>{transferCancelling ? 'A cancelar…' : 'Cancelar transferência'}</Button>
        </section> : null}

        {canConfirm && !confirmationOpen ? <section className="movement-details-primary-action" aria-label="Ação disponível">
          <div className="movement-details-primary-copy">
            <strong>{isIncome ? 'Recebimento por confirmar' : 'Pagamento por confirmar'}</strong>
            <span>{isIncome ? 'Este rendimento ainda não foi recebido.' : 'Esta despesa ainda não foi paga.'}</span>
          </div>
          <Button type="button" className="orbe-button orbe-button-primary" onClick={() => setConfirmationOpen(true)} disabled={submitting}>{primaryActionLabel}</Button>
        </section> : null}

        {confirmationOpen && canConfirm ? <OperationConfirmationForm
          operation={operation}
          occurrenceId={recurrenceOccurrence?.id}
          nature={recurrenceOccurrence?.schedule?.nature}
          accounts={accounts}
          onConfirm={onConfirmOperation}
          onConfirmOccurrence={onConfirmOccurrence}
          onCancel={() => { setConfirmationOpen(false); setConfirmationDirty(false) }}
          onSuccess={onClose}
          onSubmittingChange={setSubmitting}
          onDirtyChange={setConfirmationDirty}
        /> : null}
      </section>
      {transferCancelConfirmOpen ? <ConfirmDialog open title="Cancelar transferência?" description="Os efeitos serão revertidos nas duas contas. A ação só será concluída se a conta de destino ainda tiver saldo suficiente." confirmLabel={transferCancelling ? 'A cancelar…' : 'Cancelar transferência'} danger onCancel={() => setTransferCancelConfirmOpen(false)} onConfirm={() => { void handleCancelTransfer().then(() => setTransferCancelConfirmOpen(false)) }} /> : null}
      {isPurchase && onRefundPurchase ? <PurchaseRefundDialog
        open={purchaseRefundOpen}
        purchase={operation}
        cardId={purchaseCardId}
        accounts={accounts}
        onClose={() => setPurchaseRefundOpen(false)}
        onConfirm={onRefundPurchase}
      /> : null}
      {isPurchase && onCancelPurchase ? <PurchaseCancellationDialog
        open={purchaseCancellationOpen}
        purchaseId={operation.id}
        purchase={operation}
        onClose={() => setPurchaseCancellationOpen(false)}
        onConfirm={onCancelPurchase}
      /> : null}
      {isPurchaseRefund && onCancelRefund ? <PurchaseRefundCancellationDialog
        open={refundCancellationOpen}
        onClose={() => setRefundCancellationOpen(false)}
        onConfirm={() => onCancelRefund(operation.id)}
      /> : null}      {recurrenceEditMode && recurrenceOccurrence && onUpdateOccurrence ? <RecurrenceOccurrenceEditForm
        occurrence={recurrenceOccurrence}
        categories={categories}
        mode={recurrenceEditMode}
        onClose={() => setRecurrenceEditMode(null)}
        onSave={async (input, andFollowing) => {
          await onUpdateOccurrence(recurrenceOccurrence.id, input, andFollowing)
          setRecurrenceEditMode(null)
          onClose()
        }}
      /> : null}
      {recurrenceCancelMode && recurrenceOccurrence && onCancelOccurrence ? <ConfirmDialog
        open
        title={recurrenceCancelMode === 'single' ? 'Cancelar esta ocorrência?' : 'Cancelar esta e as seguintes?'}
        description={recurrenceCancelMode === 'single'
          ? 'Apenas esta ocorrência será cancelada. As restantes continuam programadas.'
          : 'Esta ocorrência e todas as futuras pendentes serão canceladas. A programação termina nesta data; ocorrências anteriores e já realizadas serão preservadas.'}
        confirmLabel={recurrenceActionSubmitting ? 'A cancelar…' : 'Confirmar cancelamento'}
        danger
        onCancel={() => setRecurrenceCancelMode(null)}
        onConfirm={() => {
          if (recurrenceActionSubmitting) return
          setRecurrenceActionSubmitting(true)
          setRecurrenceActionError('')
          void onCancelOccurrence(recurrenceOccurrence.id, recurrenceCancelMode === 'following')
            .then(() => { setRecurrenceCancelMode(null); onClose() })
            .catch((error) => setRecurrenceActionError(error instanceof Error ? error.message : 'Não foi possível cancelar a ocorrência.'))
            .finally(() => setRecurrenceActionSubmitting(false))
        }}
      /> : null}
      {recurrenceActionError ? <p className="movement-details-info" role="alert">{recurrenceActionError}</p> : null}
    </div>
  </ResponsiveFormContainer>
}
