import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button, Text, Row, Stack } from '../design-system/primitives'
import { ConfirmDialog, EditMovementForm, MovementForm } from '../features/movements/components/MovementForm'
import { MovementDetailsModal } from '../features/movements/components/MovementDetailsModal'
import { AppShell, DesktopPageFrame, MobilePageFrame } from './AppShell'
import { AppIcon, type AppIconName } from '../shared/components/AppIcon'
import { PageHelpModal, type HelpPage } from '../shared/components/PageHelpModal'
import { DashboardPage } from '../features/dashboard/pages/DashboardPage'
import { LoginScreen } from '../features/auth/pages/LoginScreen'
import { MobileDashboard } from '../features/dashboard/components/MobileDashboard'
import { useAuth } from '../api/useAuth'
import { useFinanceData } from '../api/useFinanceData'
import { useDashboardReadModel } from '../features/dashboard/hooks/useDashboardReadModel'
import { annulOperation, cancelRecurrenceOccurrence, deletePendingOperation, cancelTransfer, cancelCardPurchase, cancelCardPurchaseRefund, confirmOperation, fetchRecurrenceOccurrences, materializeRecurrenceOccurrence, payInstallment, refundCardPurchase, reverseInstallmentPayment, updateInstallmentPlan, updateRecurrenceOccurrence, type PurchaseRefundInput } from '../api/finance'
import type { Operation, RecurrenceOccurrence } from '../api/types'
import { MovementsPage } from '../features/movements/pages/MovementsPage'
import { AccountsPage } from '../features/accounts/pages/AccountsPage'
import { CardsPage } from '../features/cards/pages/CardsPage'
import { FinancialRoutePage } from '../features/financial-route/pages/FinancialRoutePage'
import { formatCurrency } from '../features/currency/formatCurrency'
import { useCurrency } from '../features/currency/useCurrency'
import type { CurrencySymbol } from '../features/currency/types'
import { ReportsPage } from '../features/reports/pages/ReportsPage'
import { SettingsPage } from '../features/settings/pages/SettingsPage'
import { useTheme } from '../features/theme/useTheme'

function formatMoney(amount: string, symbol: CurrencySymbol = '€'): string {
  return formatCurrency(amount, symbol)
}

function currentMonthKey(): string {
  const now = new Date()
  return String(now.getFullYear()) + '-' + String(now.getMonth() + 1).padStart(2, '0')
}

function amountToUnits(value: string): bigint {
  const negative = value.startsWith('-')
  const normalized = negative ? value.slice(1) : value
  const parts = normalized.split('.')
  const whole = parts[0] || '0'
  const fraction = (parts[1] || '').padEnd(4, '0').slice(0, 4)
  const units = BigInt(whole) * 10000n + BigInt(fraction)
  return negative ? -units : units
}

function unitsToAmount(value: bigint): string {
  const negative = value < 0n
  const absolute = negative ? -value : value
  const whole = absolute / 10000n
  const fraction = String(absolute % 10000n).padStart(4, '0')
  return (negative ? '-' : '') + String(whole) + '.' + fraction
}

function sumAmounts(values: string[]): string {
  return unitsToAmount(values.reduce((total, value) => total + amountToUnits(value), 0n))
}

function FinanceStatus({ loading, error, authenticated }: { loading: boolean; error: string | null; authenticated: boolean }) {
  if (loading) return <Text className="finance-read-status" color="#667085" fontSize={13}>A carregar dados financeiros…</Text>
  if (error) return <Text className="finance-read-status" color="#c2415d" fontSize={13}>{error}</Text>
  if (!authenticated) return <Text className="finance-read-status" color="#667085" fontSize={13}>Inicie sessão para carregar os seus dados financeiros.</Text>
  return null
}

