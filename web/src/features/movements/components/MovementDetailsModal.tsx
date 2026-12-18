import { useEffect, useState, type FormEvent } from 'react'
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import type { Account, CardInvoice, Category, Installment, Operation, RecurrenceOccurrence } from '../../../api/types'
import { fetchInstallments } from '../../../api/finance'
import { AppIcon } from '../../../shared/components/AppIcon'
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

function formatDateNumeric(value: string | null | undefined) {
  if (!value) return 'Sem data'
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  if (!year || !month || !day) return 'Sem data'
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`
}

function relativeDateLabel(value: string | null | undefined) {
  if (!value) return 'Data não definida'
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  if (!year || !month || !day) return 'Data não definida'
  const target = Date.UTC(year, month - 1, day)
  const today = new Date()
  const current = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  const diff = Math.round((target - current) / 86_400_000)
  if (diff === 0) return 'hoje'
  if (diff === 1) return 'amanhã'
  if (diff > 1) return `daqui a ${diff} dias`
  if (diff === -1) return 'há 1 dia'
  return `há ${Math.abs(diff)} dias`
}

function DetailFieldRow({ label, value }: { label: string; value: string }) {
  return (
    <Stack direction="row" spacing={2} sx={{ py: 1.35, minWidth: 0, alignItems: 'flex-start', justifyContent: 'space-between' }}>
      <Typography variant="body2" sx={{ flex: '0 0 94px', color: 'text.secondary', fontSize: 13 }}>
        {label}
      </Typography>
      <Typography variant="body2" sx={{ flex: '1 1 auto', minWidth: 0, textAlign: 'right', color: 'text.primary', fontWeight: 550, fontSize: 13, lineHeight: 1.45, overflowWrap: 'anywhere' }}>
        {value}
      </Typography>
    </Stack>
  )
}

export function MovementDetailsModal({ operation, selectedInvoiceId, accounts, invoices = [], onClose, onEditOperation, onDuplicateOperation, onChangePlannedDate, onConfirmOperation, onReverseOperationPayment, onCancelTransfer, onPayInstallment, onReverseInstallmentPayment, onUpdateInstallmentPlan, onViewPurchase, recurrenceOccurrence, onConfirmOccurrence, categories = [], onUpdateOccurrence, onCancelOccurrence }: {
  operation: Operation
  selectedInvoiceId?: number | null
  accounts: Account[]
  invoices?: CardInvoice[]
  onClose: () => void
  onEditOperation: (operation: Operation) => void
  onDuplicateOperation?: (operation: Operation) => void
  onChangePlannedDate?: (operation: Operation, plannedAt: string) => Promise<void>
  onConfirmOperation: (operationId: number, accountId: number, effectiveAt: string) => Promise<void>
  onReverseOperationPayment?: (operationId: number) => Promise<void>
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
}) {
  const { symbol } = useCurrency()
  const [confirmationOpen, setConfirmationOpen] = useState(false)
  const [reverseOperationOpen, setReverseOperationOpen] = useState(false)
  const [reverseOperationSubmitting, setReverseOperationSubmitting] = useState(false)
  const [reverseOperationError, setReverseOperationError] = useState('')
  const [installmentPaymentOpen, setInstallmentPaymentOpen] = useState(false)
  const [menuAnchorEl, setMenuAnchorEl] = useState<HTMLElement | null>(null)
  const [plannedDateOpen, setPlannedDateOpen] = useState(false)
  const [plannedDateValue, setPlannedDateValue] = useState(operation.planned_at?.slice(0, 10) ?? '')
  const [plannedDateError, setPlannedDateError] = useState('')
  const [plannedDateSaving, setPlannedDateSaving] = useState(false)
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
  const installment = operation.installment
  const isAccountInstallment = Boolean(installment?.plan)
  const isBasicMovement = (isExpense || isIncome) && !installment
  const canEdit = !recurrenceOccurrence && (isExpense || isIncome) && ['PENDING', 'REALIZED'].includes(operation.state) && !operation.installment
  const canDuplicate = Boolean(onDuplicateOperation) && (isBasicMovement || isPurchase) && !recurrenceOccurrence
  const canChangePlannedDate = Boolean(onChangePlannedDate) && isBasicMovement && operation.state === 'PENDING' && !recurrenceOccurrence
  const canConfirm = recurrenceOccurrence
    ? recurrenceOccurrence.state === 'PENDING' && Boolean(onConfirmOccurrence)
    : (isExpense || isIncome) && operation.state === 'PENDING' && !operation.installment
  const allocations = operation.purchase_allocations ?? []
  const typeName = operation.installment ? 'Despesa parcelada' : operationTypeName(operation)
  const dateLabel = operation.state === 'REALIZED' ? 'Data efetiva' : 'Data prevista'
  const transferLegs = operation.transfer_legs ?? []
  const outgoing = transferLegs.find((leg) => leg.direction === 'OUT')
  const incoming = transferLegs.find((leg) => leg.direction === 'IN')
  const creditEntries = (operation.entries ?? [])
    .filter((entry) => entry.invoice_id && entry.invoice)
    .sort((left, right) => (left.invoice?.due_date ?? '').localeCompare(right.invoice?.due_date ?? ''))
  const primaryActionLabel = isIncome ? 'Receber' : 'Pagar'
  const selectedAllocation = allocations.find((allocation) => allocation.invoice_id === selectedInvoiceId) ?? allocations[0]
  const refundedAmount = Number(operation.refunded_amount ?? 0)
  const currentInstallmentValues = allocations
    .map((allocation) => Number(allocation.adjusted_amount ?? allocation.amount))
    .filter((amount) => Number.isFinite(amount) && amount > 0)
  const currentPlanTotalCents = allocations.reduce((total, allocation) =>
    total + (amountToCents(allocation.adjusted_amount ?? allocation.amount) ?? 0n), 0n)
  const reducedAllocations = allocations.filter((allocation) =>
    allocation.plan_adjustment_action === 'REDUCED'
      && (amountToCents(allocation.plan_adjustment_discount ?? '0') ?? 0n) > 0n)
  const cancelledAllocations = allocations.filter((allocation) => allocation.plan_adjustment_action === 'CANCELLED')
  const reductionAmountsCents = reducedAllocations.map((allocation) => amountToCents(allocation.plan_adjustment_discount ?? '0') ?? 0n)
  const totalReductionCents = reductionAmountsCents.reduce((total, amount) => total + amount, 0n)
  const reductionsAreEqual = reductionAmountsCents.length > 0
    && reductionAmountsCents.every((amount) => amount === reductionAmountsCents[0])
  const planAdjustmentAction = allocations.some((allocation) => allocation.plan_adjustment_action === 'CANCELLED')
    ? 'CANCELLED'
    : allocations.some((allocation) => allocation.plan_adjustment_action === 'REDUCED')
      ? 'REDUCED'
      : selectedAllocation?.plan_adjustment_action ?? operation.plan_adjustment?.action ?? null
  const refundImpactParts = [
    ...(reducedAllocations.length > 0 ? [
      reductionsAreEqual
        ? `${reducedAllocations.length} prestações futuras reduzidas em ${formatCurrency(centsToAmount(reductionAmountsCents[0]), symbol)} cada.`
        : `${reducedAllocations.length} prestações futuras reduzidas, com impacto total de ${formatCurrency(centsToAmount(totalReductionCents), symbol)}.`,
    ] : []),
    ...(cancelledAllocations.length > 0 ? [
      `${cancelledAllocations.length} ${cancelledAllocations.length === 1 ? 'prestação futura cancelada' : 'prestações futuras canceladas'}.`,
    ] : []),
  ]
  const refundImpactSummary = refundImpactParts.length > 0
    ? refundImpactParts.join(' ')
    : planAdjustmentAction === 'KEEP'
      ? 'A devolução não alterou as prestações; o plano foi mantido.'
      : planAdjustmentAction === 'REDUCED'
        ? 'As prestações futuras foram reduzidas.'
        : planAdjustmentAction === 'CANCELLED'
          ? 'As prestações futuras foram canceladas.'
          : 'A devolução foi registada.'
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
  const currentPlanLabel = planLabel(currentInstallmentValues, allocations.length - currentInstallmentValues.length)
  const transferCanCancel = isTransfer && operation.state === 'REALIZED' && Boolean(onCancelTransfer)
  const canReverseBasicPayment = isBasicMovement && operation.state === 'REALIZED' && Boolean(onReverseOperationPayment) && !recurrenceOccurrence
  const canPayInstallment = isAccountInstallment && installment?.state === 'PENDING' && Boolean(onPayInstallment)
  const canReverseInstallment = isAccountInstallment && installment?.state === 'PAID' && Boolean(onReverseInstallmentPayment)
  const canViewPurchase = isPurchase && Boolean(selectedAllocation?.invoice) && Boolean(onViewPurchase)
  const hasMenuActions = canEdit || canDuplicate || canChangePlannedDate || canReverseBasicPayment || canReverseInstallment || canViewPurchase
    || (Boolean(recurrenceOccurrence) && Boolean(onUpdateOccurrence || onCancelOccurrence))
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

  async function handleBasicPaymentReversal() {
    if (!onReverseOperationPayment || reverseOperationSubmitting) return
    setReverseOperationSubmitting(true)
    setReverseOperationError('')
    try {
      await onReverseOperationPayment(operation.id)
      setReverseOperationOpen(false)
    } catch (error) {
      setReverseOperationError(error instanceof Error ? error.message : 'Não foi possível reverter o movimento.')
    } finally {
      setReverseOperationSubmitting(false)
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

  function closeMenu() {
    setMenuAnchorEl(null)
  }

  function editOperation() {
    closeMenu()
    onClose()
    onEditOperation(operation)
  }

  async function savePlannedDate() {
    if (!onChangePlannedDate || !plannedDateValue || plannedDateSaving) return
    setPlannedDateSaving(true)
    setPlannedDateError('')
    try {
      await onChangePlannedDate(operation, plannedDateValue)
      setPlannedDateOpen(false)
    } catch (error) {
      setPlannedDateError(error instanceof Error ? error.message : 'Não foi possível alterar a data prevista.')
    } finally {
      setPlannedDateSaving(false)
    }
  }

  return <ResponsiveFormContainer
    open
    title={isPurchaseRefund ? 'Devolução de compra' : movementName(operation) || typeName}
    description={undefined}
    headerActions={<div className="movement-details-toolbar-actions">
      {hasMenuActions ? <>
        <IconButton
          aria-label="Mais ações do movimento"
          aria-haspopup="menu"
          aria-expanded={Boolean(menuAnchorEl)}
          onClick={(event) => setMenuAnchorEl(event.currentTarget)}
          size="small"
          sx={{ width: 38, height: 38, border: 1, borderColor: menuAnchorEl ? 'divider' : 'transparent', borderRadius: 2, color: 'text.secondary' }}
        >
          <AppIcon name="more" size={20} />
        </IconButton>
        <Menu
          anchorEl={menuAnchorEl}
          open={Boolean(menuAnchorEl)}
          onClose={closeMenu}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          slotProps={{ paper: { sx: { minWidth: 220, borderRadius: 2.5, py: 0.5, boxShadow: '0 8px 28px rgba(16,24,40,.16)' } } }}
        >
          {canEdit ? <MenuItem onClick={editOperation}>
            <ListItemIcon><AppIcon name="edit" size={18} /></ListItemIcon>
            <ListItemText primary="Editar" />
          </MenuItem> : null}
          {canDuplicate ? <MenuItem onClick={() => { closeMenu(); onDuplicateOperation?.(operation); onClose() }}>
            <ListItemIcon><AppIcon name="copy" size={18} /></ListItemIcon>
            <ListItemText primary="Duplicar" />
          </MenuItem> : null}
          {canChangePlannedDate ? <MenuItem onClick={() => { setPlannedDateValue(operation.planned_at?.slice(0, 10) ?? ''); setPlannedDateError(''); setPlannedDateOpen(true); closeMenu() }}>
            <ListItemIcon><AppIcon name="calendar" size={18} /></ListItemIcon>
            <ListItemText primary="Alterar data prevista" />
          </MenuItem> : null}
          {canReverseBasicPayment ? <MenuItem onClick={() => { setReverseOperationError(''); setReverseOperationOpen(true); closeMenu() }}>
            <ListItemIcon><AppIcon name="undo" size={18} color="var(--orbe-danger)" /></ListItemIcon>
            <ListItemText primary={isIncome ? 'Reverter recebimento' : 'Reverter pagamento'} />
          </MenuItem> : null}
          {canReverseInstallment ? <MenuItem onClick={() => { setInstallmentError(''); setReverseInstallmentOpen(true); closeMenu() }}>
            <ListItemIcon><AppIcon name="undo" size={18} color="var(--orbe-danger)" /></ListItemIcon>
            <ListItemText primary="Reverter pagamento" />
          </MenuItem> : null}
          {canViewPurchase ? <MenuItem onClick={() => { closeMenu(); onViewPurchase?.(selectedAllocation!.invoice!.card_id, selectedAllocation!.invoice_id, operation.id) }}>
            <ListItemIcon><AppIcon name="creditCard" size={18} /></ListItemIcon>
            <ListItemText primary="Ver compra" />
          </MenuItem> : null}
          {recurrenceOccurrence && recurrenceOccurrence.state === 'PENDING' ? <>
            {onUpdateOccurrence ? <>
              <MenuItem onClick={() => { setRecurrenceEditMode('single'); closeMenu() }}>
                <ListItemIcon><AppIcon name="edit" size={18} /></ListItemIcon>
                <ListItemText primary="Editar esta ocorrência" />
              </MenuItem>
              <MenuItem onClick={() => { setRecurrenceEditMode('following'); closeMenu() }}>
                <ListItemIcon><AppIcon name="copy" size={18} /></ListItemIcon>
                <ListItemText primary="Editar esta e as seguintes" />
              </MenuItem>
            </> : null}
            {onCancelOccurrence ? <>
              <Divider />
              <MenuItem onClick={() => { setRecurrenceCancelMode('single'); closeMenu() }}>
                <ListItemIcon><AppIcon name="trash" size={18} color="var(--orbe-danger)" /></ListItemIcon>
                <ListItemText primary="Cancelar ocorrência" />
              </MenuItem>
              <MenuItem onClick={() => { setRecurrenceCancelMode('following'); closeMenu() }}>
                <ListItemIcon><AppIcon name="trash" size={18} color="var(--orbe-danger)" /></ListItemIcon>
                <ListItemText primary="Cancelar esta e as seguintes" />
              </MenuItem>
            </> : null}
          </> : null}

        </Menu>
      </> : null}
    </div>}
    onClose={onClose}
    dirty={confirmationDirty}
    submitting={submitting}
  >
    <Box className="movement-details-content" sx={{ display: 'flex', flexDirection: 'column', gap: 2.25, minWidth: 0, p: { xs: 2, sm: 2.5 } }}>
      {isBasicMovement ? (
        <Stack spacing={2.25}>
          <Stack spacing={1.35}>
            <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <Chip
                size="small"
                label={operationStateName(operation)}
                sx={{
                  height: 25,
                  borderRadius: 1.5,
                  bgcolor: operation.state === 'PENDING' ? 'rgba(217,154,32,.14)' : operation.state === 'REALIZED' ? 'rgba(22,128,91,.12)' : 'action.hover',
                  color: operation.state === 'PENDING' ? '#946200' : operation.state === 'REALIZED' ? '#16805b' : 'text.secondary',
                  fontWeight: 650,
                  '& .MuiChip-label': { px: 1.1 },
                }}
              />
              <Chip
                size="small"
                icon={<AppIcon name={isIncome ? 'income' : 'expense'} size={15} color={isIncome ? '#16805b' : '#c2415d'} />}
                label={isIncome ? 'Ganho' : 'Despesa'}
                sx={{
                  height: 25,
                  borderRadius: 1.5,
                  bgcolor: isIncome ? 'rgba(22,128,91,.12)' : 'rgba(194,65,93,.10)',
                  color: isIncome ? '#16805b' : '#b42345',
                  fontWeight: 650,
                  '& .MuiChip-label': { px: 1 },
                  '& .MuiChip-icon': { ml: 0.8 },
                }}
              />
            </Stack>
            <Box sx={{ pt: 0.35 }}>
              <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: 12 }}>
                {isIncome ? operation.state === 'PENDING' ? 'Valor a receber' : 'Valor recebido' : operation.state === 'PENDING' ? 'Valor a pagar' : 'Valor da despesa'}
              </Typography>
              <Typography sx={{ mt: 0.25, fontSize: { xs: 32, sm: 34 }, lineHeight: 1.15, letterSpacing: '-.035em', fontWeight: 650, fontVariantNumeric: 'tabular-nums' }}>
                {formatCurrency(operation.amount, symbol)}
              </Typography>
              {operation.state === 'PENDING' ? (
                <Typography variant="body2" sx={{ mt: 0.65, color: 'text.secondary', fontSize: 12.5 }}>
                  Previsto para {formatDateNumeric(operation.planned_at ?? operationDate(operation))}, {relativeDateLabel(operation.planned_at ?? operationDate(operation))}
                </Typography>
              ) : null}
            </Box>
          </Stack>

          <Stack divider={<Divider flexItem />} sx={{ borderTop: 1, borderBottom: 1, borderColor: 'divider' }}>
            <DetailFieldRow label="Descrição" value={movementName(operation) || typeName} />
            <DetailFieldRow label="Categoria" value={operation.category?.name ?? 'Sem categoria disponível'} />
            <DetailFieldRow label={dateLabel} value={formatDateNumeric(operationDate(operation))} />
            {accountName(operation) ? <DetailFieldRow label="Conta" value={accountName(operation) ?? ''} /> : null}
            {operation.planned_account?.name ? <DetailFieldRow label="Conta prevista" value={operation.planned_account.name} /> : null}
          </Stack>

          {canConfirm && !confirmationOpen ? (
            <Stack spacing={1.4}>
              <Typography variant="body2" sx={{ color: 'text.secondary', textAlign: 'center', fontSize: 12.5 }}>
                {isIncome ? 'Este rendimento ainda não foi recebido.' : 'Esta despesa ainda não foi paga.'}
              </Typography>
              <Button
                fullWidth
                variant="contained"
                onClick={() => setConfirmationOpen(true)}
                disabled={submitting}
                sx={{ minHeight: 50, borderRadius: 2.5, textTransform: 'none', fontWeight: 700 }}
              >
                {primaryActionLabel}
              </Button>
            </Stack>
          ) : null}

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

        </Stack>
      ) : isAccountInstallment && installment ? (
        <Stack spacing={2.25}>
          <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
            <Chip
              size="small"
              label={installment.state === 'PAID' ? 'Paga' : 'Pendente'}
              sx={{
                height: 25,
                borderRadius: 1.5,
                bgcolor: installment.state === 'PAID' ? 'rgba(22,128,91,.12)' : 'rgba(217,154,32,.14)',
                color: installment.state === 'PAID' ? '#16805b' : '#946200',
                fontWeight: 650,
                '& .MuiChip-label': { px: 1.1 },
              }}
            />
            <Chip
              size="small"
              label={`Prestação ${installment.sequence}/${installment.plan?.installments_count ?? '—'}`}
              sx={{ height: 25, borderRadius: 1.5, bgcolor: 'action.hover', color: 'text.secondary', fontWeight: 600 }}
            />
          </Stack>

          <Box>
            <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: 12 }}>Valor da prestação</Typography>
            <Typography sx={{ mt: 0.2, fontSize: { xs: 32, sm: 34 }, lineHeight: 1.15, letterSpacing: '-.035em', fontWeight: 650, fontVariantNumeric: 'tabular-nums' }}>
              {formatCurrency(installment.amount, symbol)}
            </Typography>
            <Typography variant="body2" sx={{ mt: 0.6, color: 'text.secondary', fontSize: 12.5 }}>
              Vencimento: {formatDate(installment.due_at)}
            </Typography>
          </Box>

          <Paper variant="outlined" sx={{ borderRadius: 2.5, p: 1.5, boxShadow: 'none' }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 750, mb: 0.6 }}>Resumo do plano</Typography>
            <Stack divider={<Divider flexItem />}>
              <DetailFieldRow label="Despesa" value={movementName(operation) || 'Despesa parcelada'} />
              <DetailFieldRow label="Categoria" value={operation.category?.name ?? 'Sem categoria disponível'} />
              <DetailFieldRow label="Total do plano" value={formatCurrency(installment.plan.total_amount, symbol)} />
              <DetailFieldRow label="Data da despesa" value={formatDate(installment.plan.incurred_at)} />
              <DetailFieldRow label="Já pago" value={planLoading ? 'A carregar…' : formatCurrency(centsToAmount(paidPlanAmountCents), symbol)} />
              <DetailFieldRow label="Por pagar" value={planLoading ? 'A carregar…' : formatCurrency(centsToAmount(pendingPlanAmountCents), symbol)} />
              <DetailFieldRow label="Prestações em falta" value={planLoading ? 'A carregar…' : String(pendingPlanCount)} />
            </Stack>
          </Paper>

          {installmentError ? <Alert severity="error">{installmentError}</Alert> : null}
          {editPlanError && !editPlanOpen ? <Alert severity="error">{editPlanError}</Alert> : null}

          {canPayInstallment && !editPlanOpen ? (
            <Button fullWidth variant="contained" onClick={() => setInstallmentPaymentOpen(true)} sx={{ minHeight: 50, borderRadius: 2.5, textTransform: 'none', fontWeight: 700 }}>
              Pagar prestação
            </Button>
          ) : null}

          {installment.plan.state === 'ACTIVE' && onUpdateInstallmentPlan && !editPlanOpen ? (
            <Button fullWidth variant="outlined" onClick={() => { setEditPlanError(''); setEditPlanOpen(true) }} disabled={planLoading || planInstallments.length === 0} sx={{ minHeight: 46, borderRadius: 2.5, textTransform: 'none', fontWeight: 650 }}>
              Alterar prestações futuras
            </Button>
          ) : null}

          {editPlanOpen ? (
            <Box component="form" onSubmit={(event) => void handlePlanUpdate(event)} sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 750 }}>Reorganizar prestações futuras</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ fontSize: 12.5 }}>
                A quantidade mantém-se. Prestações pagas e vencidas não são alteradas.
              </Typography>
              <TextField
                fullWidth
                label="Novo total das prestações futuras"
                value={editRemainingAmount}
                onChange={(event) => setEditRemainingAmount(event.target.value)}
                slotProps={{ htmlInput: { inputMode: 'decimal' } }}
                disabled={editPlanSubmitting}
              />
              <TextField
                fullWidth
                type="date"
                label="Vencimento da próxima prestação"
                value={editNextDueAt}
                onChange={(event) => setEditNextDueAt(event.target.value)}
                slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: currentDateKey() } }}
                disabled={editPlanSubmitting}
              />
              {(() => {
                const remainingCents = remainingPreviewCents
                const future = futurePlanInstallments
                const fixedCents = planInstallments
                  .filter((item) => !future.some((futureItem) => futureItem.id === item.id))
                  .reduce((total, item) => total + (amountToCents(item.amount) ?? 0n), 0n)
                const preview = remainingCents !== null && future.length > 0 && remainingCents >= BigInt(future.length)
                  ? Array.from({ length: future.length }, (_, index) => {
                    const base = remainingCents / BigInt(future.length)
                    const remainder = remainingCents % BigInt(future.length)
                    return base + (BigInt(index) < remainder ? 1n : 0n)
                  })
                  : []
                const anchorDay = editNextDueAt === currentFirstFutureDueAt
                  ? installment.plan?.due_day ?? Number(installment.plan?.first_due_at.slice(8, 10))
                  : Number(editNextDueAt.slice(8, 10))
                const dates = editNextDueAt ? monthlyDates(editNextDueAt, future.length, anchorDay) : []
                return (
                  <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2 }}>
                    <Stack spacing={0.75}>
                      <DetailFieldRow label="Prestações futuras" value={String(future.length)} />
                      <DetailFieldRow label="Total futuro atual" value={formatCurrency(centsToAmount(currentFutureAmountCents), symbol)} />
                      <DetailFieldRow label="Novo total futuro" value={formatCurrency(centsToAmount(remainingCents ?? 0n), symbol)} />
                      <DetailFieldRow label="Novo total do plano" value={formatCurrency(centsToAmount(fixedCents + (remainingCents ?? 0n)), symbol)} />
                      {preview.map((value, index) => (
                        <Typography key={future[index].id} variant="caption" color="text.secondary">
                          Prestação {future[index].sequence}: {formatCurrency(future[index].amount, symbol)} → {formatCurrency(centsToAmount(value), symbol)} · {formatDate(future[index].due_at)} → {formatDate(dates[index])}
                        </Typography>
                      ))}
                      {!preview.length ? <Typography variant="caption" color="text.secondary">O valor restante deve cobrir pelo menos 0,01 € por prestação futura.</Typography> : null}
                    </Stack>
                  </Paper>
                )
              })()}
              {editPlanError ? <Alert severity="error">{editPlanError}</Alert> : null}
              <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
                <Button variant="outlined" onClick={() => setEditPlanOpen(false)} disabled={editPlanSubmitting}>Cancelar</Button>
                <Button type="submit" variant="contained" disabled={planLoading || editPlanSubmitting || !canPreviewPlanUpdate}>
                  {editPlanSubmitting ? 'A guardar…' : 'Guardar plano'}
                </Button>
              </Stack>
            </Box>
          ) : null}
        </Stack>
      ) : isPurchase ? (
        <Stack spacing={2}>
          <Stack direction="row" spacing={0.8} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
            <Chip
              size="small"
              icon={<AppIcon name="creditCard" size={15} />}
              label="Cartão"
              sx={{ height: 25, borderRadius: 1.5, bgcolor: 'action.hover', color: 'text.primary', fontWeight: 650, '& .MuiChip-label': { px: 1 }, '& .MuiChip-icon': { ml: 0.8 } }}
            />

          </Stack>
          <Box>
            <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: 12 }}>
              {allocations.length > 1 ? 'Prestação atual' : 'Valor da compra'}
            </Typography>
            <Typography sx={{ mt: 0.2, fontSize: { xs: 32, sm: 34 }, lineHeight: 1.15, letterSpacing: '-.035em', fontWeight: 650, fontVariantNumeric: 'tabular-nums' }}>
              {formatCurrency(selectedAllocation?.adjusted_amount ?? selectedAllocation?.amount ?? operation.amount, symbol)}
            </Typography>
          </Box>

          {refundedAmount > 0 ? (
            <Paper
              variant="outlined"
              sx={{
                p: 1.6,
                borderRadius: 2.5,
                borderColor: 'success.light',
                bgcolor: 'rgba(22,128,91,.045)',
                boxShadow: 'none',
              }}
            >
              <Stack spacing={1.1}>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
                  <Typography variant="body2" sx={{ fontWeight: 750 }}>Impacto da devolução</Typography>
                  <Typography variant="body2" sx={{ color: '#16805b', fontWeight: 750, fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}>
                    {formatCurrency(refundedAmount.toFixed(2), symbol)} devolvidos
                  </Typography>
                </Stack>
                <Divider sx={{ borderColor: 'success.light' }} />
                <Typography variant="body2" sx={{ color: 'text.primary', fontSize: 13, lineHeight: 1.5 }}>
                  {refundImpactSummary}
                </Typography>
              </Stack>
            </Paper>
          ) : null}

          <Paper variant="outlined" sx={{ borderRadius: 2.5, overflow: 'hidden', boxShadow: 'none' }}>
            <Stack direction="row" spacing={1} sx={{ px: 1.5, py: 1.25, bgcolor: 'action.hover', alignItems: 'center', justifyContent: 'space-between' }}>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>Plano de pagamento</Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 650, textAlign: 'right' }}>
                {selectedAllocation?.invoice?.card?.name ?? 'Cartão'}
              </Typography>
            </Stack>
            <Divider />
            <Stack direction="row" spacing={1.5} sx={{ px: 1.5, py: 1.5, alignItems: 'center', justifyContent: 'space-between' }}>
              <Typography variant="body2" sx={{ color: 'text.secondary', fontSize: 12.5 }}>Plano atual</Typography>
              <Box sx={{ minWidth: 0, textAlign: 'right' }}>
                <Typography variant="body2" sx={{ fontWeight: 700, fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>{currentPlanLabel}</Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(centsToAmount(currentPlanTotalCents), symbol)} no total</Typography>
              </Box>
            </Stack>
          </Paper>

          <Stack divider={<Divider flexItem />} sx={{ borderTop: 1, borderBottom: 1, borderColor: 'divider' }}>
            <DetailFieldRow label="Categoria" value={operation.category?.name ?? 'Sem categoria disponível'} />
            <DetailFieldRow label="Data efetiva" value={formatDateNumeric(operationDate(operation))} />
          </Stack>

          {selectedAllocation?.invoice && onViewPurchase ? (
            <Button
              fullWidth
              variant="outlined"
              endIcon={<AppIcon name="chevronRight" size={17} />}
              onClick={() => onViewPurchase(selectedAllocation.invoice!.card_id, selectedAllocation.invoice_id, operation.id)}
              sx={{ minHeight: 48, borderRadius: 2.5, textTransform: 'none', fontWeight: 650 }}
            >
              Ver compra
            </Button>
          ) : null}
        </Stack>
      ) : (
        <div className="movement-details-legacy">
          
      <section className={`movement-details-panel${isPurchase && refundedAmount > 0 ? ' movement-details-panel-refunded-purchase' : ''}`}>
        <div className="movement-details-overview">
          <div className="movement-details-amount">
            <span>{isPurchaseRefund ? 'Valor devolvido' : isPurchaseCredit ? 'Valor do crédito' : isPurchase ? 'Valor da prestação' : operation.installment ? 'Valor da prestação' : isTransfer ? 'Valor transferido' : isIncome ? (operation.state === 'PENDING' ? 'Valor a receber' : operation.state === 'PARTIAL' ? 'Valor do rendimento' : 'Valor recebido') : 'Valor da despesa'}</span>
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
          <p>{planAdjustmentAction === 'REDUCED'
            ? 'As prestações futuras foram reduzidas.'
            : planAdjustmentAction === 'CANCELLED'
              ? 'As prestações futuras foram canceladas.'
              : planAdjustmentAction === 'KEEP'
                ? 'O plano de pagamento foi mantido.'
                : 'Devolução registada.'}</p>
        </section> : null}<section className="movement-details-purchase-plan" aria-label="Plano de pagamento">
          <header className="movement-details-purchase-plan-header">
            <h3>Plano de pagamento</h3>
            <span className="movement-details-purchase-card">{selectedAllocation?.invoice?.card?.name ?? 'Cartão'}</span>
          </header>
          <div className="movement-details-purchase-plan-summary" aria-label="Plano vigente">
            <strong>{currentPlanLabel}</strong>
            <span>{formatCurrency(updatedPurchaseTotal, symbol)} no total</span>
          </div>
        </section>
        <section className="movement-details-purchase-meta" aria-label="Contexto da compra">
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

        {installment && !installment.plan ? <Alert severity="info">Esta prestação não tem um plano associado disponível para gerir o pagamento.</Alert> : null}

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
      )}

      <Dialog open={installmentPaymentOpen} onClose={() => { if (!installmentSubmitting) setInstallmentPaymentOpen(false) }} fullWidth maxWidth="xs">
        <Box component="form" onSubmit={(event) => void handleInstallmentPayment(event)}>
          <DialogTitle>Pagar prestação</DialogTitle>
          <DialogContent>
            <Stack spacing={1.5} sx={{ pt: 1 }}>
              <Typography variant="body2" color="text.secondary">
                {installment ? `Prestação ${installment.sequence} · ${formatCurrency(installment.amount, symbol)}` : 'Confirma o pagamento desta prestação.'}
              </Typography>
              <TextField
                select
                fullWidth
                required
                label="Conta utilizada no pagamento"
                value={installmentAccount}
                onChange={(event) => setInstallmentAccount(event.target.value)}
                disabled={installmentSubmitting}
              >
                {activeAccounts.map((account) => <MenuItem key={account.value} value={account.value}>{account.label}</MenuItem>)}
              </TextField>
              <TextField
                fullWidth
                required
                type="date"
                label="Data efetiva do pagamento"
                value={installmentPaidAt}
                onChange={(event) => setInstallmentPaidAt(event.target.value)}
                slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: installment?.plan?.incurred_at?.slice(0, 10), max: currentDateKey() } }}
                disabled={installmentSubmitting}
              />
              {installmentError ? <Alert severity="error">{installmentError}</Alert> : null}
              {activeAccounts.length === 0 ? <Alert severity="warning">Não existem contas ativas para registar o pagamento.</Alert> : null}
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={() => setInstallmentPaymentOpen(false)} disabled={installmentSubmitting}>Cancelar</Button>
            <Button type="submit" variant="contained" disabled={installmentSubmitting || !installmentAccount || !installmentPaidAt}>
              {installmentSubmitting ? 'A registar…' : 'Confirmar pagamento'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
      <Dialog open={reverseInstallmentOpen} onClose={() => { if (!installmentSubmitting) setReverseInstallmentOpen(false) }} fullWidth maxWidth="xs">
        <DialogTitle>Reverter pagamento?</DialogTitle>
        <DialogContent>
          <Stack spacing={1.5} sx={{ pt: 1 }}>
            <Typography variant="body2" color="text.secondary">
              O pagamento será invalidado, esta prestação voltará a ficar pendente e o lançamento original será preservado no histórico.
            </Typography>
            {installmentError ? <Alert severity="error">{installmentError}</Alert> : null}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setReverseInstallmentOpen(false)} disabled={installmentSubmitting}>Cancelar</Button>
          <Button variant="contained" color="error" onClick={() => void handleInstallmentReversal()} disabled={installmentSubmitting}>
            {installmentSubmitting ? 'A reverter…' : 'Reverter pagamento'}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={reverseOperationOpen} onClose={() => { if (!reverseOperationSubmitting) setReverseOperationOpen(false) }} fullWidth maxWidth="xs">
        <DialogTitle>{isIncome ? 'Reverter recebimento?' : 'Reverter pagamento?'}</DialogTitle>
        <DialogContent>
          <Stack spacing={1.5} sx={{ pt: 1 }}>
            <Typography variant="body2" color="text.secondary">
              O efeito financeiro será invalidado e o movimento regressará a Pendente. O registo original e o lançamento ficam preservados no histórico.
            </Typography>
            {reverseOperationError ? <Alert severity="error">{reverseOperationError}</Alert> : null}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setReverseOperationOpen(false)} disabled={reverseOperationSubmitting}>Cancelar</Button>
          <Button variant="contained" color="error" onClick={() => void handleBasicPaymentReversal()} disabled={reverseOperationSubmitting}>
            {reverseOperationSubmitting ? 'A reverter…' : isIncome ? 'Reverter recebimento' : 'Reverter pagamento'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={plannedDateOpen} onClose={() => { if (!plannedDateSaving) setPlannedDateOpen(false) }} fullWidth maxWidth="xs">
        <DialogTitle>Alterar data prevista</DialogTitle>
        <DialogContent>
          <Stack spacing={1.5} sx={{ pt: 1 }}>
            <Typography variant="body2" color="text.secondary">Escolhe a nova data para este movimento pendente.</Typography>
            <TextField
              fullWidth
              type="date"
              label="Data prevista"
              value={plannedDateValue}
              onChange={(event) => setPlannedDateValue(event.target.value)}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: currentDateKey() } }}
              disabled={plannedDateSaving}
            />
            {plannedDateError ? <Alert severity="error">{plannedDateError}</Alert> : null}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setPlannedDateOpen(false)} disabled={plannedDateSaving}>Cancelar</Button>
          <Button variant="contained" onClick={() => void savePlannedDate()} disabled={plannedDateSaving || !plannedDateValue}>Guardar</Button>
        </DialogActions>
      </Dialog>
    </Box>
  </ResponsiveFormContainer>
}
