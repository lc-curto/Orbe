import { PageHeader } from '../../../shared/components/PageHeader'
import { CardRegistrationForm } from '../components/CardRegistrationForm'
import { CardOpeningBalanceForm } from '../components/CardOpeningBalanceForm'
import { CardOpeningBalanceReconstructionForm } from '../components/CardOpeningBalanceReconstructionForm'
import { useEffect, useRef, useState } from 'react'
import type { Account, Card, CardInvoice, Operation, PurchaseInstallment } from '../../../api/types'
import { fetchCardInvoicePayments, fetchInvoices, fetchOperationsPage, fetchPurchaseInstallments, payCardInvoice, reverseCardInvoicePayment, updateOpeningBalanceReconstruction, cancelOpeningBalanceReconstruction, type CardInvoicePayment, type PurchaseRefundInput } from '../../../api/finance'
import { formatCurrency } from '../../currency/formatCurrency'
import { useCurrency } from '../../currency/useCurrency'
import type { CurrencySymbol } from '../../currency/types'
import { MovementRow } from '../../movements/components/MovementRow'
import { purchaseInstallmentDateFromIndex } from '../../movements/utils'

type Props = {
  cards: Card[]
  accounts: Account[]
  loading: boolean
  error: string | null
  onNavigateToMovements?: () => void
  onPaymentComplete?: () => void
  onCancelPurchase?: (purchaseId: number, idempotencyKey: string) => Promise<void>
  onRefundPurchase?: (purchaseId: number, input: PurchaseRefundInput) => Promise<void>
  onCancelRefund?: (refundId: number) => Promise<void>
  onViewOperation?: (operation: Operation) => void
  initialPurchaseNavigation?: { cardId: number; invoiceId: number; purchaseId: number } | null
  onPurchaseNavigationHandled?: () => void
  registrationOpen?: boolean
  onRegistrationClose?: () => void
  onListViewChange?: (isListView: boolean) => void
}

type CardFilter = 'ACTIVE' | 'CLOSED'

function todayLocalDate(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function money(value: string | number, symbol: CurrencySymbol = '€'): string {
  return formatCurrency(value, symbol)
}

function formatReconstructionAmountInput(value: string | number): string {
  const normalized = String(value).trim().replace(',', '.')
  const [whole, fraction = ''] = normalized.split('.')
  const significantFraction = fraction.replace(/0+$/, '')
  const displayFraction = significantFraction.length > 2
    ? significantFraction
    : significantFraction.padEnd(2, '0')

  return whole + ',' + displayFraction
}

function normalizeReconstructionAmount(value: string): string | null {
  const normalized = value.trim().replace(',', '.')
  return /^\d{1,15}(?:\.\d{1,2})?$/.test(normalized) ? normalized : null
}

function isPositiveReconstructionAmount(value: string): boolean {
  const normalized = normalizeReconstructionAmount(value)
  return normalized !== null && /[1-9]/.test(normalized)
}

function reconstructionAmountCents(value: string | number): bigint | null {
  const normalized = String(value).trim().replace(',', '.')
  const match = /^(\d{1,15})(?:\.(\d{1,2}))?$/.exec(normalized)
  if (!match) return null
  return BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0'))
}

function reconstructionAmountFromCents(value: bigint): string {
  return (value / 100n).toString() + '.' + (value % 100n).toString().padStart(2, '0')
}

function formatReconstructionCents(value: bigint): string {
  return reconstructionAmountFromCents(value).replace('.', ',') + ' €'
}

function date(value: string): string {
  if (!value) return '—'
  const parsed = new Date(value.length === 10 ? `${value}T00:00:00` : value)
  return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'short' }).format(parsed)
}

function invoiceActivityDayLabel(value: string): string {
  if (!value || value === 'sem-data') return 'Data não disponível'
  const parsed = new Date(`${value}T00:00:00`)
  return Number.isNaN(parsed.getTime())
    ? value
    : new Intl.DateTimeFormat('pt-PT', { day: '2-digit', month: 'long', year: 'numeric' }).format(parsed)
}

function invoiceMonth(value: string): string {
  if (!value) return 'Fatura'
  const parsed = new Date(value.length === 10 ? `${value}T00:00:00` : value)
  if (Number.isNaN(parsed.getTime())) return 'Fatura'
  return new Intl.DateTimeFormat('pt-PT', { month: 'long', year: 'numeric' }).format(parsed)
}

function invoiceState(invoice: CardInvoice): string {
  const state = invoice.cycle_state.toUpperCase()
  if (state.includes('CANCEL')) return 'Cancelada'
  if (state.includes('CLOSED') || state.includes('FECH') || state.includes('PAID') || state.includes('PAGA')) return 'Fechada'
  if (state.includes('PLANNED') || state.includes('FORECAST') || state.includes('PREV')) return 'Previsão'
  return 'Aberta'
}

function invoicePaymentStatus(invoice: CardInvoice): string {
  const cycle = invoiceKind(invoice)
  const open = Number(invoice.summary.open_amount)
  const paid = Number(invoice.summary.paid_amount)
  const obligation = Number(invoice.summary.obligation_amount)
  if (cycle === 'Cancelada') return 'Cancelada'
  if (cycle === 'Previsão') return 'Prevista'
  if (open < 0) return 'Crédito disponível'
  if (cycle === 'Fechada') {
    if (open <= 0 && obligation > 0) return 'Paga'
    if (paid > 0) return 'Parcialmente paga'
    return 'Por pagar'
  }
  if (open <= 0 && obligation > 0) return 'Antecipada'
  if (paid > 0) return 'Antecipada parcialmente'
  return 'Sem antecipação'
}

function invoiceKind(invoice: CardInvoice): string {
  const state = invoiceState(invoice)
  if (state !== 'Aberta') return state
  const periodStart = new Date(invoice.period_start.length === 10 ? `${invoice.period_start}T00:00:00` : invoice.period_start)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return !Number.isNaN(periodStart.getTime()) && periodStart > today ? 'Previsão' : 'Aberta'
}

function invoicePaymentAction(invoice: CardInvoice): string | null {
  if (Number(invoice.summary.open_amount) <= 0) return null
  const state = invoiceKind(invoice)
  if (state === 'Fechada') return 'Pagar fatura'
  if (state === 'Aberta') return 'Adiantar pagamento'
  return null
}

function CardIcon() {
  return <span className="accounts-row-icon cards-row-icon" aria-hidden="true">▣</span>
}

