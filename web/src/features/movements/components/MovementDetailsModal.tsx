import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '@mui/material'
import type { Account, CardInvoice, Category, Installment, Operation, RecurrenceOccurrence } from '../../../api/types'
import { fetchInstallments } from '../../../api/finance'
import { formatCurrency } from '../../currency/formatCurrency'
import { useCurrency } from '../../currency/useCurrency'
import { movementName, stateLabel, typeLabel } from '../utils'
import { OperationConfirmationForm } from './OperationConfirmationForm'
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
  if (operation.state === 'PARTIAL') {
    if (operation.operation_type === 'INCOME') return 'Parcialmente recebido'
    if (operation.operation_type === 'EXPENSE') return 'Parcialmente pago'
    return 'Parcial'
  }
  if (operation.state === 'REALIZED') {
    if (operation.operation_type === 'INCOME') return 'Recebido'
    if (operation.operation_type === 'EXPENSE') return 'Pago'
  }
  if (operation.state === 'PENDING') {
    if (operation.operation_type === 'INCOME') return 'Por receber'
    if (operation.operation_type === 'EXPENSE') return 'Por pagar'
  }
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

export function MovementDetailsModal({ operation, selectedInvoiceId, accounts, invoices = [], onClose, onEditOperation, onConfirmOperation, onCancelTransfer, onPayInstallment, onReverseInstallmentPayment, onUpdateInstallmentPlan, onViewPurchase, recurrenceOccurrence, onConfirmOccurrence, categories = [], onUpdateOccurrence, onCancelOccurrence, onDeletePendingOperation, onAnnulOperation }: {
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
  onDeletePendingOperation?: (operationId: number) => Promise<void>
  onAnnulOperation?: (operationId: number, operationType: 'EXPENSE' | 'INCOME') => Promise<void>
}) {
  const { symbol } = useCurrency()
  const [confirmationOpen, setConfirmationOpen] = useState(false)
  const [recurrenceMenuOpen, setRecurrenceMenuOpen] = useState(false)
  const [movementMenuOpen, setMovementMenuOpen] = useState(false)
  const [deletePendingOpen, setDeletePendingOpen] = useState(false)
  const [annulmentOpen, setAnnulmentOpen] = useState(false)
  const [operationActionSubmitting, setOperationActionSubmitting] = useState(false)
  const [operationActionError, setOperationActionError] = useState('')
  const [recurrenceEditMode, setRecurrenceEditMode] = useState<'single' | 'following' | null>(null)
  const [recurrenceCancelMode, setRecurrenceCancelMode] = useState<'single' | 'following' | null>(null)
  const [recurrenceActionError, setRecurrenceActionError] = useState('')
  const [recurrenceActionSubmitting, setRecurrenceActionSubmitting] = useState(false)
  const [confirmationDirty, setConfirmationDirty] = useState(false)
  const [submitting, setSubmitting] = useState(false)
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
  const hasRecurrenceOrigin = Boolean(recurrenceOccurrence || operation.recurrence_occurrence)
  const canEdit = !hasRecurrenceOrigin && (isExpense || isIncome) && ['PENDING', 'REALIZED'].includes(operation.state) && !operation.installment
  const canDeletePending = !hasRecurrenceOrigin && (isExpense || isIncome) && operation.state === 'PENDING' && !operation.installment && Boolean(onDeletePendingOperation)
  const canAnnul = !hasRecurrenceOrigin && (isExpense || isIncome) && operation.state === 'REALIZED' && !operation.installment && Boolean(onAnnulOperation)
  const canConfirm = recurrenceOccurrence
    ? recurrenceOccurrence.state === 'PENDING' && Boolean(onConfirmOccurrence)
    : !operation.recurrence_occurrence && (isExpense || isIncome) && operation.state === 'PENDING' && !operation.installment
  const typeName = operation.installment ? 'Despesa parcelada' : operationTypeName(operation)
  const dateLabel = operation.state === 'REALIZED'
    ? isIncome ? 'Data do recebimento' : isExpense ? 'Data do pagamento' : 'Data efetiva'
    : isIncome ? 'Data prevista de recebimento' : isExpense ? 'Data prevista de pagamento' : 'Data prevista'
  const transferLegs = operation.transfer_legs ?? []
  const outgoing = transferLegs.find((leg) => leg.direction === 'OUT')
  const incoming = transferLegs.find((leg) => leg.direction === 'IN')
  const creditEntries = (operation.entries ?? [])
    .filter((entry) => entry.invoice_id && entry.invoice)
    .sort((left, right) => (left.invoice?.due_date ?? '').localeCompare(right.invoice?.due_date ?? ''))
  const primaryActionLabel = isIncome ? 'Confirmar recebimento' : 'Confirmar pagamento'
  const movementDescription = movementName(operation) || (isIncome ? 'rendimento' : 'despesa')
  const annulmentMovementDescription = (isIncome ? 'Anulação de rendimento — ' : 'Anulação de despesa — ') + movementDescription
  const annulmentConfirmationDescription = isIncome
    ? 'Será criada uma despesa de ' + formatCurrency(operation.amount, symbol) + ' na mesma conta, com a descrição «' + annulmentMovementDescription + '». Essa despesa neutraliza este recebimento. O rendimento original permanece realizado.'
    : 'Será criado um rendimento de ' + formatCurrency(operation.amount, symbol) + ' na mesma conta, com a descrição «' + annulmentMovementDescription + '». Esse rendimento neutraliza este pagamento. A despesa original permanece realizada.'
  const selectedAllocation = (operation.purchase_allocations ?? []).find((allocation) => allocation.invoice_id === selectedInvoiceId) ?? operation.purchase_allocations?.[0]
  const refundedAmount = Number(operation.refunded_amount ?? 0)
  const selectedInvoice = selectedAllocation?.invoice ?? invoices.find((invoice) => invoice.id === selectedAllocation?.invoice_id)
  const transferCanCancel = isTransfer && operation.state === 'REALIZED' && Boolean(onCancelTransfer)
  const installment = operation.installment
  const installmentPlanId = installment?.installment_plan_id
  const installmentDueAt = installment?.due_at
  const installmentPlan = installment?.plan
  const activeAccounts = accounts.filter((account) => account.status === 'ACTIVE').map((account) => ({ value: String(account.id), label: account.name }))
  const futurePlanInstallments = planInstallments
    .filter((item) => item.state === 'PENDING' && item.due_at >= currentDateKey())
    .sort((left, right) => left.sequence - right.sequence)
  const futurePlanInstallmentCount = futurePlanInstallments.length
  const currentFutureAmountCents = futurePlanInstallments.reduce((total, item) => total + (amountToCents(item.amount) ?? 0n), 0n)
  const overduePendingPlanInstallments = planInstallments
    .filter((item) => item.state === 'PENDING' && item.due_at < currentDateKey())
    .sort((left, right) => left.sequence - right.sequence)
  const paidPlanInstallments = planInstallments.filter((item) => item.state === 'PAID')
  const paidPlanAmountCents = paidPlanInstallments.reduce((total, item) => total + (amountToCents(item.amount) ?? 0n), 0n)
  const overduePendingPlanAmountCents = overduePendingPlanInstallments.reduce((total, item) => total + (amountToCents(item.amount) ?? 0n), 0n)
  const fixedPlanAmountCents = planInstallments
    .filter((item) => !futurePlanInstallments.some((futureItem) => futureItem.id === item.id))
    .reduce((total, item) => total + (amountToCents(item.amount) ?? 0n), 0n)
  const currentFirstFutureDueAt = futurePlanInstallments[0]?.due_at ?? ''
  const remainingPreviewCents = amountToCents(editRemainingAmount)
  const hasValidPlanProposal = futurePlanInstallmentCount > 0
    && Boolean(editNextDueAt)
    && editNextDueAt >= currentDateKey()
    && remainingPreviewCents !== null
    && remainingPreviewCents >= BigInt(futurePlanInstallmentCount)
  const canPreviewPlanUpdate = hasValidPlanProposal
    && (remainingPreviewCents !== currentFutureAmountCents || editNextDueAt !== currentFirstFutureDueAt)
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

  async function handlePendingDeletion() {
    if (!onDeletePendingOperation || operationActionSubmitting) return
    setOperationActionSubmitting(true)
    setOperationActionError('')
    try {
      await onDeletePendingOperation(operation.id)
      setDeletePendingOpen(false)
      onClose()
    } catch (error) {
      setDeletePendingOpen(false)
      setOperationActionError(error instanceof Error ? error.message : 'Não foi possível eliminar o movimento pendente.')
    } finally {
      setOperationActionSubmitting(false)
    }
  }

  async function handleOperationAnnulment() {
    if (!onAnnulOperation || operationActionSubmitting) return
    setOperationActionSubmitting(true)
    setOperationActionError('')
    try {
      await onAnnulOperation(operation.id, isIncome ? 'INCOME' : 'EXPENSE')
      setAnnulmentOpen(false)
      onClose()
    } catch (error) {
      setAnnulmentOpen(false)
      setOperationActionError(error instanceof Error ? error.message : isIncome ? 'Não foi possível anular o recebimento.' : 'Não foi possível anular o pagamento.')
    } finally {
      setOperationActionSubmitting(false)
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
        <Button type="button" className="movement-more-trigger" onClick={() => setRecurrenceMenuOpen((open) => !open)} aria-label="Mais ações da ocorrência" aria-expanded={recurrenceMenuOpen} aria-haspopup="menu">
          Mais ações
        </Button>
        {recurrenceMenuOpen ? <div className="movement-more-menu" role="menu">
          {onUpdateOccurrence ? <>
            <Button type="button" role="menuitem" onClick={() => { setRecurrenceEditMode('single'); setRecurrenceMenuOpen(false) }}>Editar esta ocorrência</Button>
            <Button type="button" role="menuitem" onClick={() => { setRecurrenceEditMode('following'); setRecurrenceMenuOpen(false) }}>Editar esta e as seguintes</Button>
          </> : null}
          {onCancelOccurrence ? <>
            <Button type="button" className="movement-more-danger" role="menuitem" onClick={() => { setRecurrenceCancelMode('single'); setRecurrenceMenuOpen(false) }}>Cancelar ocorrência</Button>
            <Button type="button" className="movement-more-danger" role="menuitem" onClick={() => { setRecurrenceCancelMode('following'); setRecurrenceMenuOpen(false) }}>Cancelar esta e as seguintes</Button>
          </> : null}
        </div> : null}
      </div> : <>
        {canEdit ? <Button type="button" className="movement-details-icon-action" onClick={editOperation} aria-label="Editar movimento" title="Editar movimento" disabled={submitting}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5 4 4M4 20l4-.8L19 8a2.1 2.1 0 0 0-3-3L5 16l-1 4Z" /></svg>
        </Button> : null}
        {canDeletePending || canAnnul ? <div className="movement-more-wrap">
          <Button type="button" className="movement-more-trigger" onClick={() => setMovementMenuOpen((open) => !open)} aria-label="Mais ações do movimento" aria-expanded={movementMenuOpen} aria-haspopup="menu">
            Mais ações
          </Button>
          {movementMenuOpen ? <div className="movement-more-menu" role="menu">
            {canAnnul ? <Button type="button" className="movement-more-danger" role="menuitem" onClick={() => { setOperationActionError(''); setAnnulmentOpen(true); setMovementMenuOpen(false) }}>{isIncome ? 'Anular recebimento' : 'Anular pagamento'}</Button> : null}
            {canDeletePending ? <Button type="button" className="movement-more-danger" role="menuitem" onClick={() => { setOperationActionError(''); setDeletePendingOpen(true); setMovementMenuOpen(false) }}>Eliminar movimento pendente</Button> : null}
          </div> : null}
        </div> : null}
      </>}
    </div>}
    onClose={onClose}
    dirty={confirmationDirty}
    submitting={submitting}
  >
    <div className="movement-details-content">
      <section className={`movement-details-panel${isPurchase && refundedAmount > 0 ? ' movement-details-panel-refunded-purchase' : ''}`}>
        <div className="movement-details-overview">
          <div className="movement-details-amount">
            <span>{isPurchaseRefund ? 'Valor devolvido' : isPurchaseCredit ? 'Valor do crédito' : isPurchase ? (refundedAmount > 0 ? 'Valor da prestação atualizada' : 'Valor da prestação') : operation.installment ? 'Valor da prestação' : isTransfer ? 'Valor transferido' : isIncome ? (operation.state === 'REALIZED' ? 'Valor recebido' : operation.state === 'PENDING' ? 'Valor a receber' : 'Valor do rendimento') : isExpense ? (operation.state === 'REALIZED' ? 'Valor pago' : operation.state === 'PENDING' ? 'Valor a pagar' : 'Valor da despesa') : 'Valor do movimento'}</span>
            <strong>{formatCurrency(isPurchase ? (selectedAllocation?.adjusted_amount ?? selectedAllocation?.amount ?? operation.amount) : operation.amount, symbol)}</strong>
          </div>
          {!isPurchase ? <div className="movement-details-overview-meta">
            {!isTransfer ? <span className={`movement-details-state movement-details-state-${operation.state.toLowerCase()}`}>{operationStateName(operation)}</span> : null}
            {!isPurchaseRefund ? <span className="movement-details-type">{typeName}</span> : null}
            <span className="movement-details-date">{formatDate(operationDate(operation))}</span>
          </div> : null}
        </div>

        {isPurchase ? <dl className="movement-details-fields movement-details-card-purchase-fields">
          <div><dt>Data</dt><dd>{formatDate(operation.purchased_at ?? operationDate(operation))}</dd></div>
          <div><dt>Cartão</dt><dd>{selectedInvoice?.card?.name ?? 'Cartão não identificado'}</dd></div>
          <div><dt>Fatura</dt><dd>{selectedInvoice ? `${formatDate(selectedInvoice.period_start)} – ${formatDate(selectedInvoice.period_end)}` : 'Fatura não identificada'}</dd></div>
          <div><dt>Categoria</dt><dd>Despesa</dd></div>
        </dl> : isPurchaseRefund ? <section className="movement-details-refund-summary" aria-label="Compra original">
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
            {accountName(operation) ? <div><dt>{isIncome ? 'Conta de recebimento' : isExpense ? 'Conta do pagamento' : 'Conta efetiva'}</dt><dd>{accountName(operation)}</dd></div> : null}
            {operation.planned_account?.name ? <div><dt>{isIncome ? 'Conta prevista para recebimento' : 'Conta prevista para pagamento'}</dt><dd>{operation.planned_account.name}</dd></div> : null}
          </>}
        </dl>}

        {isPurchase ? <p className="movement-details-info">A gestão desta compra e a liquidação do saldo são realizadas na fatura correspondente.</p> : null}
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
            <div><span>Por pagar (inclui vencidas)</span><strong>{planLoading ? 'A carregar…' : formatCurrency(centsToAmount(pendingPlanAmountCents), symbol)}</strong></div>
            <div><span>Total fixo (fora do âmbito)</span><strong>{planLoading ? 'A carregar…' : formatCurrency(centsToAmount(fixedPlanAmountCents), symbol)}</strong></div>
            <div><span>Total futuro reorganizável</span><strong>{planLoading ? 'A carregar…' : formatCurrency(centsToAmount(currentFutureAmountCents), symbol)}</strong></div>
            <div><span>Prestações vencidas preservadas</span><strong>{planLoading ? 'A carregar…' : overduePendingPlanInstallments.length + ' · ' + formatCurrency(centsToAmount(overduePendingPlanAmountCents), symbol)}</strong></div>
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
            <p className="movement-details-info">Prestações pagas e vencidas não são alteradas. Só são reorganizadas as prestações PENDENTES com vencimento hoje ou posterior. A quantidade de prestações mantém-se; a quantidade elegível também permanece igual.</p>
            {planLoading ? <p className="movement-details-info">A carregar prestações…</p> : <>
              <FormField label="Novo total das prestações futuras" name="installment-remaining-amount" required>
                <MoneyInput id="installment-remaining-amount" value={editRemainingAmount} onChange={setEditRemainingAmount} disabled={editPlanSubmitting} />
              </FormField>
              <FormField label="Novo vencimento da próxima prestação" name="installment-next-due" required>
                <DateInput id="installment-next-due" value={editNextDueAt} onChange={setEditNextDueAt} min={currentDateKey()} disabled={editPlanSubmitting} />
              </FormField>
              <div className="movement-details-installment-current">
                <header>
                  <strong>Resumo do plano atual</strong>
                  <span>{futurePlanInstallmentCount} prestações elegíveis</span>
                </header>
                <div className="movement-details-installment-current-grid">
                  <div><span>Total já pago</span><strong>{formatCurrency(centsToAmount(paidPlanAmountCents), symbol)}</strong><small>{paidPlanInstallments.length} prestações</small></div>
                  <div><span>Total futuro elegível</span><strong>{formatCurrency(centsToAmount(currentFutureAmountCents), symbol)}</strong><small>{futurePlanInstallmentCount} prestações</small></div>
                  <div><span>Vencidas preservadas</span><strong>{formatCurrency(centsToAmount(overduePendingPlanAmountCents), symbol)}</strong><small>{overduePendingPlanInstallments.length} prestações</small></div>
                  <div><span>Total fora da alteração</span><strong>{formatCurrency(centsToAmount(fixedPlanAmountCents), symbol)}</strong><small>Valores fixos do plano</small></div>
                </div>
              </div>
              {(() => {
                const remainingCents = amountToCents(editRemainingAmount)
                const hasValidProposal = remainingCents !== null
                  && futurePlanInstallmentCount > 0
                  && Boolean(editNextDueAt)
                  && editNextDueAt >= currentDateKey()
                  && remainingCents >= BigInt(futurePlanInstallmentCount)
                const preview = hasValidProposal
                  ? Array.from({ length: futurePlanInstallmentCount }, (_, index) => {
                    const base = remainingCents / BigInt(futurePlanInstallmentCount)
                    const remainder = remainingCents % BigInt(futurePlanInstallmentCount)
                    return base + (BigInt(index) < remainder ? 1n : 0n)
                  })
                  : []
                const previewAnchorDay = editNextDueAt === currentFirstFutureDueAt
                  ? installment.plan?.due_day ?? Number(installment.plan?.first_due_at.slice(8, 10))
                  : Number(editNextDueAt.slice(8, 10))
                const dates = hasValidProposal ? monthlyDates(editNextDueAt, futurePlanInstallmentCount, previewAnchorDay) : []
                return <div className="movement-details-installment-preview">
                  <header className="movement-details-installment-preview-header">
                    <strong>Nova distribuição</strong>
                    <span>{futurePlanInstallmentCount} prestações</span>
                  </header>
                  {preview.length ? <div className="movement-details-installment-preview-list">
                    {futurePlanInstallments.map((item, index) => <div className="movement-details-installment-preview-row" key={item.id}>
                      <div className="movement-details-installment-preview-row-title">
                        <strong>Prestação {item.sequence}</strong>
                        <span>Pendente</span>
                      </div>
                      <div className="movement-details-installment-preview-comparison">
                        <div>
                          <span>Atual</span>
                          <strong>{formatCurrency(item.amount, symbol)}</strong>
                          <small>{formatDate(item.due_at)}</small>
                        </div>
                        <div aria-hidden="true" className="movement-details-installment-preview-arrow">→</div>
                        <div>
                          <span>Proposta</span>
                          <strong>{formatCurrency(centsToAmount(preview[index]), symbol)}</strong>
                          <small>{formatDate(dates[index])}</small>
                        </div>
                      </div>
                    </div>)}
                  </div> : <p>O novo total deve permitir pelo menos 0,01 € por cada prestação elegível.</p>}
                  <div className="movement-details-installment-preserved">
                    <strong>Ficam inalteradas</strong>
                    <div><span>Pagas</span><strong>{paidPlanInstallments.length} · {formatCurrency(centsToAmount(paidPlanAmountCents), symbol)}</strong></div>
                    <div><span>Vencidas pendentes</span><strong>{overduePendingPlanInstallments.length} · {formatCurrency(centsToAmount(overduePendingPlanAmountCents), symbol)}</strong></div>
                  </div>
                  <div className="movement-details-installment-result">
                    <div><span>Novo total futuro</span><strong>{formatCurrency(centsToAmount(remainingCents ?? 0n), symbol)}</strong></div>
                    <div><span>Novo total do plano</span><strong>{formatCurrency(centsToAmount(fixedPlanAmountCents + (remainingCents ?? 0n)), symbol)}</strong></div>
                  </div>
                  {remainingCents !== null && remainingCents >= BigInt(futurePlanInstallmentCount)
                    && remainingCents === currentFutureAmountCents && editNextDueAt === currentFirstFutureDueAt
                    ? <p className="movement-details-installment-unchanged">A proposta mantém os mesmos valores e vencimentos. Altera o total ou a próxima data para confirmar uma reorganização.</p>
                    : null}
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
        {reverseInstallmentOpen ? <ConfirmDialog open title="Reverter pagamento?" description="O pagamento desta prestação será revertido e ela voltará a ficar pendente. As restantes prestações do plano não serão alteradas." confirmLabel={installmentSubmitting ? 'A reverter…' : 'Reverter pagamento'} danger onCancel={() => setReverseInstallmentOpen(false)} onConfirm={() => void handleInstallmentReversal()} /> : null}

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

        {isPurchase && selectedAllocation && selectedInvoice && onViewPurchase ? <section className="movement-details-primary-action movement-details-primary-action-compact" aria-label="Abrir fatura">
          <Button type="button" className="orbe-button orbe-button-primary" onClick={() => onViewPurchase(selectedInvoice.card_id, selectedAllocation.invoice_id, operation.id)}>Ver fatura</Button>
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
      {operationActionError ? <p className="movement-details-info" role="alert">{operationActionError}</p> : null}
      {deletePendingOpen ? <ConfirmDialog
        open
        title="Eliminar movimento pendente?"
        description="Este movimento ainda não foi realizado e não alterou o saldo. Ao confirmar, o registo pendente será eliminado."
        confirmLabel={operationActionSubmitting ? 'A eliminar…' : 'Eliminar movimento'}
        danger
        onCancel={() => setDeletePendingOpen(false)}
        onConfirm={() => void handlePendingDeletion()}
      /> : null}
      {annulmentOpen ? <ConfirmDialog
        open
        title={isIncome ? 'Anular recebimento?' : 'Anular pagamento?'}
        description={annulmentConfirmationDescription}
        confirmLabel={operationActionSubmitting ? 'A anular…' : isIncome ? 'Anular recebimento' : 'Anular pagamento'}
        danger
        onCancel={() => setAnnulmentOpen(false)}
        onConfirm={() => void handleOperationAnnulment()}
      /> : null}
      {recurrenceEditMode && recurrenceOccurrence && onUpdateOccurrence ? <RecurrenceOccurrenceEditForm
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