export default function App() {
  const { symbol: currencySymbol } = useCurrency()
  const { setTheme } = useTheme()
  const { user, loading: authLoading, error: authError, logout } = useAuth()
  const [logoutError, setLogoutError] = useState<string | null>(null)
  const finance = useFinanceData(user)
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    if (typeof window === 'undefined') return true
    try {
      const saved = window.localStorage.getItem('orbe.sidebar.open')
      if (saved !== null) return saved === 'true'
      return !window.matchMedia('(max-width: 1199px)').matches
    } catch {
      return true
    }
  })
  const [activeKey, setActiveKey] = useState(() => {
    if (typeof window === 'undefined') return 'Início'
    return new URLSearchParams(window.location.search).get('orbePage') === 'Cartões' ? 'Cartões' : 'Início'
  })
  const [isMobileViewport, setIsMobileViewport] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 1024px)').matches)
  const [cardRegistrationOpen, setCardRegistrationOpen] = useState(false)
  const [cardsListView, setCardsListView] = useState(true)
  const [addMenuOpen, setAddMenuOpen] = useState(false)
  const handleCardsListViewChange = useCallback((isListView: boolean) => {
    setCardsListView(isListView)
    if (!isListView) setAddMenuOpen(false)
  }, [])
  const [financialReadModelVersion, setFinancialReadModelVersion] = useState(0)
  const [movementRefreshVersion, setMovementRefreshVersion] = useState(0)
  const [periodMonth, setPeriodMonth] = useState(() => currentMonthKey())
  const periodMonthFollowsCurrent = useRef(true)
  const dashboardMonth = currentMonthKey()
  const dashboard = useDashboardReadModel(user, dashboardMonth)
  const [routeMonth, setRouteMonth] = useState(() => currentMonthKey())
  const routeMonthFollowsCurrent = useRef(true)
  const [reportsMonth, setReportsMonth] = useState(() => currentMonthKey())
  const reportsMonthFollowsCurrent = useRef(true)

  useEffect(() => {
    const media = window.matchMedia('(max-width: 1024px)')
    const updateViewport = () => setIsMobileViewport(media.matches)
    updateViewport()
    media.addEventListener('change', updateViewport)
    return () => media.removeEventListener('change', updateViewport)
  }, [])

  useEffect(() => {
    const month = currentMonthKey()
    periodMonthFollowsCurrent.current = true
    routeMonthFollowsCurrent.current = true
    reportsMonthFollowsCurrent.current = true
    const resetMonthTimeout = window.setTimeout(() => {
      setPeriodMonth(month)
      setRouteMonth(month)
      setReportsMonth(month)
    }, 0)
    return () => window.clearTimeout(resetMonthTimeout)
  }, [user?.id])
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const accountMenuAnchorRef = useRef<HTMLSpanElement>(null)
  const accountMenuPopoverRef = useRef<HTMLDivElement>(null)
  const [accountMenuPosition, setAccountMenuPosition] = useState({ top: 12, left: 84, width: 240 })
  const [feedback, setFeedback] = useState('')
  const [helpPage, setHelpPage] = useState<HelpPage | null>(null)
  const closePageHelp = useCallback(() => setHelpPage(null), [])
  const [activeForm, setActiveForm] = useState<'expense' | 'income' | 'transfer' | null>(null)
  const [editingOperation, setEditingOperation] = useState<Operation | null>(null)
  const [discardAction, setDiscardAction] = useState<(() => void) | null>(null)
  const [selectedMovement, setSelectedMovement] = useState<Operation | null>(null)
  const [selectedRecurrenceOccurrence, setSelectedRecurrenceOccurrence] = useState<RecurrenceOccurrence | undefined>()
  const installmentRequestKeys = useRef(new Map<string, string>())
  const [selectedMovementInvoiceId, setSelectedMovementInvoiceId] = useState<number | null>(null)
  const [morePagesOpen, setMorePagesOpen] = useState(false)
  const [cardListNavigationRequest, setCardListNavigationRequest] = useState(0)
  const [cardPurchaseNavigation, setCardPurchaseNavigation] = useState<{ cardId: number; invoiceId: number; purchaseId: number } | null>(() => {
    if (typeof window === 'undefined') return null
    const params = new URLSearchParams(window.location.search)
    if (params.get('orbePage') !== 'Cartões') return null
    const cardId = Number(params.get('cardId'))
    const invoiceId = Number(params.get('invoiceId'))
    const purchaseId = Number(params.get('purchaseId'))
    return Number.isInteger(cardId) && cardId > 0 && Number.isInteger(invoiceId) && invoiceId > 0 && Number.isInteger(purchaseId) && purchaseId > 0
      ? { cardId, invoiceId, purchaseId }
      : null
  })

  useEffect(() => {
    const occurrenceId = selectedMovement?.recurrence_occurrence?.id
    let active = true

    void Promise.resolve()
      .then(() => {
        if (!occurrenceId || finance.data.recurrences.length === 0) {
          if (active) setSelectedRecurrenceOccurrence(undefined)
          return undefined
        }

        return Promise.all(
          finance.data.recurrences.map((schedule) => fetchRecurrenceOccurrences(schedule.id)),
        ).then((collections) => {
          if (active) {
            setSelectedRecurrenceOccurrence(
              collections.flat().find((occurrence) => occurrence.id === occurrenceId),
            )
          }
        })
      })
      .catch(() => {
        if (active) setSelectedRecurrenceOccurrence(undefined)
      })

    return () => {
      active = false
    }
  }, [selectedMovement?.id, selectedMovement?.recurrence_occurrence?.id, finance.data.recurrences])

  function confirmDiscardOpenOverlay(onDiscard: () => void): boolean {
    const hasOpenForm = Boolean(activeForm || editingOperation)
    if (!hasOpenForm) {
      setSelectedMovement(null)
      return true
    }
    setDiscardAction(() => onDiscard)
    return false
  }

  function discardFormAndContinue() {
    const action = discardAction
    setDiscardAction(null)
    setActiveForm(null)
    setEditingOperation(null)
    setSelectedMovement(null)
    action?.()
  }

  function resetPageMonthOnEntry(page: string) {
    const month = currentMonthKey()
    if (page === 'Movimentos') {
      periodMonthFollowsCurrent.current = true
      setPeriodMonth(month)
    } else if (page === 'Rota') {
      routeMonthFollowsCurrent.current = true
      setRouteMonth(month)
    } else if (page === 'Relatórios') {
      reportsMonthFollowsCurrent.current = true
      setReportsMonth(month)
    }
  }

  function applyNavigation(page: string) {
    if (page === 'Cartões') setCardListNavigationRequest((request) => request + 1)
    resetPageMonthOnEntry(page)
    setActiveKey(page)
  }

  function navigateTo(page: string) {
    // Fecha overlays transitórios antes de trocar a árvore da página.
    setMorePagesOpen(false)
    setAddMenuOpen(false)
    setAccountMenuOpen(false)
    if (page === activeKey) return
    if (!confirmDiscardOpenOverlay(() => applyNavigation(page))) return
    applyNavigation(page)
  }

  function changeRouteMonth(month: string) {
    routeMonthFollowsCurrent.current = month === currentMonthKey()
    setRouteMonth(month)
  }

  useEffect(() => {
    const syncCurrentMonths = () => {
      if (document.visibilityState === 'hidden') return
      const month = currentMonthKey()
      if (periodMonthFollowsCurrent.current) setPeriodMonth(month)
      if (routeMonthFollowsCurrent.current) setRouteMonth(month)
      if (reportsMonthFollowsCurrent.current) setReportsMonth(month)
    }

    const intervalId = window.setInterval(syncCurrentMonths, 60_000)
    window.addEventListener('focus', syncCurrentMonths)
    document.addEventListener('visibilitychange', syncCurrentMonths)

    return () => {
      window.clearInterval(intervalId)
      window.removeEventListener('focus', syncCurrentMonths)
      document.removeEventListener('visibilitychange', syncCurrentMonths)
    }
  }, [])

  useEffect(() => {
    if (!accountMenuOpen) return

    const updatePosition = () => {
      const anchor = accountMenuAnchorRef.current
      if (!anchor) return

      const viewportWidth = window.innerWidth
      const viewportHeight = window.innerHeight
      const width = Math.min(240, viewportWidth - 24)
      const height = accountMenuPopoverRef.current?.getBoundingClientRect().height ?? 112
      const rect = anchor.getBoundingClientRect()
      let left: number
      let top: number

      if (sidebarOpen) {
        left = rect.left
        top = rect.top - height - 8
        if (top < 12) top = rect.bottom + 8
      } else {
        left = rect.right + 12
        if (left + width > viewportWidth - 12) left = rect.left - width - 12
        top = rect.bottom - height
      }

      left = Math.max(12, Math.min(left, viewportWidth - width - 12))
      top = Math.max(12, Math.min(top, viewportHeight - height - 12))
      setAccountMenuPosition({ top, left, width })
    }

    const handleOutsidePointer = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (accountMenuAnchorRef.current?.contains(target) || accountMenuPopoverRef.current?.contains(target)) return
      setAccountMenuOpen(false)
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAccountMenuOpen(false)
        accountMenuAnchorRef.current?.querySelector('button')?.focus()
      }
    }

    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    document.addEventListener('pointerdown', handleOutsidePointer)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
      document.removeEventListener('pointerdown', handleOutsidePointer)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [accountMenuOpen, sidebarOpen])

  if (authLoading && user === null) {
    return <Stack className="auth-screen" backgroundColor="#f7f9fc" minHeight="100vh" style={{ justifyContent: 'center', alignItems: 'center' }}><Text color="#667085">A verificar a sessão…</Text></Stack>
  }

  if (user === null) return <LoginScreen />

  const movements = dashboard.data?.recent_operations ?? []
  const dashboardCards = finance.data.cards
  const dashboardInvoices = finance.data.invoices

  const [selectedYear, selectedMonth] = dashboardMonth.split('-').map(Number)
  const selectedDate = new Date(selectedYear, selectedMonth - 1, 1)
  const periodLabel = new Intl.DateTimeFormat('pt-PT', { month: 'long', year: 'numeric' }).format(selectedDate)
  const todayLabel = new Intl.DateTimeFormat('pt-PT', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date())
  const periodIncome = dashboard.data?.income ?? '0.0000'
  const periodExpenses = dashboard.data?.expenses ?? '0.0000'
  const dashboardCategories = (dashboard.data?.categories ?? []).map((category) => ({
    name: category.name,
    amount: formatMoney(category.amount, currencySymbol),
    percentage: category.percentage,
  }))
  const activeAccounts = finance.data.accounts.filter((account) => account.status === 'ACTIVE')
  const availableBalance = activeAccounts.every((account) => account.current_balance !== null && account.current_balance !== undefined)
    ? sumAmounts(activeAccounts.map((account) => account.current_balance ?? '0.0000'))
    : null
  const displayAvailableBalance = availableBalance === null ? null : formatMoney(availableBalance, currencySymbol)
  const period = { label: periodLabel, date: todayLabel }
  const dashboardLoading = finance.loading || dashboard.loading
  const displayPeriod = {
    label: periodLabel,
    shortLabel: new Intl.DateTimeFormat('pt-PT', { month: 'short', year: '2-digit' }).format(selectedDate),
    date: todayLabel,
    income: dashboardLoading ? 'A carregar…' : '+ ' + formatMoney(periodIncome, currencySymbol),
    expenses: dashboardLoading ? 'A carregar…' : '− ' + formatMoney(periodExpenses, currencySymbol),
  }

  function toggleSidebar() {
    setSidebarOpen((value) => {
      const next = !value
      try { window.localStorage.setItem('orbe.sidebar.open', String(next)) } catch { /* storage opcional */ }
      return next
    })
  }

  const navigation = [
    { icon: 'home' as AppIconName, label: 'Início' },
    { icon: 'activity' as AppIconName, label: 'Movimentos' },
    { icon: 'route' as AppIconName, label: 'Rota' },
    { icon: 'wallet' as AppIconName, label: 'Contas' },
    { icon: 'more' as AppIconName, label: 'Mais' },
  ]
  const morePages = [
    { icon: 'creditCard' as AppIconName, label: 'Cartões' },
    { icon: 'activity' as AppIconName, label: 'Relatórios' },
    { icon: 'settings' as AppIconName, label: 'Configurações' },
  ]
  const sidebarGroups = [
    { title: 'Principal', pages: navigation.filter((item) => ['Início', 'Movimentos', 'Rota'].includes(item.label)) },
    { title: 'Gestão financeira', pages: [{ icon: 'wallet' as AppIconName, label: 'Contas' }, ...morePages.slice(0, 1)] },
    { title: 'Ferramentas', pages: morePages.slice(1) },
  ]

  function notify(message: string, duration = 2400) {
    setFeedback(message)
    window.setTimeout(() => setFeedback(''), duration)
  }

  function getInstallmentRequestKey(action: string, entityId: number, payloadFingerprint = '') {
    const mapKey = action + ':' + entityId + ':' + payloadFingerprint
    const existing = installmentRequestKeys.current.get(mapKey)
    if (existing) return existing
    const generated = action + '-' + (window.crypto?.randomUUID?.() ?? Date.now() + '-' + Math.random().toString(36).slice(2))
    installmentRequestKeys.current.set(mapKey, generated)
    return generated
  }

  function clearInstallmentRequestKey(action: string, entityId: number, payloadFingerprint = '') {
    installmentRequestKeys.current.delete(action + ':' + entityId + ':' + payloadFingerprint)
  }

  async function confirmPendingOperation(operationId: number, accountId: number, effectiveAt: string) {
    await confirmOperation(operationId, { account_id: accountId, effective_at: effectiveAt })
    setMovementRefreshVersion((version) => version + 1)
    finance.refresh()
    setFinancialReadModelVersion((version) => version + 1)
    dashboard.refresh()
    notify('Movimento confirmado como realizado.')
  }

  async function deletePendingMovement(operationId: number) {
    await deletePendingOperation(operationId)
    setSelectedMovement(null)
    setMovementRefreshVersion((version) => version + 1)
    finance.refresh()
    setFinancialReadModelVersion((version) => version + 1)
    dashboard.refresh()
    notify('Movimento pendente eliminado.')
  }

  async function annulMovement(operationId: number, operationType: 'EXPENSE' | 'INCOME') {
    const key = getInstallmentRequestKey('operation-annulment', operationId)
    await annulOperation(operationId, key)
    clearInstallmentRequestKey('operation-annulment', operationId)
    setSelectedMovement(null)
    setMovementRefreshVersion((version) => version + 1)
    finance.refresh()
    setFinancialReadModelVersion((version) => version + 1)
    dashboard.refresh()
    notify(operationType === 'INCOME'
      ? 'Recebimento anulado: foi criada uma despesa de igual valor na mesma conta.'
      : 'Pagamento anulado: foi criado um rendimento de igual valor na mesma conta.')
  }

  async function payAccountInstallment(installmentId: number, accountId: number, paidAt: string) {
    const key = getInstallmentRequestKey('installment-pay', installmentId, accountId + ':' + paidAt)
    await payInstallment(installmentId, { account_id: accountId, paid_at: paidAt, idempotency_key: key })
    clearInstallmentRequestKey('installment-pay', installmentId, accountId + ':' + paidAt)
    setSelectedMovement(null)
    setMovementRefreshVersion((version) => version + 1)
    finance.refresh()
    setFinancialReadModelVersion((version) => version + 1)
    dashboard.refresh()
    notify('Prestação paga. Os movimentos, saldos e projeções foram atualizados.')
  }

  async function reverseAccountInstallmentPayment(installmentId: number) {
    const key = getInstallmentRequestKey('installment-reverse', installmentId)
    await reverseInstallmentPayment(installmentId, key)
    clearInstallmentRequestKey('installment-reverse', installmentId)
    setSelectedMovement(null)
    setMovementRefreshVersion((version) => version + 1)
    finance.refresh()
    setFinancialReadModelVersion((version) => version + 1)
    dashboard.refresh()
    notify('Pagamento revertido. A prestação voltou a ficar pendente.')
  }

  async function updateAccountInstallmentPlan(planId: number, remainingAmount: string, nextDueAt: string) {
    const key = getInstallmentRequestKey('installment-plan-update', planId, remainingAmount + ':' + nextDueAt)
    await updateInstallmentPlan(planId, { remaining_amount: remainingAmount, next_due_at: nextDueAt, idempotency_key: key })
    clearInstallmentRequestKey('installment-plan-update', planId, remainingAmount + ':' + nextDueAt)
    setSelectedMovement(null)
    setMovementRefreshVersion((version) => version + 1)
    finance.refresh()
    setFinancialReadModelVersion((version) => version + 1)
    dashboard.refresh()
    notify('Prestações futuras atualizadas. Os pagamentos anteriores foram preservados.')
  }

  async function confirmRecurrenceOccurrence(occurrenceId: number, accountId: number, effectiveAt: string) {
    await materializeRecurrenceOccurrence(occurrenceId, { account_id: accountId, effective_at: effectiveAt })
    setSelectedMovement(null)
    setSelectedRecurrenceOccurrence(undefined)
    setMovementRefreshVersion((version) => version + 1)
    finance.refresh()
    setFinancialReadModelVersion((version) => version + 1)
    dashboard.refresh()
    notify('Ocorrência recorrente confirmada como realizada.')
  }

  async function updateRecurrenceOccurrenceAction(
    occurrenceId: number,
    input: { amount: string; category_id: number; description: string; scheduled_at?: string },
    andFollowing: boolean,
  ) {
    await updateRecurrenceOccurrence(occurrenceId, input, andFollowing)
    setSelectedMovement(null)
    setSelectedRecurrenceOccurrence(undefined)
    setMovementRefreshVersion((version) => version + 1)
    finance.refresh()
    setFinancialReadModelVersion((version) => version + 1)
    dashboard.refresh()
    notify(andFollowing ? 'Esta ocorrência e as seguintes foram atualizadas.' : 'Ocorrência atualizada.')
  }

  async function cancelRecurrenceOccurrenceAction(occurrenceId: number, andFollowing: boolean) {
    await cancelRecurrenceOccurrence(occurrenceId, andFollowing)
    setSelectedMovement(null)
    setSelectedRecurrenceOccurrence(undefined)
    setMovementRefreshVersion((version) => version + 1)
    finance.refresh()
    setFinancialReadModelVersion((version) => version + 1)
    dashboard.refresh()
    notify(andFollowing ? 'Esta ocorrência e as seguintes foram canceladas.' : 'Ocorrência cancelada.')
  }

  async function cancelPurchase(purchaseId: number, idempotencyKey: string) {
    await cancelCardPurchase(purchaseId, idempotencyKey)
    setSelectedMovement(null)
    setMovementRefreshVersion((version) => version + 1)
    finance.refresh()
    setFinancialReadModelVersion((version) => version + 1)
    dashboard.refresh()
    notify('Compra anulada. As faturas foram atualizadas.', 4000)
  }

  async function refundPurchase(purchaseId: number, input: PurchaseRefundInput) {
    await refundCardPurchase(purchaseId, input)
    setSelectedMovement(null)
    setMovementRefreshVersion((version) => version + 1)
    finance.refresh()
    setFinancialReadModelVersion((version) => version + 1)
    dashboard.refresh()
    notify('Devolução registada. Os valores financeiros foram atualizados.', 4000)
  }

  async function cancelPurchaseRefund(refundId: number) {
    try {
      await cancelCardPurchaseRefund(refundId)
      setMovementRefreshVersion((version) => version + 1)
      finance.refresh()
      setFinancialReadModelVersion((version) => version + 1)
      dashboard.refresh()
      notify('Devolução anulada. Os valores financeiros foram restaurados.', 4000)
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Não foi possível anular a devolução.', 5000)
      throw error
    }
  }

  async function handleLogout() {
    setLogoutError(null)
    try {
      await logout()
    } catch {
      const message = 'Não foi possível terminar a sessão. Tenta novamente.'
      setLogoutError(message)
      notify(message)
    }
  }

  function toggleTheme() {
    const resolved = document.documentElement.dataset.theme
    setTheme(resolved === 'dark' ? 'light' : 'dark')
  }

  function openForm(kind: 'expense' | 'income' | 'transfer') {
    setEditingOperation(null)
    setActiveForm(kind)
  }

  function openEditOperation(operation: Operation) {
    setSelectedMovement(null)
    setActiveForm(null)
    setEditingOperation(operation)
  }

  async function cancelTransferOperation(transferId: number) {
    await cancelTransfer(transferId)
    setMovementRefreshVersion((version) => version + 1)
    finance.refresh()
    setFinancialReadModelVersion((version) => version + 1)
    dashboard.refresh()
    notify('Transferência cancelada. Os saldos das contas foram atualizados.', 4000)
  }

  function openPurchaseInCards(cardId: number, invoiceId: number, purchaseId: number) {
    setSelectedMovement(null)
    setCardPurchaseNavigation({ cardId, invoiceId, purchaseId })
    setCardListNavigationRequest((request) => request + 1)
    setActiveKey('Cartões')
  }

  function openMovementDetails(operation: Operation) {
    setEditingOperation(null)
    const targetMonth = activeKey === 'Rota' ? routeMonth : periodMonth
    const allocations = operation.purchase_allocations ?? []
    const matchingAllocation = allocations.find((allocation) => {
      const invoice = allocation.invoice
      if (!invoice) return false
      return invoice.period_end.slice(0, 7) === targetMonth
    })
    setSelectedMovementInvoiceId(matchingAllocation?.invoice_id ?? allocations[0]?.invoice_id ?? null)
    setSelectedMovement(operation)
  }

  function handleAddFabClick() {
    setAddMenuOpen((value) => !value)
  }

  const fabActions = activeKey === 'Contas'
    ? [{ label: 'Nova conta', icon: 'wallet' as AppIconName, kind: 'unavailable' as const, message: 'A criação de contas será disponibilizada na fase de formulários.' }]
    : activeKey === 'Cartões'
      ? [{ label: 'Novo cartão', icon: 'wallet' as AppIconName, kind: 'card' as const }]
      : ['Relatórios', 'Configurações'].includes(activeKey)
        ? [{ label: 'Sem ações de criação nesta página', icon: 'wallet' as AppIconName, kind: 'unavailable' as const, message: activeKey === 'Relatórios' ? 'A criação de relatórios ainda não está disponível.' : 'As Configurações não têm ações de criação.' }]
        : [
            { label: 'Novo gasto', icon: 'expense' as AppIconName, kind: 'expense' as const },
            { label: 'Novo rendimento', icon: 'income' as AppIconName, kind: 'income' as const },
            { label: 'Nova transferência', icon: 'transfer' as AppIconName, kind: 'transfer' as const },
          ]

  function changeMovementMonth(value: string) {
    periodMonthFollowsCurrent.current = value === currentMonthKey()
    setPeriodMonth(value)
  }

  function changeReportsMonth(value: string) {
    const currentMonth = currentMonthKey()
    if (value > currentMonth) {
      reportsMonthFollowsCurrent.current = true
      setReportsMonth(currentMonth)
      notify('Os relatórios só estão disponíveis até ao mês atual. Os meses futuros ficam disponíveis quando começarem.')
      return
    }
    reportsMonthFollowsCurrent.current = value === currentMonth
    setReportsMonth(value)
  }

  return (
    <AppShell>
      <FinanceStatus loading={finance.loading} error={finance.error} authenticated={user !== null} />
        <div className="desktop-layout">
          <Stack className={`desktop-sidebar ${sidebarOpen ? 'expanded' : 'collapsed'}`} borderRightWidth={1} borderRightColor="var(--orbe-border)">
            <Row style={{ justifyContent: sidebarOpen ? 'space-between' : 'center', alignItems: 'center' }} marginBottom="var(--orbe-space-6)">
              {sidebarOpen ? <Text className="desktop-sidebar-brand" fontSize={28} fontWeight="800">Orbe</Text> : null}
              <Button className="desktop-sidebar-collapse-button" onPress={toggleSidebar} aria-label={sidebarOpen ? 'Recolher menu' : 'Expandir menu'} borderWidth={1} backgroundColor="var(--orbe-bg)">
                <AppIcon name={sidebarOpen ? 'chevronLeft' : 'chevronRight'} size={18} />
              </Button>
            </Row>
            <Stack className="desktop-sidebar-navigation" gap={18} flex={1}>
              {sidebarGroups.map((group) => <Stack key={group.title} className="sidebar-nav-group" gap={7}>
                {sidebarOpen ? <Text className="sidebar-group-title">{group.title.toUpperCase()}</Text> : null}
                {group.pages.map((item) => <Button key={item.label} onPress={() => navigateTo(item.label)} aria-label={item.label} aria-current={activeKey === item.label ? 'page' : undefined} className="sidebar-nav-button" justifyContent={sidebarOpen ? 'flex-start' : 'center'} backgroundColor={activeKey === item.label ? 'color-mix(in srgb, var(--orbe-teal) 13%, var(--orbe-surface))' : 'transparent'}>
                  <Row className="sidebar-nav-row" width="100%" style={{ alignItems: 'center' }}><AppIcon name={item.icon} size={sidebarOpen ? 18 : 20} strokeWidth={2} />{sidebarOpen ? <Text>{item.label}</Text> : null}</Row>
                </Button>)}
              </Stack>)}
            </Stack>
            <Stack className="sidebar-footer" gap={8} borderTopWidth={1}>
              <Button onPress={() => notify("Não existem notificações novas")} aria-label="Notificações" className="sidebar-footer-action" justifyContent={sidebarOpen ? 'flex-start' : 'center'}>
                <Row alignItems="center" gap={10}><AppIcon name="bell" size={20} strokeWidth={2} />{sidebarOpen ? <Text fontSize={13}>Notificações</Text> : null}</Row>
              </Button>
              <Button onPress={() => void handleLogout()} aria-label="Terminar sessão" title="Terminar sessão" className="sidebar-footer-action sidebar-logout-action" justifyContent={sidebarOpen ? 'flex-start' : 'center'} disabled={authLoading}>
                <Row alignItems="center" gap={10}><AppIcon name="logout" size={20} strokeWidth={2} />{sidebarOpen ? <Text fontSize={13}>Terminar sessão</Text> : null}</Row>
              </Button>
              <Stack className="account-menu" alignItems={sidebarOpen ? "stretch" : "center"}>
                <span ref={accountMenuAnchorRef} className="account-menu-anchor">
                  <Button className="sidebar-profile-button sidebar-footer-action" onPress={() => setAccountMenuOpen((value) => !value)} aria-label="Abrir perfil" aria-expanded={accountMenuOpen} justifyContent={sidebarOpen ? 'flex-start' : 'center'} backgroundColor={accountMenuOpen ? 'color-mix(in srgb, var(--orbe-muted) 10%, var(--orbe-surface))' : 'transparent'}>
                    <Row className="sidebar-profile-copy" alignItems="center" gap={10} width="100%"><AppIcon name="user" size={20} strokeWidth={2} />{sidebarOpen ? <Stack className="sidebar-profile-name-wrap" gap={2} alignItems="flex-start"><Text className="sidebar-profile-name" fontSize={13} fontWeight="700">{user.name}</Text></Stack> : null}</Row>
                  </Button>
                </span>
                {accountMenuOpen && typeof document !== 'undefined' ? createPortal(
                  <div
                    ref={accountMenuPopoverRef}
                    className="sidebar-account-popover"
                    role="menu"
                    aria-label="Menu da conta"
                    style={{ top: accountMenuPosition.top, left: accountMenuPosition.left, width: accountMenuPosition.width }}
                  >
                    <div className="sidebar-account-popover-header">
                      <span className="sidebar-account-avatar"><AppIcon name="user" size={18} /></span>
                      <span className="sidebar-account-identity">
                        <strong title={user.name}>{user.name}</strong>
                        <small>Conta Orbe</small>
                      </span>
                    </div>
                    <button
                      className="sidebar-account-menu-action"
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false)
                        setLogoutError(null)
                        void logout().catch(() => setLogoutError("Não foi possível terminar a sessão. Tenta novamente."))
                      }}
                      disabled={authLoading}
                    >
                      <AppIcon name="logout" size={17} />
                      <span>Terminar sessão</span>
                    </button>
                  </div>,
                  document.body,
                ) : null}
              </Stack>
            </Stack>
          </Stack>

          <Stack className={`main-content ${activeKey === 'Movimentos' ? 'movements-mode' : ''} ${activeKey === 'Rota' ? 'route-mode' : ''} ${activeKey === 'Contas' ? 'accounts-mode' : ''} ${activeKey === 'Cartões' ? 'cards-mode' : ''} ${activeKey === 'Relatórios' ? 'reports-mode' : ''} ${activeKey === 'Configurações' ? 'settings-mode' : ''}`} flex={1}>
            <DesktopPageFrame>
            {activeKey === 'Contas' ? <AccountsPage accounts={finance.data.accounts} loading={finance.loading} error={finance.error} /> : null}
            {activeKey === 'Cartões' ? <CardsPage key={cardListNavigationRequest} registrationOpen={cardRegistrationOpen} onRegistrationClose={() => setCardRegistrationOpen(false)} onListViewChange={handleCardsListViewChange} initialPurchaseNavigation={cardPurchaseNavigation} onPurchaseNavigationHandled={() => { setCardPurchaseNavigation(null); window.history.replaceState({}, '', window.location.pathname) }} cards={finance.data.cards} accounts={finance.data.accounts} loading={finance.loading} error={finance.error} onNavigateToMovements={() => navigateTo('Movimentos')} onPaymentComplete={() => { finance.refresh(); setFinancialReadModelVersion((version) => version + 1) }} onCancelPurchase={cancelPurchase} onRefundPurchase={refundPurchase} onCancelRefund={cancelPurchaseRefund} onViewOperation={openMovementDetails} /> : null}
            {activeKey === 'Rota' && !isMobileViewport ? <FinancialRoutePage accounts={finance.data.accounts} categories={finance.data.categories} onConfirmOperation={confirmPendingOperation} onEditOperation={openEditOperation} onViewOperation={openMovementDetails} onNavigateToMovements={() => navigateTo('Movimentos')} loading={finance.loading} error={finance.error} month={routeMonth} onMonthChange={changeRouteMonth} refreshKey={financialReadModelVersion} /> : null}
            {activeKey === 'Relatórios' ? <ReportsPage month={reportsMonth} onMonthChange={changeReportsMonth} onHelpClick={() => setHelpPage('reports')} /> : null}
            {activeKey === 'Configurações' ? <SettingsPage user={user} categories={finance.data.categories} onCategoriesChanged={finance.refresh} /> : null}
            {activeKey === 'Movimentos' ? <MovementsPage refreshVersion={movementRefreshVersion} accounts={finance.data.accounts} month={periodMonth} onMonthChange={changeMovementMonth} onViewOperation={openMovementDetails} onHelpClick={() => setHelpPage('movements')} onNavigateToRoute={() => navigateTo('Rota')} /> : null}
            {activeKey === 'Início' ? <DashboardPage period={period} userName={user.name} availableBalance={displayAvailableBalance} displayPeriod={displayPeriod} month={dashboardMonth} currencySymbol={currencySymbol} movements={movements} onViewReport={() => { changeReportsMonth(dashboardMonth); navigateTo('Relatórios') }} categories={dashboardCategories} loading={dashboardLoading} cards={dashboardCards} invoices={dashboardInvoices} setActiveKey={navigateTo} authError={authError ?? dashboard.error} logoutError={logoutError} onHelpClick={() => setHelpPage('dashboard')} /> : null}
            </DesktopPageFrame>
          </Stack>
        </div>
        {activeKey === 'Cartões' ? <MobilePageFrame className="cards-mobile-shell"><CardsPage key={cardListNavigationRequest} registrationOpen={cardRegistrationOpen} onRegistrationClose={() => setCardRegistrationOpen(false)} onListViewChange={handleCardsListViewChange} initialPurchaseNavigation={cardPurchaseNavigation} onPurchaseNavigationHandled={() => setCardPurchaseNavigation(null)} cards={finance.data.cards} accounts={finance.data.accounts} loading={finance.loading} error={finance.error} onNavigateToMovements={() => navigateTo('Movimentos')} onPaymentComplete={() => { finance.refresh(); setFinancialReadModelVersion((version) => version + 1) }} onCancelPurchase={cancelPurchase} onRefundPurchase={refundPurchase} onCancelRefund={cancelPurchaseRefund} /></MobilePageFrame> : activeKey === 'Contas' ? <MobilePageFrame className="accounts-mobile-shell"><AccountsPage accounts={finance.data.accounts} loading={finance.loading} error={finance.error} /></MobilePageFrame> : activeKey === 'Movimentos' ? <MobilePageFrame className="movements-mobile-shell"><MovementsPage refreshVersion={movementRefreshVersion} accounts={finance.data.accounts} month={periodMonth} onMonthChange={changeMovementMonth} onViewOperation={openMovementDetails} onHelpClick={() => setHelpPage('movements')} onNavigateToRoute={() => navigateTo('Rota')} /></MobilePageFrame> : activeKey === 'Rota' && isMobileViewport ? <MobilePageFrame className="route-mobile-shell"><FinancialRoutePage accounts={finance.data.accounts} categories={finance.data.categories} onConfirmOperation={confirmPendingOperation} onEditOperation={openEditOperation} onViewOperation={openMovementDetails} onNavigateToMovements={() => navigateTo('Movimentos')} loading={finance.loading} error={finance.error} month={routeMonth} onMonthChange={changeRouteMonth} refreshKey={financialReadModelVersion} /></MobilePageFrame> : activeKey === 'Rota' ? null : activeKey === 'Relatórios' ? <MobilePageFrame className="reports-mobile-shell"><ReportsPage month={reportsMonth} onMonthChange={changeReportsMonth} onHelpClick={() => setHelpPage('reports')} /></MobilePageFrame> : activeKey === 'Configurações' ? <MobilePageFrame><SettingsPage user={user} categories={finance.data.categories} onCategoriesChanged={finance.refresh} /></MobilePageFrame> : <MobilePageFrame className="mobile-dashboard-shell"><MobileDashboard period={displayPeriod} availableBalance={displayAvailableBalance} month={dashboardMonth} cards={dashboardCards} invoices={dashboardInvoices} setActiveKey={navigateTo} userName={user.name} authError={authError ?? dashboard.error} logoutError={logoutError} onHelpClick={() => setHelpPage('dashboard')} currencySymbol={currencySymbol} movements={movements} onViewReport={() => { changeReportsMonth(periodMonth); navigateTo('Relatórios') }} categories={dashboardCategories} loading={dashboardLoading} /></MobilePageFrame>}
        {feedback ? <Row className="feedback-toast" role="status" aria-live="polite"><Text fontWeight="600">{feedback}</Text></Row> : null}
        <ConfirmDialog open={discardAction !== null} title="Descartar alterações?" description="As alterações feitas neste formulário ainda não foram guardadas. Se saíres agora, serão perdidas." confirmLabel="Sair sem guardar" danger onCancel={() => setDiscardAction(null)} onConfirm={discardFormAndContinue} />
        <div className="mobile-bottom-bar">
          {navigation.map((item) => {
            const isSelected = item.label === 'Mais'
              ? morePagesOpen || morePages.some((page) => page.label === activeKey)
              : !morePagesOpen && activeKey === item.label
            return <button key={item.label} type="button" onClick={() => { if (item.label === 'Mais') { setMorePagesOpen((value) => !value); return } navigateTo(item.label) }} aria-label={item.label} aria-expanded={item.label === 'Mais' ? morePagesOpen : undefined} aria-current={isSelected ? 'page' : undefined} className="mobile-nav-item">
              <Stack gap={4} style={{ alignItems: 'center', justifyContent: 'center' }}><AppIcon name={item.icon} size={18} /><Text fontSize={11} fontWeight="700">{item.label}</Text></Stack>
            </button>
          })}
        </div>
        {morePagesOpen ? <>
          <button className="mobile-more-panel-dismiss" type="button" aria-label="Fechar menu Mais" onClick={() => setMorePagesOpen(false)} />
          <section className="mobile-more-pages-panel" role="menu" aria-label="Menu Mais">
            <h2>Mais</h2>
            <div className="mobile-more-account">
              <span className="mobile-more-account-avatar"><AppIcon name="user" size={18} /></span>
              <span><strong>{user.name}</strong><small>{user.email}</small></span>
            </div>
            {morePages.map((page) => <button key={page.label} className="mobile-more-page-item" type="button" role="menuitem" onClick={() => { navigateTo(page.label) }}><AppIcon name={page.icon} size={18} /><span>{page.label}</span></button>)}
            <button className="mobile-more-page-item mobile-more-theme-action" type="button" role="menuitem" onClick={toggleTheme}><AppIcon name={document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon'} size={18} /><span>{document.documentElement.dataset.theme === 'dark' ? 'Tema claro' : 'Tema escuro'}</span></button>
            <div className="mobile-more-divider" />
            <button className="mobile-more-page-item mobile-more-logout" type="button" role="menuitem" onClick={() => { setMorePagesOpen(false); void handleLogout() }} disabled={authLoading}><AppIcon name="logout" size={18} /><span>Terminar sessão</span></button>
          </section>
        </> : null}
        {addMenuOpen ? <><button className="add-fab-dismiss" type="button" aria-label="Fechar opções de criação" onClick={() => setAddMenuOpen(false)} /><div className="add-fab-menu" role="menu" aria-label={`Criar na página ${activeKey}`}>
          {fabActions.map((action) => <button key={action.label} className="add-fab-menu-item" type="button" role="menuitem" onClick={() => { setAddMenuOpen(false); if (action.kind === 'unavailable') notify(action.message); else if (action.kind === 'card') setCardRegistrationOpen(true); else openForm(action.kind) }}><AppIcon name={action.icon} size={18} color={action.kind === 'expense' ? '#c2415d' : action.kind === 'income' ? '#16805b' : action.kind === 'transfer' ? '#175cd3' : '#667085'} /><span>{action.label}</span></button>)}
        </div></> : null}
        {(!['Início', 'Relatórios', 'Configurações'].includes(activeKey) && (activeKey !== 'Cartões' || cardsListView)) ? <button className="app-add-fab" type="button" onClick={handleAddFabClick} aria-label={`Adicionar na página ${activeKey}`} aria-expanded={addMenuOpen} title={`Adicionar — ${activeKey}`}>
          <AppIcon name="plus" size={26} color="#ffffff" strokeWidth={2.2} />
        </button> : null}
        {activeForm ? <MovementForm kind={activeForm} accounts={finance.data.accounts} cards={finance.data.cards} categories={finance.data.categories} onClose={() => setActiveForm(null)} onSuccess={(message) => { setActiveForm(null); setMovementRefreshVersion((version) => version + 1); finance.refresh(); setFinancialReadModelVersion((version) => version + 1); dashboard.refresh(); notify(message) }} /> : null}
        {editingOperation ? <EditMovementForm operation={editingOperation} accounts={finance.data.accounts} categories={finance.data.categories} onClose={() => setEditingOperation(null)} onSuccess={(message) => { setEditingOperation(null); finance.refresh(); setFinancialReadModelVersion((version) => version + 1); dashboard.refresh(); notify(message) }} /> : null}
        {selectedMovement ? <MovementDetailsModal
          key={selectedMovement.id}
          operation={selectedMovement}
          selectedInvoiceId={selectedMovementInvoiceId}
          accounts={finance.data.accounts}
          invoices={finance.data.invoices}
          categories={finance.data.categories}
          recurrenceOccurrence={selectedRecurrenceOccurrence}
          onClose={() => setSelectedMovement(null)}
          onEditOperation={openEditOperation}
          onConfirmOperation={confirmPendingOperation}
          onConfirmOccurrence={confirmRecurrenceOccurrence}
          onUpdateOccurrence={updateRecurrenceOccurrenceAction}
          onCancelOccurrence={cancelRecurrenceOccurrenceAction}
          onCancelTransfer={cancelTransferOperation}
          onPayInstallment={payAccountInstallment}
          onReverseInstallmentPayment={reverseAccountInstallmentPayment}
          onUpdateInstallmentPlan={updateAccountInstallmentPlan}
          onViewPurchase={openPurchaseInCards}
          onDeletePendingOperation={deletePendingMovement}
          onAnnulOperation={annulMovement}
        /> : null}
        {helpPage ? <PageHelpModal page={helpPage} onClose={closePageHelp} /> : null}
    </AppShell>
  )
}