export function CardsPage({ cards, accounts, loading, error, onPaymentComplete, onCancelPurchase, onRefundPurchase, onCancelRefund, onViewOperation, initialPurchaseNavigation, onPurchaseNavigationHandled, registrationOpen = false, onRegistrationClose, onListViewChange }: Props) {
  const { symbol } = useCurrency()
  const [filter, setFilter] = useState<CardFilter>('ACTIVE')
  const [selectedCardId, setSelectedCardId] = useState<number | null>(null)
  useEffect(() => {
    const page = pageRef.current
    if (page && page.getClientRects().length > 0) onListViewChange?.(selectedCardId === null)
  }, [selectedCardId, onListViewChange])
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<number | null>(null)
  const [selectedPurchaseId, setSelectedPurchaseId] = useState<number | null>(null)
  const [paymentModalOpen, setPaymentModalOpen] = useState(false)
  const [editingOpeningReconstruction, setEditingOpeningReconstruction] = useState<{ id: number; description: string; current_amount: string; initialDescription: string; initialAmount: string; purchase_amount: string; current_installment_number: number; installments_count: number; can_edit_future_schedule: boolean; schedule: Array<{ number: number; amount: string }>; initialSchedule: Array<{ number: number; amount: string }> } | null>(null)
  const [openingReconstructionSaving, setOpeningReconstructionSaving] = useState(false)
  const [openingReconstructionError, setOpeningReconstructionError] = useState('')
  useEffect(() => {
    if (!initialPurchaseNavigation) return
    const targetCard = cards.find((card) => card.id === initialPurchaseNavigation.cardId)
    const targetInvoice = targetCard?.invoices?.find((invoice) => invoice.id === initialPurchaseNavigation.invoiceId)
    if (!targetCard || !targetInvoice) return
    setFilter(targetCard.status === 'ACTIVE' ? 'ACTIVE' : 'CLOSED')
    setSelectedCardId(targetCard.id)
    setSelectedInvoiceId(targetInvoice.id)
    setSelectedPurchaseId(initialPurchaseNavigation.purchaseId)
    setExpandedCardId(null)
    onPurchaseNavigationHandled?.()
  }, [initialPurchaseNavigation, cards, onPurchaseNavigationHandled])
  const [paymentMode, setPaymentMode] = useState<'full' | 'partial'>('full')
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentAccountId, setPaymentAccountId] = useState('')
  const [paymentDate, setPaymentDate] = useState(() => todayLocalDate())
  const [paymentStep, setPaymentStep] = useState<'form' | 'review'>('form')
  const [paymentSaving, setPaymentSaving] = useState(false)
  const [paymentError, setPaymentError] = useState('')
  const [paymentHistory, setPaymentHistory] = useState<{ invoiceId: number | null; items: CardInvoicePayment[]; loading: boolean; error: string }>({ invoiceId: null, items: [], loading: false, error: '' })
  const [invoiceInstallments, setInvoiceInstallments] = useState<{ invoiceId: number | null; items: PurchaseInstallment[]; page: number; lastPage: number; loading: boolean; error: string }>({ invoiceId: null, items: [], page: 0, lastPage: 1, loading: false, error: '' })
  const [invoiceRefunds, setInvoiceRefunds] = useState<{ invoiceId: number | null; items: Operation[]; loading: boolean; error: string }>({ invoiceId: null, items: [], loading: false, error: '' })
  const [invoiceSummaryOverride, setInvoiceSummaryOverride] = useState<{ invoiceId: number; summary: CardInvoice['summary'] } | null>(null)
  const [reversingPaymentId, setReversingPaymentId] = useState<number | null>(null)
  const [reversalPayment, setReversalPayment] = useState<{ id: number; amount: number; paidAt: string | null; account: string | null } | null>(null)
  const [reversalError, setReversalError] = useState('')
  const [expandedPaymentHistoryInvoiceId, setExpandedPaymentHistoryInvoiceId] = useState<number | null>(null)
  const reversalCancelRef = useRef<HTMLButtonElement | null>(null)
  const reversalTriggerRef = useRef<HTMLButtonElement | null>(null)
  const [openMenuId, setOpenMenuId] = useState<number | null>(null)
  const [openPaymentMenuId, setOpenPaymentMenuId] = useState<number | null>(null)
  const [expandedCardId, setExpandedCardId] = useState<number | null>(null)
  const [editingCard, setEditingCard] = useState<Card | null>(null)
  const [editingOpeningBalanceCard, setEditingOpeningBalanceCard] = useState<Card | null>(null)
  const [reconstructionTarget, setReconstructionTarget] = useState<{ card: Card; invoice: CardInvoice } | null>(null)
  const expandedCardRef = useRef<HTMLElement | null>(null)
  const carouselRef = useRef<HTMLDivElement | null>(null)
  const pageRef = useRef<HTMLElement | null>(null)
  const userScrollingRef = useRef(false)
  const scrollTimerRef = useRef<number | null>(null)

  useEffect(() => {
    if (expandedCardId === null) return
    const handleOutsidePointer = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (expandedCardRef.current?.contains(target)) return
      setExpandedCardId(null)
    }
    document.addEventListener('pointerdown', handleOutsidePointer, true)
    return () => document.removeEventListener('pointerdown', handleOutsidePointer, true)
  }, [expandedCardId])

  const activeCards = cards.filter((card) => card.status === 'ACTIVE')
  const closedCards = cards.filter((card) => card.status !== 'ACTIVE')
  const visibleCards = filter === 'ACTIVE' ? activeCards : closedCards
  const selectedCard = cards.find((card) => card.id === selectedCardId) ?? null
  const selectedInvoiceFromCards = selectedCard?.invoices?.find((invoice) => invoice.id === selectedInvoiceId) ?? null
  const selectedInvoice = selectedInvoiceFromCards && invoiceSummaryOverride?.invoiceId === selectedInvoiceFromCards.id
    ? { ...selectedInvoiceFromCards, summary: invoiceSummaryOverride.summary }
    : selectedInvoiceFromCards
  const invoicePayments = paymentHistory.invoiceId === selectedInvoiceId ? paymentHistory.items : []
  const paymentHistoryExpanded = expandedPaymentHistoryInvoiceId === selectedInvoiceId
  const paymentsLoading = selectedInvoiceId !== null && (paymentHistory.invoiceId !== selectedInvoiceId || paymentHistory.loading)
  const paymentsError = paymentHistory.invoiceId === selectedInvoiceId ? paymentHistory.error : ''
  const paymentAction = selectedInvoice ? invoicePaymentAction(selectedInvoice) : null
  const reconstructionEditScheduleTotal = editingOpeningReconstruction
    ? editingOpeningReconstruction.schedule.reduce((total, item) => total + (reconstructionAmountCents(item.amount) ?? 0n), 0n)
    : 0n
  const reconstructionEditPurchaseTotal = editingOpeningReconstruction
    ? reconstructionAmountCents(editingOpeningReconstruction.purchase_amount)
    : null
  const reconstructionEditScheduleValid = reconstructionEditPurchaseTotal !== null
    && editingOpeningReconstruction?.schedule.every((item) => {
      const amount = reconstructionAmountCents(item.amount)
      return amount !== null && amount > 0n
    }) === true
    && reconstructionEditScheduleTotal === reconstructionEditPurchaseTotal
  async function saveOpeningReconstruction() {
    if (!editingOpeningReconstruction) return
    const amount = normalizeReconstructionAmount(editingOpeningReconstruction.current_amount)
    const plannedCurrent = editingOpeningReconstruction.schedule.find((item) => item.number === editingOpeningReconstruction?.current_installment_number)?.amount
    const amountCents = amount === null ? null : reconstructionAmountCents(amount)
    const plannedCurrentCents = plannedCurrent ? reconstructionAmountCents(plannedCurrent) : null
    const scheduleCents = editingOpeningReconstruction.schedule.map((item) => reconstructionAmountCents(item.amount))
    const purchaseCents = reconstructionAmountCents(editingOpeningReconstruction.purchase_amount)
    const scheduleValid = scheduleCents.every((value) => value !== null && value > 0n)
      && purchaseCents !== null
      && scheduleCents.reduce<bigint>((total, value) => total + (value ?? 0n), 0n) === purchaseCents
    if (!editingOpeningReconstruction.description.trim() || amount === null || amountCents === null || amountCents <= 0n
      || plannedCurrentCents === null || amountCents > plannedCurrentCents || !scheduleValid) {
      setOpeningReconstructionError('Confirma a descrição, o valor da prestação atual e um plano futuro válido. O total original da compra deve manter-se.')
      return
    }

    const scheduleChanged = editingOpeningReconstruction.schedule.some((item, index) =>
      item.amount !== editingOpeningReconstruction.initialSchedule[index]?.amount,
    )
    setOpeningReconstructionSaving(true)
    setOpeningReconstructionError('')
    try {
      const currentAmountChanged = normalizeReconstructionAmount(amount)
        !== normalizeReconstructionAmount(editingOpeningReconstruction.initialAmount)
      await updateOpeningBalanceReconstruction(editingOpeningReconstruction.id, {
        description: editingOpeningReconstruction.description.trim(),
        ...(currentAmountChanged ? { current_amount: amount } : {}),
        ...(scheduleChanged ? {
          schedule: editingOpeningReconstruction.schedule.map((item) => ({
            number: item.number,
            amount: reconstructionAmountFromCents(reconstructionAmountCents(item.amount)!),
          })),
        } : {}),
      })
      setEditingOpeningReconstruction(null)
      onPaymentComplete?.()
    } catch (cause) {
      setOpeningReconstructionError(cause instanceof Error ? cause.message : 'Não foi possível atualizar a reconstrução.')
    } finally {
      setOpeningReconstructionSaving(false)
    }
  }

  async function cancelOpeningReconstruction(id: number) {
    await cancelOpeningBalanceReconstruction(id)
    onPaymentComplete?.()
  }

  async function loadInvoiceInstallmentPage(page: number) {
    const invoiceId = selectedInvoiceId
    if (!invoiceId || invoiceInstallments.loading || page < 1 || page > invoiceInstallments.lastPage || page === invoiceInstallments.page) return
    setInvoiceInstallments((current) => ({ ...current, loading: true, error: '' }))
    try {
      const result = await fetchPurchaseInstallments({ invoiceId, purchaseOperationId: selectedPurchaseId ?? undefined, page, perPage: 25 })
      setInvoiceInstallments((current) => current.invoiceId === invoiceId ? { ...current, items: result.items, page: result.meta.current_page, lastPage: result.meta.last_page, loading: false, error: '' } : current)
    } catch (cause) {
      setInvoiceInstallments((current) => current.invoiceId === invoiceId ? { ...current, loading: false, error: cause instanceof Error ? cause.message : 'Não foi possível carregar a página de prestações.' } : current)
    }
  }

  async function refreshInvoiceRefunds(invoiceId: number) {
    try {
      const result = await fetchOperationsPage({ invoiceId, type: 'PURCHASE_REFUND', page: 1, perPage: 100 })
      setInvoiceRefunds({ invoiceId, items: result.items, loading: false, error: '' })
    } catch (cause) {
      setInvoiceRefunds((current) => current.invoiceId === invoiceId ? { ...current, loading: false, error: cause instanceof Error ? cause.message : 'Não foi possível atualizar as devoluções da fatura.' } : current)
    }
  }

  async function refreshInvoiceInstallmentsAfterPurchaseChange(invoiceId: number) {
    const requestedPage = Math.max(1, invoiceInstallments.page)
    setInvoiceInstallments((current) => ({ ...current, loading: true, error: '' }))
    try {
      let result = await fetchPurchaseInstallments({ invoiceId, purchaseOperationId: selectedPurchaseId ?? undefined, page: requestedPage, perPage: 25 })
      const validPage = Math.min(requestedPage, Math.max(1, result.meta.last_page))
      if (result.meta.current_page !== validPage) {
        result = await fetchPurchaseInstallments({ invoiceId, purchaseOperationId: selectedPurchaseId ?? undefined, page: validPage, perPage: 25 })
      }
      setInvoiceInstallments((current) => current.invoiceId === invoiceId
        ? { ...current, items: result.items, page: result.meta.current_page, lastPage: result.meta.last_page, loading: false, error: '' }
        : current)
    } catch (cause) {
      setInvoiceInstallments((current) => current.invoiceId === invoiceId
        ? { ...current, loading: false, error: cause instanceof Error ? cause.message : 'A operação foi registada, mas não foi possível atualizar os movimentos da fatura.' }
        : current)
    }
  }

  async function cancelPurchaseRefundFromInvoice(refundId: number) {
    const invoiceId = selectedInvoiceId
    if (!invoiceId || !onCancelRefund) return

    await onCancelRefund(refundId)
    const [latestInvoices] = await Promise.all([
      fetchInvoices().catch(() => null),
      refreshInvoiceInstallmentsAfterPurchaseChange(invoiceId),
      refreshInvoiceRefunds(invoiceId),
    ])
    const latestInvoice = latestInvoices?.find((invoice) => invoice.id === invoiceId)
    if (latestInvoice) setInvoiceSummaryOverride({ invoiceId, summary: latestInvoice.summary })
  }

  async function refundPurchaseFromInvoice(purchaseId: number, input: PurchaseRefundInput) {
    const invoiceId = selectedInvoiceId
    if (!invoiceId || !onRefundPurchase) return
    await onRefundPurchase(purchaseId, input)
    const [latestInvoices] = await Promise.all([
      fetchInvoices().catch(() => null),
      refreshInvoiceInstallmentsAfterPurchaseChange(invoiceId),
      refreshInvoiceRefunds(invoiceId),
    ])
    const latestInvoice = latestInvoices?.find((invoice) => invoice.id === invoiceId)
    if (latestInvoice) setInvoiceSummaryOverride({ invoiceId, summary: latestInvoice.summary })
  }

  async function cancelPurchaseFromInvoice(purchaseId: number, idempotencyKey: string) {
    const invoiceId = selectedInvoiceId
    if (!invoiceId || !onCancelPurchase) return

    await onCancelPurchase(purchaseId, idempotencyKey)

    const requestedPage = Math.max(1, invoiceInstallments.page)
    setInvoiceInstallments((current) => ({ ...current, loading: true, error: '' }))
    try {
      let result = await fetchPurchaseInstallments({ invoiceId, purchaseOperationId: selectedPurchaseId ?? undefined, page: requestedPage, perPage: 25 })
      const validPage = Math.min(requestedPage, Math.max(1, result.meta.last_page))
      if (result.meta.current_page !== validPage) {
        result = await fetchPurchaseInstallments({ invoiceId, page: validPage, perPage: 25 })
      }
      setInvoiceInstallments((current) => current.invoiceId === invoiceId
        ? { ...current, items: result.items, page: result.meta.current_page, lastPage: result.meta.last_page, loading: false, error: '' }
        : current)
    } catch (cause) {
      setInvoiceInstallments((current) => current.invoiceId === invoiceId
        ? { ...current, loading: false, error: cause instanceof Error ? cause.message : 'Compra cancelada, mas não foi possível atualizar os movimentos da fatura.' }
        : current)
    }
  }

  const orderedInvoices = selectedCard ? [...(selectedCard.invoices ?? [])].sort((left, right) => left.period_end.localeCompare(right.period_end)) : []
  const selectedInvoiceInstallments = invoiceInstallments.invoiceId === selectedInvoiceId ? invoiceInstallments.items : []
  const adjustedPurchaseIds = new Set(
    selectedInvoiceInstallments
      .filter((installment) => installment.plan_adjustment_action === 'REDUCED' || installment.plan_adjustment_action === 'CANCELLED')
      .map((installment) => installment.purchase_operation_id),
  )
  const selectedInvoiceRefunds = invoiceRefunds.invoiceId === selectedInvoiceId
    ? invoiceRefunds.items.filter((refund) =>
      (selectedPurchaseId === null || refund.source_operation_id === selectedPurchaseId)
      && !adjustedPurchaseIds.has(refund.source_operation_id ?? -1)
      && (!refund.plan_adjustment || refund.plan_adjustment.action === 'KEEP'))
    : []
  const invoicePeriodEnd = selectedInvoice?.period_end ?? ''
  const unidentifiedOpeningBalance = selectedInvoice?.opening_balance_summary?.unidentified_amount ?? '0'
  const hasUnidentifiedOpeningBalance = Boolean(selectedCard && selectedInvoice && Number(unidentifiedOpeningBalance) > 0)
  const invoiceActivityItems = [
    ...(hasUnidentifiedOpeningBalance ? [{
      kind: 'opening-balance-residual' as const,
      date: invoicePeriodEnd,
      key: `opening-balance-residual-${selectedInvoice?.id}`,
    }] : []),
    ...(selectedInvoice?.opening_balance_reconstructions ?? []).map((item) => ({
      kind: 'opening-reconstruction' as const,
      date: invoicePeriodEnd,
      key: `opening-reconstruction-${item.id}`,
      reconstruction: item,
    })),
    ...selectedInvoiceInstallments.flatMap((installment) => {
      const operation = installment.operation
      if (!operation) return []
      const date = purchaseInstallmentDateFromIndex(operation, installment.installment_number) ?? installment.invoice?.due_date ?? operation.effective_at ?? ''
      return [{ kind: 'installment' as const, date, key: `installment-${installment.id}`, installment }]
    }),
    ...selectedInvoiceRefunds.map((refund) => ({
      kind: 'refund' as const,
      date: refund.effective_at ?? refund.transaction_at ?? refund.planned_at ?? '',
      key: `refund-${refund.id}`,
      refund,
    })),
  ].sort((left, right) => right.date.localeCompare(left.date) || right.key.localeCompare(left.key))
  const invoiceActivityGroups = invoiceActivityItems.reduce<Array<{ date: string; items: typeof invoiceActivityItems }>>((groups, item) => {
    const day = item.date.slice(0, 10) || 'sem-data'
    const current = groups[groups.length - 1]
    if (current?.date === day) current.items.push(item)
    else groups.push({ date: day, items: [item] })
    return groups
  }, [])
  useEffect(() => {
    if (!selectedInvoiceId) {
      setInvoiceInstallments({ invoiceId: null, items: [], page: 0, lastPage: 1, loading: false, error: '' })
      setInvoiceRefunds({ invoiceId: null, items: [], loading: false, error: '' })
      return
    }
    setInvoiceRefunds({ invoiceId: selectedInvoiceId, items: [], loading: true, error: '' })
    const refundController = new AbortController()
    void fetchOperationsPage({ invoiceId: selectedInvoiceId, type: 'PURCHASE_REFUND', page: 1, perPage: 100 }, refundController.signal)
      .then((result) => { if (!refundController.signal.aborted) setInvoiceRefunds({ invoiceId: selectedInvoiceId, items: result.items, loading: false, error: '' }) })
      .catch((cause: unknown) => { if (!refundController.signal.aborted) setInvoiceRefunds({ invoiceId: selectedInvoiceId, items: [], loading: false, error: cause instanceof Error ? cause.message : 'Não foi possível carregar as devoluções da fatura.' }) })
    const controller = new AbortController()
    setInvoiceInstallments({ invoiceId: selectedInvoiceId, items: [], page: 0, lastPage: 1, loading: true, error: '' })
    void fetchPurchaseInstallments({ invoiceId: selectedInvoiceId, purchaseOperationId: selectedPurchaseId ?? undefined, page: 1, perPage: 25 }, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setInvoiceInstallments({ invoiceId: selectedInvoiceId, items: result.items, page: result.meta.current_page, lastPage: result.meta.last_page, loading: false, error: '' })
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setInvoiceInstallments({ invoiceId: selectedInvoiceId, items: [], page: 0, lastPage: 1, loading: false, error: cause instanceof Error ? cause.message : 'Não foi possível carregar as prestações da fatura.' })
      })
    return () => { controller.abort(); refundController.abort() }
  }, [selectedInvoiceId, selectedPurchaseId])

  useEffect(() => {
    if (!selectedInvoiceId) return
    const controller = new AbortController()
    void fetchCardInvoicePayments(selectedInvoiceId, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setPaymentHistory({ invoiceId: selectedInvoiceId, items, loading: false, error: '' })
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setPaymentHistory({
          invoiceId: selectedInvoiceId,
          items: [],
          loading: false,
          error: cause instanceof Error ? cause.message : 'Não foi possível carregar o histórico.',
        })
      })
    return () => controller.abort()
  }, [selectedInvoiceId])

  useEffect(() => {
    if (openPaymentMenuId === null) return
    function closeOnOutsideClick(event: PointerEvent) {
      if (!(event.target instanceof Element) || !event.target.closest('.cards-payment-history-actions')) setOpenPaymentMenuId(null)
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpenPaymentMenuId(null)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [openPaymentMenuId])

  useEffect(() => {
    if (openMenuId === null) return
    function closeOnOutsideClick(event: PointerEvent) {
      if (!pageRef.current?.contains(event.target as Node)) setOpenMenuId(null)
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpenMenuId(null)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [openMenuId])

  const activePaymentAccounts = accounts.filter((account) => account.status === 'ACTIVE')

  function openInvoicePayment() {
    if (!selectedInvoice) return
    setPaymentMode('full')
    setPaymentAmount(Number(selectedInvoice.summary.open_amount).toFixed(2))
    setPaymentAccountId(activePaymentAccounts[0] ? String(activePaymentAccounts[0].id) : '')
    setPaymentDate(todayLocalDate())
    setPaymentStep('form')
    setPaymentError('')
    setPaymentModalOpen(true)
  }

  async function submitInvoicePayment() {
    if (!selectedInvoice || !paymentAccountId) return
    setPaymentSaving(true)
    setPaymentError('')
    try {
      await payCardInvoice(selectedInvoice.id, {
        account_id: Number(paymentAccountId),
        amount: paymentAmount,
        paid_at: paymentDate,
        idempotency_key: crypto.randomUUID(),
      })
      setPaymentModalOpen(false)
      onPaymentComplete?.()
      const refreshed = await fetchCardInvoicePayments(selectedInvoice.id)
      setPaymentHistory({ invoiceId: selectedInvoice.id, items: refreshed, loading: false, error: '' })
    } catch (cause) {
      setPaymentError(cause instanceof Error ? cause.message : 'Não foi possível registar o pagamento.')
      setPaymentStep('form')
    } finally {
      setPaymentSaving(false)
    }
  }

  function requestReverseInvoicePayment(paymentId: number, trigger: HTMLButtonElement) {
    if (!selectedInvoice) return
    const allocations = invoicePayments.filter((item) => item.payment.id === paymentId)
    const amount = allocations.reduce((sum, item) => sum + Number(item.reversible_amount), 0)
    if (amount <= 0 || allocations.length === 0) return
    const payment = allocations[0].payment
    reversalTriggerRef.current = trigger
    setReversalError('')
    setOpenPaymentMenuId(null)
    setReversalPayment({ id: paymentId, amount, paidAt: payment.paid_at, account: payment.account })
  }

  useEffect(() => {
    if (!reversalPayment) {
      reversalTriggerRef.current?.focus()
      return
    }
    reversalCancelRef.current?.focus()
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape' && reversingPaymentId === null) setReversalPayment(null)
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [reversalPayment, reversingPaymentId])

  async function reverseInvoicePayment() {
    if (!selectedInvoice || !reversalPayment || reversingPaymentId !== null) return
    const paymentId = reversalPayment.id
    setReversingPaymentId(paymentId)
    setReversalError('')
    try {
      await reverseCardInvoicePayment(selectedInvoice.id, paymentId, crypto.randomUUID())
      setReversalPayment(null)
      onPaymentComplete?.()
      try {
        const refreshed = await fetchCardInvoicePayments(selectedInvoice.id)
        setPaymentHistory({ invoiceId: selectedInvoice.id, items: refreshed, loading: false, error: '' })
      } catch {
        setPaymentHistory((current) => ({ ...current, loading: false, error: 'Pagamento revertido. Não foi possível atualizar o histórico; volte a abrir a fatura para atualizar.' }))
        setExpandedPaymentHistoryInvoiceId(selectedInvoice.id)
      }
    } catch (cause) {
      setReversalError(cause instanceof Error ? cause.message : 'Não foi possível reverter o pagamento.')
    } finally {
      setReversingPaymentId(null)
    }
  }

  function cardUsage(card: Card): number {
    const limit = Number(card.credit_limit)
    return limit > 0 ? Math.min(100, Math.max(0, Number(card.summary.used_amount) / limit * 100)) : 0
  }

  function selectCard(card: Card) {
    setSelectedPurchaseId(null)
    const invoices = card.invoices ?? []
    const initialInvoice = invoices.find((invoice) => Number(invoice.summary.open_amount) > 0 && invoiceKind(invoice) === 'Aberta') ?? invoices.find((invoice) => Number(invoice.summary.open_amount) > 0 && invoiceKind(invoice) === 'Fechada') ?? invoices.find((invoice) => Number(invoice.summary.open_amount) > 0 && invoiceKind(invoice) === 'Previsão') ?? invoices[0]
    setOpenMenuId(null)
    if (!initialInvoice) {
      setExpandedCardId(card.id)
      setSelectedCardId(null)
      setSelectedInvoiceId(null)
      return
    }
    setExpandedCardId(null)
    setSelectedCardId(card.id)
    setSelectedInvoiceId(initialInvoice.id)
  }

  useEffect(() => {
    const track = carouselRef.current
    if (!selectedCardId || !selectedInvoiceId || !track || userScrollingRef.current) return
    const active = track.querySelector<HTMLElement>(`[data-invoice-id="${selectedInvoiceId}"]`)
    if (!active) return
    const itemLeft = active.getBoundingClientRect().left - track.getBoundingClientRect().left + track.scrollLeft
    const centeredLeft = itemLeft - (track.clientWidth - active.offsetWidth) / 2
    track.scrollLeft = Math.max(0, centeredLeft)
  }, [selectedCardId, selectedInvoiceId])

  useEffect(() => () => { if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current) }, [])

  function scrollInvoice(direction: -1 | 1) {
    const index = orderedInvoices.findIndex((invoice) => invoice.id === selectedInvoiceId)
    const target = orderedInvoices[Math.max(0, Math.min(orderedInvoices.length - 1, index + direction))]
    if (!target) return
    userScrollingRef.current = false
    setSelectedPurchaseId(null)
    setSelectedInvoiceId(target.id)
  }

  function handleCarouselScroll(track: HTMLDivElement) {
    userScrollingRef.current = true
    if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current)
    scrollTimerRef.current = window.setTimeout(() => { userScrollingRef.current = false }, 180)
    const center = track.getBoundingClientRect().left + track.clientWidth / 2
    const items = Array.from(track.querySelectorAll<HTMLElement>('.cards-invoice-carousel-item'))
    const nearest = items.reduce<HTMLElement | null>((best, item) => {
      const itemCenter = item.getBoundingClientRect().left + item.offsetWidth / 2
      const bestCenter = best ? best.getBoundingClientRect().left + best.offsetWidth / 2 : 0
      return !best || Math.abs(itemCenter - center) < Math.abs(bestCenter - center) ? item : best
    }, null)
    const nearestId = nearest ? Number(nearest.dataset.invoiceId) : null
    if (nearestId && nearestId !== selectedInvoiceId) setSelectedInvoiceId(nearestId)
  }

  function renderInvoice(invoice: CardInvoice) {
    return <button className="cards-invoice-row cards-invoice-button" type="button" key={invoice.id} onClick={() => { setSelectedPurchaseId(null); setSelectedInvoiceId(invoice.id); }}>
      <div className="cards-invoice-heading">
        <div className="cards-invoice-heading-main">
          <strong>{invoiceMonth(invoice.period_end)}</strong>
          <span className="cards-invoice-status-group">
            {invoiceKind(invoice) === 'Previsão' ? <span className="cards-invoice-status is-forecast">Prevista</span> : <>
              <span className={`cards-invoice-status ${invoiceKind(invoice) === 'Fechada' ? 'is-closed' : invoiceKind(invoice) === 'Cancelada' ? 'is-cancelled' : 'is-open'}`}>{invoiceKind(invoice)}</span>
              <span className={`cards-invoice-status ${invoicePaymentStatus(invoice) === 'Paga' || invoicePaymentStatus(invoice) === 'Antecipada' ? 'is-paid' : invoicePaymentStatus(invoice) === 'Cancelada' ? 'is-cancelled' : 'is-open'}`}>{invoicePaymentStatus(invoice)}</span>
            </>}
          </span>
        </div>
      </div>
      <div className="cards-invoice-amounts">
        <div><span>Em aberto</span><strong>{money(invoice.summary.open_amount, symbol)}</strong></div>
        <div><span>Total</span><strong>{money(invoice.summary.obligation_amount, symbol)}</strong></div>
        <div><span>Pago</span><strong>{money(invoice.summary.paid_amount, symbol)}</strong></div>
      </div>
      <div className="cards-invoice-due"><span>Vencimento</span><strong>{date(invoice.due_date)}</strong></div>
    </button>
  }

  return <section ref={pageRef} className="accounts-page cards-page" aria-labelledby="cards-page-title">
    {reconstructionTarget ? <CardOpeningBalanceReconstructionForm
      card={reconstructionTarget.card}
      invoice={reconstructionTarget.invoice}
      remainingAmount={reconstructionTarget.invoice.opening_balance_summary?.unidentified_amount ?? '0'}
      onClose={() => setReconstructionTarget(null)}
      onCreated={() => { setReconstructionTarget(null); onPaymentComplete?.() }}
    /> : null}
    {selectedCard && selectedInvoice ? <>
      <header className="accounts-page-header cards-detail-header">
        <div>
          <button className="cards-back-button" type="button" onClick={() => { setSelectedInvoiceId(null); setSelectedCardId(null) }}>‹ Cartões</button>
          <h1 id="cards-page-title">Faturas</h1>
          <p className="cards-reference-subtitle">{selectedCard.name} · Cartão de crédito</p>
        </div>
      </header>
      <div className="cards-carousel-heading">
        <h2>Faturas do cartão</h2>
        {orderedInvoices.length > 1 ? <div className="cards-carousel-controls">
          <button type="button" aria-label="Fatura anterior" onClick={() => scrollInvoice(-1)} disabled={orderedInvoices.findIndex((item) => item.id === selectedInvoice.id) <= 0}>‹</button>
          <span>Deslize ou use as setas</span>
          <button type="button" aria-label="Fatura seguinte" onClick={() => scrollInvoice(1)} disabled={orderedInvoices.findIndex((item) => item.id === selectedInvoice.id) >= orderedInvoices.length - 1}>›</button>
        </div> : null}
      </div>
      <div ref={carouselRef} className={`cards-invoices-carousel ${orderedInvoices.length === 1 ? 'is-single' : orderedInvoices.length === 2 ? 'is-double' : 'is-many'}`} aria-label="Faturas do cartão" onScroll={(event) => handleCarouselScroll(event.currentTarget)}>
        {orderedInvoices.map((invoice, index) => <button data-invoice-id={invoice.id} className={`cards-invoice-row cards-invoice-button cards-invoice-carousel-item${invoice.id === selectedInvoice.id ? ' is-selected' : ''}`} type="button" key={invoice.id} onClick={() => { userScrollingRef.current = false; setSelectedPurchaseId(null); setSelectedInvoiceId(invoice.id) }} aria-pressed={invoice.id === selectedInvoice.id}>
          <div className="cards-invoice-heading">
            <div className="cards-invoice-heading-main">
              <strong>{invoiceMonth(invoice.period_end).split(' ')[0]}</strong>
              <span className="cards-invoice-status-group">
                {invoiceKind(invoice) === 'Previsão' ? <span className="cards-invoice-status is-forecast">Prevista</span> : <>
                  <span className={`cards-invoice-status ${invoiceKind(invoice) === 'Fechada' ? 'is-closed' : invoiceKind(invoice) === 'Cancelada' ? 'is-cancelled' : 'is-open'}`}>{invoiceKind(invoice)}</span>
                  <span className={`cards-invoice-status ${invoicePaymentStatus(invoice) === 'Paga' || invoicePaymentStatus(invoice) === 'Antecipada' ? 'is-paid' : invoicePaymentStatus(invoice) === 'Cancelada' ? 'is-cancelled' : 'is-open'}`}>{invoicePaymentStatus(invoice)}</span>
                </>}
              </span>
            </div>
          </div>
          <strong className="cards-invoice-carousel-amount">{money(invoice.summary.obligation_amount, symbol)}</strong>
          <div className="cards-invoice-cycle-dates">
            <span><small>Fecho</small><strong>{date(invoice.period_end)}</strong></span>
            <span><small>Vencimento</small><strong>{date(invoice.due_date)}</strong></span>
          </div>
          <span className="cards-invoice-carousel-cycle">{invoiceKind(invoice) === 'Previsão' ? 'Fatura prevista' : index < orderedInvoices.findIndex((item) => item.id === selectedInvoice.id) ? 'Ciclo anterior' : invoice.id === selectedInvoice.id ? 'Ciclo atual' : 'Previsto'}</span>
          <span className="cards-invoice-carousel-arrow">›</span>
        </button>)}
      </div>
      <div className="cards-invoice-payment-panel">
        <div className="cards-payment-heading"><h2>Pagamentos</h2><span>{money(selectedInvoice.summary.paid_amount, symbol)} pagos</span></div>
        <div className="cards-payment-balance">
          <div className="cards-payment-balance-header">
            <span>Valor em aberto</span>
            <button type="button" className="cards-payment-history-inline-trigger" aria-expanded={paymentHistoryExpanded} aria-controls="cards-payment-history-content" onClick={() => setExpandedPaymentHistoryInvoiceId(paymentHistoryExpanded ? null : selectedInvoice.id)}>
              Histórico de pagamentos <span className="cards-payment-history-inline-arrow" aria-hidden="true">{paymentHistoryExpanded ? '⌃' : '⌄'}</span>
            </button>
          </div>
          <strong>{money(selectedInvoice.summary.open_amount, symbol)}</strong>
        </div>
        {paymentHistoryExpanded ? <div className="cards-payment-history-content" id="cards-payment-history-content">
          {paymentsLoading ? <p role="status">A carregar pagamentos…</p> : null}
          {paymentsError ? <p className="cards-payment-error" role="alert">{paymentsError}</p> : null}
          {!paymentsLoading && !paymentsError && invoicePayments.length === 0 ? <p className="cards-payment-note">Ainda não existem pagamentos registados.</p> : null}
          {!paymentsLoading && !paymentsError ? Object.entries(invoicePayments.reduce<Record<number, CardInvoicePayment[]>>((groups, item) => {
            (groups[item.payment.id] ??= []).push(item)
            return groups
          }, {})).sort(([, left], [, right]) => (right[0].payment.paid_at ?? '').localeCompare(left[0].payment.paid_at ?? '')).map(([paymentId, allocations]) => {
            const payment = allocations[0].payment
            const allocated = allocations.reduce((sum, item) => sum + Number(item.amount), 0)
            const reversed = allocations.reduce((sum, item) => sum + Number(item.reversed_amount), 0)
            const reversible = allocations.reduce((sum, item) => sum + Number(item.reversible_amount), 0)
            const menuOpen = openPaymentMenuId === Number(paymentId)
            const fullyReversed = allocated > 0 && reversed >= allocated
            return <article className="cards-payment-history-row" key={paymentId}>
              <div className="cards-payment-history-main">
                <div className="cards-payment-history-primary">
                  <strong>{payment.paid_at ? date(payment.paid_at) : 'Pagamento'}</strong>
                  <span>{money(allocated, symbol)}</span>
                </div>
                <span className="cards-payment-history-account">{payment.account ?? 'Conta'}</span>
                {reversed > 0 ? <span className="cards-payment-reversal-detail">{fullyReversed ? 'Revertido integralmente: ' : 'Reversão parcial: '}{money(reversed, symbol)}</span> : null}
              </div>
              <div className="cards-payment-history-actions">
                {reversible > 0 ? <>
                  <button type="button" className="cards-payment-history-menu-trigger" aria-label={`Ações do pagamento ${payment.id}`} aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setOpenPaymentMenuId(menuOpen ? null : Number(paymentId))}>⋮</button>
                  {menuOpen ? <div className="cards-payment-history-menu" role="menu">
                    <button type="button" role="menuitem" onClick={(event) => requestReverseInvoicePayment(Number(paymentId), event.currentTarget)} disabled={reversingPaymentId === Number(paymentId)}>Reverter saldo de pagamento</button>
                  </div> : null}
                </> : null}
              </div>
            </article>
          }) : null}
        </div> : null}
        {paymentAction ? <button type="button" className="cards-advance-payment" onClick={openInvoicePayment} disabled={activePaymentAccounts.length === 0}>{paymentAction}</button> : null}
        {activePaymentAccounts.length === 0 && paymentAction ? <p className="cards-payment-note" role="status">Adicione uma conta ativa para registar o pagamento.</p> : null}
        <div className="cards-invoice-movements" aria-label="Movimentos da fatura">
        {invoiceInstallments.loading && selectedInvoiceInstallments.length === 0 ? <div className="accounts-state" role="status">A carregar movimentos da fatura…</div> : null}
        {invoiceInstallments.error ? <div className="accounts-state" role="alert">{invoiceInstallments.error}</div> : null}
        {!invoiceInstallments.loading && !invoiceInstallments.error && selectedInvoiceInstallments.length === 0 && !selectedInvoice?.opening_balance_reconstructions?.length ? <div className="cards-invoice-empty"><strong>Sem movimentos nesta fatura</strong><span>As compras e prestações associadas a esta fatura serão apresentadas aqui.</span></div> : null}
        <div className="movement-day-list cards-invoice-day-list">
          {invoiceActivityGroups.map((group) => <section className="movement-day-group cards-invoice-day-group" key={group.date}>
            <header className="movement-day-heading">
              <time className="movement-day-title" dateTime={group.date === 'sem-data' ? undefined : group.date}>{invoiceActivityDayLabel(group.date)}</time>
              <span className="movement-day-count">{group.items.length} {group.items.length === 1 ? 'movimento' : 'movimentos'}</span>
            </header>
            <div className="movement-day-items">
              {group.items.map((item) => {
                if (item.kind === 'opening-balance-residual') {
                  return <MovementRow
                    key={item.key}
                    operation={{
                      id: selectedInvoice!.id,
                      operation_type: 'PURCHASE',
                      state: 'REALIZED',
                      amount: unidentifiedOpeningBalance,
                      description: 'Saldo por identificar',
                      installments_count: 1,
                    }}
                    amountOverride={unidentifiedOpeningBalance}
                    showDate={false}
                    showMoreActions
                    showPurchaseCardBadge={false}
                    openingBalanceResidual
                    onIdentifyOpeningBalance={() => setReconstructionTarget({ card: selectedCard!, invoice: selectedInvoice! })}
                  />
                }
                if (item.kind === 'opening-reconstruction') {
                  const reconstruction = item.reconstruction
                  return <MovementRow
                    key={item.key}
                    operation={{
                      id: reconstruction.id,
                      operation_type: 'PURCHASE',
                      state: 'REALIZED',
                      amount: reconstruction.purchase_amount,
                      description: reconstruction.description,
                      installments_count: reconstruction.installments_count,
                    }}
                    amountOverride={reconstruction.current_amount}
                    installmentLabel={reconstruction.installments_count > 1 ? `${reconstruction.current_installment_number}/${reconstruction.installments_count}` : null}
                    showDate={false}
                    showMoreActions
                    dateOverride={invoicePeriodEnd || null}
                    showPurchaseCardBadge={false}
                    openingReconstruction
                    onEditOpeningReconstruction={() => {
                      const schedule = reconstruction.installment_schedule.map((item) => ({
                        number: item.number,
                        amount: formatReconstructionAmountInput(item.amount),
                      }))
                      setEditingOpeningReconstruction({
                        id: reconstruction.id,
                        description: reconstruction.description,
                        current_amount: formatReconstructionAmountInput(reconstruction.current_amount),
                        initialDescription: reconstruction.description,
                        initialAmount: formatReconstructionAmountInput(reconstruction.current_amount),
                        purchase_amount: formatReconstructionAmountInput(reconstruction.purchase_amount),
                        current_installment_number: reconstruction.current_installment_number,
                        installments_count: reconstruction.installments_count,
                        can_edit_future_schedule: reconstruction.can_edit_future_schedule !== false,
                        schedule,
                        initialSchedule: schedule,
                      })
                      setOpeningReconstructionError('')
                    }}
                    onCancelOpeningReconstruction={() => cancelOpeningReconstruction(reconstruction.id)}
                  />
                }
                if (item.kind === 'refund') {
                  return <MovementRow key={item.key} operation={item.refund} showDate={false} showMoreActions onViewDetails={onViewOperation} onCancelRefund={cancelPurchaseRefundFromInvoice} />
                }
                const installment = item.installment
                const operation = installment.operation
                if (!operation) return null
                const total = operation.installments_count ?? 1
                const installmentLabel = total > 1 ? `${installment.installment_number}/${total}` : null
                const installmentDate = purchaseInstallmentDateFromIndex(operation, installment.installment_number)
                return <MovementRow
                  key={item.key}
                  operation={operation}
                  amountOverride={installment.adjusted_amount ?? installment.amount}
                  installmentLabel={installmentLabel}
                  showDate={false}
                  installmentAdjustment={installment.plan_adjustment_action ? {
                    originalAmount: installment.amount,
                    discountAmount: installment.plan_adjustment_discount ?? '0',
                    action: installment.plan_adjustment_action,
                  } : null}
                  dateOverride={installmentDate ?? installment.invoice?.due_date ?? null}
                  showPurchaseCardBadge={false}
                  onCancelPurchase={onCancelPurchase ? cancelPurchaseFromInvoice : undefined}
                  onRefundPurchase={onRefundPurchase ? refundPurchaseFromInvoice : undefined}
                  allowPurchaseActions={Boolean(onCancelPurchase || onRefundPurchase)}
                  refundCardId={selectedInvoice.card_id}
                />
              })}
            </div>
          </section>)}
        </div>
        {invoiceRefunds.loading ? <div className="accounts-state" role="status">A carregar devoluções…</div> : null}
        {invoiceRefunds.error ? <div className="accounts-state" role="alert">{invoiceRefunds.error}</div> : null}
        {invoiceInstallments.lastPage > 1 ? <nav className="cards-invoice-pagination" aria-label="Paginação dos movimentos da fatura">
          <button type="button" onClick={() => void loadInvoiceInstallmentPage(invoiceInstallments.page - 1)} disabled={invoiceInstallments.loading || invoiceInstallments.page <= 1}>Anterior</button>
          <span aria-live="polite">Página {invoiceInstallments.page} de {invoiceInstallments.lastPage}</span>
          <button type="button" onClick={() => void loadInvoiceInstallmentPage(invoiceInstallments.page + 1)} disabled={invoiceInstallments.loading || invoiceInstallments.page >= invoiceInstallments.lastPage}>{invoiceInstallments.loading ? 'A carregar…' : 'Próxima'}</button>
        </nav> : null}
      </div>
      </div>
      {editingOpeningReconstruction ? <div className="cards-payment-modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget && !openingReconstructionSaving) setEditingOpeningReconstruction(null) }}>
        <section className="cards-payment-modal cards-reconstruction-edit-modal" role="dialog" aria-modal="true" aria-labelledby="opening-reconstruction-edit-title">
          <header>
            <h2 id="opening-reconstruction-edit-title">Editar identificação</h2>
            <button type="button" aria-label="Fechar edição" onClick={() => setEditingOpeningReconstruction(null)} disabled={openingReconstructionSaving}>×</button>
          </header>
          <form className="cards-reconstruction-edit-form" onSubmit={(event) => { event.preventDefault(); void saveOpeningReconstruction() }}>
            <label htmlFor="opening-reconstruction-description">Descrição</label>
            <input
              id="opening-reconstruction-description"
              name="description"
              type="text"
              autoComplete="off"
              maxLength={180}
              value={editingOpeningReconstruction.description}
              onChange={(event) => setEditingOpeningReconstruction((current) => current ? { ...current, description: event.target.value } : current)}
              required
            />
            <label htmlFor="opening-reconstruction-amount">Valor da prestação nesta fatura</label>
            <div className="cards-reconstruction-edit-amount">
              <input
                id="opening-reconstruction-amount"
                name="current_amount"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                maxLength={20}
                value={editingOpeningReconstruction.current_amount}
                onChange={(event) => setEditingOpeningReconstruction((current) => current ? { ...current, current_amount: event.target.value.replace('.', ',') } : current)}
                aria-describedby="opening-reconstruction-amount-help"
                aria-invalid={normalizeReconstructionAmount(editingOpeningReconstruction.current_amount) === null}
                required
              />
              <span aria-hidden="true">€</span>
            </div>
            {editingOpeningReconstruction.installments_count > editingOpeningReconstruction.current_installment_number && editingOpeningReconstruction.can_edit_future_schedule ? <section className="cards-reconstruction-future-plan" aria-labelledby="opening-reconstruction-future-title">
              <strong id="opening-reconstruction-future-title">Prestações futuras</strong>
              <p>As prestações anteriores e a atual ficam preservadas. Podes redistribuir os valores futuros, mantendo o total original da compra.</p>
              {editingOpeningReconstruction.schedule.filter((item) => item.number > editingOpeningReconstruction.current_installment_number).map((item) => (
                <label key={item.number} htmlFor={`opening-reconstruction-installment-${item.number}`}>
                  Prestação {item.number}
                  <div className="cards-reconstruction-edit-amount">
                    <input
                      id={`opening-reconstruction-installment-${item.number}`}
                      type="text"
                      inputMode="decimal"
                      value={item.amount}
                      onChange={(event) => setEditingOpeningReconstruction((current) => current ? {
                        ...current,
                        schedule: current.schedule.map((entry) => entry.number === item.number
                          ? { ...entry, amount: event.target.value.replace('.', ',') }
                          : entry),
                      } : current)}
                      aria-label={`Valor da prestação ${item.number}`}
                    />
                    <span aria-hidden="true">€</span>
                  </div>
                </label>
              ))}
            </section> : editingOpeningReconstruction.installments_count > editingOpeningReconstruction.current_installment_number ? <p className="cards-reconstruction-edit-help">O plano futuro desta identificação antiga não pode ser alterado. Podes continuar a corrigir a descrição e a prestação atual.</p> : null}
            <p className={reconstructionEditScheduleValid ? 'cards-reconstruction-plan-total is-valid' : 'cards-reconstruction-plan-total'} aria-live="polite">
              Total do plano: {formatReconstructionCents(reconstructionEditScheduleTotal)}
              {' · '}
              Original: {editingOpeningReconstruction.purchase_amount.replace('.', ',')} €
            </p>
            {!reconstructionEditScheduleValid ? <p className="cards-payment-error" role="alert">A soma das prestações deve manter o valor original da compra.</p> : null}
            <p className="cards-reconstruction-edit-help" id="opening-reconstruction-amount-help">
              O valor não pode ultrapassar o previsto no plano nem o saldo disponível da fatura. As restantes prestações mantêm-se.
            </p>
            {openingReconstructionError ? <p className="cards-payment-error" role="alert">{openingReconstructionError}</p> : null}
            <footer>
              <button type="button" className="cards-reconstruction-edit-cancel" onClick={() => setEditingOpeningReconstruction(null)} disabled={openingReconstructionSaving}>Cancelar</button>
              <button
                type="submit"
                className="cards-advance-payment"
                disabled={
                  openingReconstructionSaving
                  || !editingOpeningReconstruction.description.trim()
                  || normalizeReconstructionAmount(editingOpeningReconstruction.current_amount) === null
                  || !isPositiveReconstructionAmount(editingOpeningReconstruction.current_amount)
                  || (() => {
                    const planned = editingOpeningReconstruction.schedule.find((item) => item.number === editingOpeningReconstruction.current_installment_number)
                    const current = reconstructionAmountCents(editingOpeningReconstruction.current_amount)
                    const plannedCents = planned ? reconstructionAmountCents(planned.amount) : null
                    return current === null || plannedCents === null || current > plannedCents || !reconstructionEditScheduleValid
                  })()
                  || (
                    editingOpeningReconstruction.description.trim() === editingOpeningReconstruction.initialDescription.trim()
                    && normalizeReconstructionAmount(editingOpeningReconstruction.current_amount) === normalizeReconstructionAmount(editingOpeningReconstruction.initialAmount)
                    && editingOpeningReconstruction.schedule.every((item, index) => item.amount === editingOpeningReconstruction.initialSchedule[index]?.amount)
                  )
                }
              >
                {openingReconstructionSaving ? 'A guardar…' : 'Guardar alterações'}
              </button>
            </footer>
          </form>
        </section>
      </div> : null}
      {paymentModalOpen && selectedInvoice ? <div className="cards-payment-modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget && !paymentSaving) setPaymentModalOpen(false) }}>
          <section className="cards-payment-modal" role="dialog" aria-modal="true" aria-labelledby="cards-payment-modal-title">
            <header><h2 id="cards-payment-modal-title">{paymentStep === 'review' ? 'Confirmar pagamento' : paymentAction}</h2><button type="button" aria-label="Fechar" onClick={() => setPaymentModalOpen(false)} disabled={paymentSaving}>×</button></header>
            <div className="cards-payment-modal-scroll">
            {paymentStep === 'form' ? <>
              <p className="cards-payment-note">Escolha como pretende liquidar esta fatura:</p>
              <div className="cards-payment-mode" role="group" aria-label="Tipo de pagamento">
                <button type="button" aria-pressed={paymentMode === 'full'} className={paymentMode === 'full' ? 'is-active' : ''} onClick={() => { setPaymentMode('full'); setPaymentAmount(Number(selectedInvoice.summary.open_amount).toFixed(2)) }}>Pagar total</button>
                <button type="button" aria-pressed={paymentMode === 'partial'} className={paymentMode === 'partial' ? 'is-active' : ''} onClick={() => { setPaymentMode('partial'); setPaymentAmount('') }}>Pagar parcialmente</button>
              </div>
              {paymentMode === 'partial' ? <label>Valor do pagamento (€)<input type="number" min="0.01" max={selectedInvoice.summary.open_amount} step="0.01" value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} required autoFocus /></label> : <p className="cards-payment-amount-summary">Pagamento total: <strong>{money(selectedInvoice.summary.open_amount, symbol)}</strong></p>}
              <label>Conta<select value={paymentAccountId} onChange={(event) => setPaymentAccountId(event.target.value)} required><option value="">Selecionar conta</option>{activePaymentAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
              <label>Data do pagamento<input type="date" max={todayLocalDate()} value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} required /></label>
              <p className="cards-payment-note">Saldo em aberto: <strong>{money(selectedInvoice.summary.open_amount, symbol)}</strong></p>
              {paymentError ? <p className="cards-payment-error" role="alert">{paymentError}</p> : null}
              <footer><button type="button" onClick={() => setPaymentModalOpen(false)}>Cancelar</button><button type="button" className="cards-advance-payment" disabled={!paymentAccountId || !paymentDate || Number(paymentAmount) <= 0 || Number(paymentAmount) > Number(selectedInvoice.summary.open_amount) || !/^\d+(?:\.\d{1,2})?$/.test(paymentAmount)} onClick={() => setPaymentStep('review')}>Rever pagamento</button></footer>
            </> : <>
              <p>Vai registar um pagamento de <strong>{money(paymentAmount, symbol)}</strong> da fatura {invoiceMonth(selectedInvoice.period_end)}.</p>
              <p>Conta: <strong>{activePaymentAccounts.find((account) => String(account.id) === paymentAccountId)?.name}</strong></p>
              <p>Data: <strong>{date(paymentDate)}</strong></p>
              <p>Saldo restante: <strong>{money(Math.max(0, Number(selectedInvoice.summary.open_amount) - Number(paymentAmount)), symbol)}</strong></p>
              {paymentError ? <p className="cards-payment-error" role="alert">{paymentError}</p> : null}
              <footer><button type="button" onClick={() => setPaymentStep('form')} disabled={paymentSaving}>Voltar</button><button type="button" className="cards-advance-payment" onClick={() => void submitInvoicePayment()} disabled={paymentSaving}>{paymentSaving ? 'A registar…' : 'Confirmar pagamento'}</button></footer>
            </>}
            </div>
          </section>
        </div> : null}
        {reversalPayment && selectedInvoice ? <div className="cards-payment-modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget && reversingPaymentId === null) setReversalPayment(null) }}>
          <section className="cards-payment-modal cards-payment-reversal-modal" role="alertdialog" aria-modal="true" aria-labelledby="cards-reversal-modal-title" aria-describedby="cards-reversal-modal-description">
            <header><h2 id="cards-reversal-modal-title">Reverter pagamento?</h2><button type="button" aria-label="Fechar" onClick={() => setReversalPayment(null)} disabled={reversingPaymentId !== null}>×</button></header>
            <p id="cards-reversal-modal-description">O valor será devolvido à conta e reaberto na fatura. O registo original será mantido no histórico.</p>
            <div className="cards-payment-reversal-amount"><span>Valor a reverter</span><strong>{money(reversalPayment.amount, symbol)}</strong></div>
            <p>Fatura: <strong>{invoiceMonth(selectedInvoice.period_end)}</strong></p>
            <p>Conta: <strong>{reversalPayment.account ?? 'Conta'}</strong></p>
            {reversalPayment.paidAt ? <p>Data do pagamento: <strong>{date(reversalPayment.paidAt)}</strong></p> : null}
            {reversalError ? <p className="cards-payment-error" role="alert">{reversalError}</p> : null}
            <footer><button ref={reversalCancelRef} type="button" onClick={() => setReversalPayment(null)} disabled={reversingPaymentId !== null}>Cancelar</button><button type="button" className="cards-advance-payment cards-payment-danger-action" onClick={() => void reverseInvoicePayment()} disabled={reversingPaymentId !== null}>{reversingPaymentId !== null ? 'A reverter…' : 'Reverter pagamento'}</button></footer>
          </section>
        </div> : null}
    </> : selectedCard ? <>
      <header className="accounts-page-header cards-detail-header">
        <div>
          <button className="cards-back-button" type="button" onClick={() => { setSelectedInvoiceId(null); setSelectedCardId(null); setOpenMenuId(null) }}>‹ Cartões</button>
          <h1 id="cards-page-title">{selectedCard.name}</h1>
        </div>
      </header>
      <div className="cards-detail-summary">
        <span className="cards-summary-label">Disponível</span>
        <strong className="cards-available-value">{money(selectedCard.summary.available_amount, symbol)}</strong>
        <p>de {money(selectedCard.credit_limit, symbol)}</p>
        <div className="cards-usage-track" role="progressbar" aria-label="Limite utilizado" aria-valuenow={Math.round(cardUsage(selectedCard))} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: `${cardUsage(selectedCard)}%` }} />
        </div>
        <div className="cards-usage-foot">
          <span>Utilizado {money(selectedCard.summary.used_amount, symbol)}</span>
          <span>{cardUsage(selectedCard).toLocaleString('pt-PT', { maximumFractionDigits: 0 })}%</span>
        </div>
        <div className="cards-cycle-line">
          <span>Fecho {selectedCard.closing_day ?? '—'} · Vence {selectedCard.due_day ?? '—'}</span>
        </div>
      </div>
      <div className="cards-detail-facts"><h2>Detalhes do cartão <span>{selectedCard.status === 'ACTIVE' ? 'Ativo' : 'Encerrado'}</span></h2><div className="cards-facts-grid"><div><span>Limite total</span><strong>{money(selectedCard.credit_limit, symbol)}</strong></div><div><span>Disponível</span><strong>{money(selectedCard.summary.available_amount, symbol)}</strong></div><div><span>Utilizado</span><strong>{money(selectedCard.summary.used_amount, symbol)}</strong></div>{Number(selectedCard.summary.over_limit_amount ?? 0) > 0 ? <div><span>Excesso de utilização</span><strong className="cards-over-limit-value">{money(selectedCard.summary.over_limit_amount ?? '0', symbol)}</strong></div> : null}<div><span>Dia de fecho</span><strong>{selectedCard.closing_day ?? '—'}</strong></div><div><span>Dia de vencimento</span><strong>{selectedCard.due_day ?? '—'}</strong></div><div><span>Conta associada</span><strong>—</strong></div></div><div className="cards-facts-footer"><div><span>Nome do cartão</span><strong>{selectedCard.name}</strong></div><div><span>Estado</span><strong>{selectedCard.status === 'ACTIVE' ? 'Ativo' : 'Encerrado'}</strong></div></div></div>
      <h2 className="accounts-section-title">Faturas deste cartão</h2>
      <div className="cards-invoices-list">
        {loading ? <div className="accounts-state" role="status">A carregar faturas…</div> : null}
        {!loading && error ? <div className="accounts-state" role="alert">Não foi possível carregar as faturas. {error}</div> : null}
        {!loading && !error && (selectedCard.invoices ?? []).length === 0 ? <div className="accounts-state">Este cartão ainda não tem faturas.</div> : null}
        {!loading && !error ? (selectedCard.invoices ?? []).map(renderInvoice) : null}
      </div>
    </> : <>
      <PageHeader title="Cartões" titleId="cards-page-title" className="accounts-page-header" />
      <div className="accounts-filter-row">
        <label className="accounts-filter-label" htmlFor="cards-status-filter">Mostrar:</label>
        <select id="cards-status-filter" className="accounts-status-filter" value={filter} onChange={(event) => { setFilter(event.target.value as CardFilter); setOpenMenuId(null) }} disabled={loading || Boolean(error)}>
          <option value="ACTIVE">Ativos ({activeCards.length})</option>
          <option value="CLOSED">Encerrados ({closedCards.length})</option>
        </select>
      </div>
      <div className="cards-registration-heading">
        <h2 className="accounts-section-title">Os meus cartões</h2>
      </div>
      {registrationOpen ? <CardRegistrationForm onClose={() => onRegistrationClose?.()} onCreated={() => { onRegistrationClose?.(); onPaymentComplete?.() }} /> : null}
      {editingCard ? <CardRegistrationForm card={editingCard} onClose={() => setEditingCard(null)} onCreated={() => { setEditingCard(null); onPaymentComplete?.() }} /> : null}
      {editingOpeningBalanceCard ? <CardOpeningBalanceForm
        card={editingOpeningBalanceCard}
        mode={editingOpeningBalanceCard.opening_balance ? 'edit' : 'create'}
        onClose={() => setEditingOpeningBalanceCard(null)}
        onSaved={() => { setEditingOpeningBalanceCard(null); onPaymentComplete?.() }}
      /> : null}
      <div className="accounts-list cards-list">
        {loading ? <div className="accounts-state" role="status">A carregar cartões…</div> : null}
        {!loading && error ? <div className="accounts-state" role="alert">Não foi possível carregar os cartões. {error}</div> : null}
        {!loading && !error && visibleCards.length === 0 ? <div className="accounts-state">{filter === 'ACTIVE' ? 'Ainda não existem cartões ativos.' : 'Não existem cartões encerrados.'}</div> : null}
        {!loading && !error ? visibleCards.map((card) => {
          const isActive = card.status === 'ACTIVE'
          const menuOpen = openMenuId === card.id
          const usage = cardUsage(card)
          const menuId = `cards-menu-${card.id}`
          return <article ref={expandedCardId === card.id ? expandedCardRef : undefined} className={`accounts-row cards-row${expandedCardId === card.id ? ' is-expanded' : ''}`} key={card.id}>
            <CardIcon />
            <button className="cards-row-open" type="button" onClick={() => selectCard(card)} aria-label={`Abrir faturas de ${card.name}`}>
              <div className="cards-row-top">
                <strong>{card.name}</strong>
                <span className={`accounts-status-badge ${isActive ? 'is-active' : 'is-closed'}`}>{isActive ? 'Ativo' : 'Encerrado'}</span>
                <span className="cards-row-chevron" aria-hidden="true">›</span>
              </div>
              <div className="cards-row-limit-line"><span>Utilizado {money(card.summary.used_amount, symbol)}</span><span>Limite total {money(card.credit_limit, symbol)}</span></div>
              <div className="cards-usage-track" role="progressbar" aria-label={`Limite utilizado por ${card.name}`} aria-valuenow={Math.round(usage)} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${usage}%` }} /></div>
              <div className="cards-row-available-line"><span>Disponível {money(card.summary.available_amount, symbol)}</span><span>{usage.toLocaleString('pt-PT', { maximumFractionDigits: 0 })}% utilizado</span></div>
              <div className="cards-cycle-line"><span>Fecho {card.closing_day ?? '—'} · Vence {card.due_day ?? '—'}</span></div>
            </button>
            {expandedCardId !== card.id ? <button className="cards-row-details" type="button" onClick={() => { setExpandedCardId(card.id); setOpenMenuId(null) }} aria-expanded={false}>Detalhes ⌄</button> : null}
            {expandedCardId === card.id ? <div className="cards-row-expanded-details">
              <div className="cards-row-expanded-heading"><h3>Detalhes do cartão</h3><button className="cards-row-details cards-row-details-inline" type="button" onClick={() => setExpandedCardId(null)} aria-expanded={true}>Detalhes ⌃</button></div>
              <div className="cards-facts-grid"><div><span>Limite total</span><strong>{money(card.credit_limit, symbol)}</strong></div><div><span>Disponível</span><strong>{money(card.summary.available_amount, symbol)}</strong></div><div><span>Utilizado</span><strong>{money(card.summary.used_amount, symbol)}</strong></div>{Number(card.summary.over_limit_amount ?? 0) > 0 ? <div><span>Excesso de utilização</span><strong className="cards-over-limit-value">{money(card.summary.over_limit_amount ?? '0', symbol)}</strong></div> : null}<div><span>Dia de fecho</span><strong>{card.closing_day ?? '—'}</strong></div><div><span>Dia de vencimento</span><strong>{card.due_day ?? '—'}</strong></div><div><span>Estado</span><strong>{isActive ? 'Ativo' : 'Encerrado'}</strong></div></div>
              <div className="cards-row-edit-actions">
                <button className="cards-row-edit" type="button" onClick={() => setEditingCard(card)}>Editar cartão</button>
                {isActive ? <button className="cards-row-edit" type="button" onClick={() => setEditingOpeningBalanceCard(card)}>{card.opening_balance ? 'Editar saldo inicial' : 'Registar saldo inicial'}</button> : null}
              </div>
            </div> : null}
            <div className="accounts-row-actions">
              <button className="accounts-menu-button" type="button" aria-label={`Ações do cartão ${card.name}`} aria-haspopup="menu" aria-expanded={menuOpen} aria-controls={menuId} onClick={() => setOpenMenuId(menuOpen ? null : card.id)}>⋮</button>
              {menuOpen ? <div className="accounts-menu-panel" id={menuId} role="menu">
                <button className="accounts-menu-item" type="button" role="menuitem" onClick={() => { setExpandedCardId(card.id); setOpenMenuId(null) }}><span aria-hidden="true">▣</span><span>Detalhes</span></button>
              </div> : null}
            </div>
          </article>
        }) : null}
      </div>
    </>}
  </section>
}
