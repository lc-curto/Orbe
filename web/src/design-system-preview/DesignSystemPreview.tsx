import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import {
  Alert, Avatar, BottomNavigation, BottomNavigationAction, Box, Button, Card,
  CardContent, Chip, CssBaseline, Dialog, DialogActions, DialogContent, DialogTitle,
  Fab, IconButton, InputAdornment, List, ListItemButton, ListItemIcon,
  ListItemText, Menu, MenuItem, Paper, Select, Stack, TextField, ThemeProvider as MuiThemeProvider,
  ToggleButton, ToggleButtonGroup, Tooltip, Typography, createTheme,
} from '@mui/material'
import { ThemeProvider as OrbeThemeProvider } from '../features/theme/ThemeProvider'
import { useTheme } from '../features/theme/useTheme'
import type { ColorPalette } from '../features/theme/types'
import { AppIcon, type AppIconName } from '../shared/components/AppIcon'
import { AuthProvider } from '../api/AuthProvider'
import { useAuth } from '../api/useAuth'
import { useFinanceData } from '../api/useFinanceData'
import { fetchOperationsPage, fetchOperationsSummary, confirmOperation, materializeRecurrenceOccurrence, cancelTransfer, payInstallment, reverseInstallmentPayment, updateInstallmentPlan, fetchRecurrenceOccurrences, updateRecurrenceOccurrence, cancelRecurrenceOccurrence } from '../api/finance'
import type { Operation, OperationPage, RecurrenceOccurrence } from '../api/types'
import { MovementDetailsModal } from '../features/movements/components/MovementDetailsModal'
import { EditMovementForm } from '../features/movements/components/MovementForm'
import { movementName, movementAccount, stateLabel, purchaseAllocationForMonth, purchaseInstallmentLabelForMonth, groupOperationsByDate } from '../features/movements/utils'
import { formatCurrency } from '../features/currency/formatCurrency'
import { useCurrency } from '../features/currency/useCurrency'
import { CurrencyProvider } from '../features/currency/CurrencyProvider'

type PreviewViewport = 'mobile' | 'tablet' | 'desktop'
const palettes: Array<{ value: ColorPalette; label: string }> = [
  { value: 'obsidian', label: 'Obsidian' }, { value: 'paper', label: 'Paper' },
  { value: 'pulse', label: 'Pulse' }, { value: 'blush', label: 'Blush' },
]
const navigation: Array<{ label: string; icon: AppIconName }> = [
  { label: 'Início', icon: 'home' }, { label: 'Movimentos', icon: 'activity' },
  { label: 'Rota', icon: 'route' }, { label: 'Contas', icon: 'wallet' }, { label: 'Mais', icon: 'more' },
]

function MUIThemeBridge({ children }: { children: ReactNode }) {
  const { theme, colorPalette } = useTheme()
  const muiTheme = useMemo(() => {
    // MUI v9 validates palette colors while creating the theme and cannot
    // parse CSS var() values here. Keep palette values valid CSS colors;
    // live visual tokens remain owned by Orbe CSS variables below.
    const paletteColors: Record<ColorPalette, { light: string; dark: string }> = {
      obsidian: { light: '#2457D6', dark: '#82AAFF' },
      paper: { light: '#52633C', dark: '#B8CC91' },
      pulse: { light: '#5B3DF5', dark: '#B7A7FF' },
      blush: { light: '#A83F70', dark: '#F0A5C5' },
    }
    const dark = theme === 'dark'
    return createTheme({
      cssVariables: true,
      palette: {
        mode: dark ? 'dark' : 'light',
        primary: { main: paletteColors[colorPalette][dark ? 'dark' : 'light'] },
        success: { main: dark ? '#75D6A7' : '#18794E' },
        error: { main: dark ? '#FF9AAA' : '#B4233B' },
        warning: { main: dark ? '#FFD27A' : '#8A5A00' },
        background: {
          default: dark ? '#0B1118' : '#F3F5F8',
          paper: dark ? '#141E29' : '#FFFFFF',
        },
        text: {
          primary: dark ? '#F3F6FA' : '#172334',
          secondary: dark ? '#B5C2D0' : '#536174',
        },
        divider: dark ? '#344454' : '#D8E0EA',
      },
      shape: { borderRadius: 12 },
      typography: {
        fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        button: { textTransform: 'none', fontWeight: 700 },
      },
      components: {
        MuiButton: { styleOverrides: { root: { minHeight: 40, borderRadius: 10, boxShadow: 'none' } } },
        MuiIconButton: { styleOverrides: { root: { borderRadius: 10 } } },
        MuiCard: { styleOverrides: { root: { border: '1px solid var(--orbe-border)', boxShadow: 'none', backgroundImage: 'none', backgroundColor: 'var(--orbe-surface)', color: 'var(--orbe-text)' } } },
        MuiOutlinedInput: { styleOverrides: { root: { backgroundColor: 'var(--orbe-input-surface, var(--orbe-surface))', color: 'var(--orbe-text)' } } },
        MuiChip: { styleOverrides: { root: { fontWeight: 700 } } },
        MuiPaper: { styleOverrides: { root: { backgroundColor: 'var(--orbe-surface)', color: 'var(--orbe-text)' }, rounded: { borderRadius: 16 } } },
      },
    })
  }, [theme, colorPalette])
  return <MuiThemeProvider theme={muiTheme}><CssBaseline />{children}</MuiThemeProvider>
}

function subtractAmounts(left: string, right: string) {
  const units = (value: string) => {
    const [whole = '0', fraction = ''] = value.split('.')
    return BigInt(whole || '0') * 10000n + BigInt((fraction + '0000').slice(0, 4))
  }
  const result = units(left) - units(right)
  const absolute = result < 0n ? -result : result
  return (result < 0n ? '-' : '') + String(absolute / 10000n) + '.' + String(absolute % 10000n).padStart(4, '0')
}
function currentMonthKey() {
  const now = new Date()
  return String(now.getFullYear()) + '-' + String(now.getMonth() + 1).padStart(2, '0')
}

function PreviewContent() {
  const { theme, setTheme, colorPalette, setColorPalette } = useTheme()
  const { user, loading: authLoading } = useAuth()
  const finance = useFinanceData(user)
  const { symbol } = useCurrency()
  const userLabel = user?.name ?? 'Utilizador'
  const userInitials = userLabel.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
  const [month, setMonth] = useState(currentMonthKey)
  const [page, setPage] = useState(1)
  const [reloadVersion, setReloadVersion] = useState(0)
  const [operationsPage, setOperationsPage] = useState<OperationPage | null>(null)
  const [summary, setSummary] = useState<{ income: string; expenses: string } | null>(null)
  const [summaryError, setSummaryError] = useState<string | null>(null)
  const [operationsLoading, setOperationsLoading] = useState(false)
  const [operationsError, setOperationsError] = useState<string | null>(null)
  const [selectedMovement, setSelectedMovement] = useState<Operation | null>(null)
  const [rowMenuAnchorEl, setRowMenuAnchorEl] = useState<HTMLElement | null>(null)
  const [rowMenuOperation, setRowMenuOperation] = useState<Operation | null>(null)
  const [editingOperation, setEditingOperation] = useState<Operation | null>(null)
  const [recurrenceOccurrence, setRecurrenceOccurrence] = useState<RecurrenceOccurrence | undefined>()
  const requestKeys = useRef(new Map<string, string>())
  const [viewport, setViewport] = useState<PreviewViewport>('desktop')
  const [activeFilter, setActiveFilter] = useState('Todos')
  const [typeFilter, setTypeFilter] = useState('ALL')
  const [accountFilter, setAccountFilter] = useState('ALL')
  const [categoryFilter, setCategoryFilter] = useState('ALL')
  const [showFilters, setShowFilters] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [activeNavigation, setActiveNavigation] = useState('Movimentos')
  const [feedback, setFeedback] = useState('')
  const [feedbackSeverity, setFeedbackSeverity] = useState<'success' | 'info' | 'warning' | 'error'>('info')
  const [fabAnchor, setFabAnchor] = useState<HTMLElement | null>(null)
  const [creationType, setCreationType] = useState<'Despesa' | 'Receita' | 'Transferência' | null>(null)
  const [expenseDescription, setExpenseDescription] = useState('')
  const [expenseAmount, setExpenseAmount] = useState('')
  const [expenseCategory, setExpenseCategory] = useState('habitação')
  const [expenseDate, setExpenseDate] = useState('2026-12-17')
  const [expensePayment, setExpensePayment] = useState<'account' | 'card' | ''>('')
  const [expenseAccountMode, setExpenseAccountMode] = useState<'immediate' | 'future' | 'installments' | ''>('')
  const [expenseAccount, setExpenseAccount] = useState('')
  const [expensePlannedAccount, setExpensePlannedAccount] = useState('')
  const [expenseCard, setExpenseCard] = useState('')
  const [expensePurchaseType, setExpensePurchaseType] = useState<'single' | 'installments' | ''>('')
  const [expenseInstallments, setExpenseInstallments] = useState('3')
  const [expenseFirstPaid, setExpenseFirstPaid] = useState(false)
  const [expenseFirstPaidAccount, setExpenseFirstPaidAccount] = useState('')
  const [expenseFirstPaidDate, setExpenseFirstPaidDate] = useState('2026-12-17')
  const [expenseDueDate, setExpenseDueDate] = useState('2026-12-20')
  const [expenseRecurring, setExpenseRecurring] = useState(false)
  const [expenseFrequency, setExpenseFrequency] = useState('MONTHLY')
  const [expenseEndDate, setExpenseEndDate] = useState('')
  const [incomeRecurring, setIncomeRecurring] = useState(false)
  const [incomeFrequency, setIncomeFrequency] = useState('MONTHLY')
  const [incomeEndDate, setIncomeEndDate] = useState('')
  const [expenseNotes, setExpenseNotes] = useState('')
  const [transferAmount, setTransferAmount] = useState('')
  const [transferSource, setTransferSource] = useState('')
  const [transferDestination, setTransferDestination] = useState('')
  const [transferNotes, setTransferNotes] = useState('')
  const fabOpen = Boolean(fabAnchor)
  const notify = (message: string, severity: 'success' | 'info' | 'warning' | 'error' = 'info') => { setFeedback(message); setFeedbackSeverity(severity) }
  const notifyPrototype = () => notify('O formulário de criação ainda é demonstrativo: nenhum dado foi gravado.', 'info')
  const refreshFinancialData = () => { setReloadVersion((version) => version + 1); finance.refresh() }
  const getRequestKey = (action: string, id: number, fingerprint = '') => {
    const key = action + ':' + id + ':' + fingerprint
    const existing = requestKeys.current.get(key)
    if (existing) return existing
    const generated = action + '-' + (window.crypto?.randomUUID?.() ?? (Date.now() + '-' + Math.random().toString(36).slice(2)))
    requestKeys.current.set(key, generated)
    return generated
  }
  const clearRequestKey = (action: string, id: number, fingerprint = '') => { requestKeys.current.delete(action + ':' + id + ':' + fingerprint) }
  const selectedInvoiceId = selectedMovement?.purchase_allocations?.find((allocation) => allocation.invoice?.period_end.startsWith(month))?.invoice_id ?? selectedMovement?.purchase_allocations?.[0]?.invoice_id ?? null

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedSearch(searchTerm), 300)
    return () => window.clearTimeout(timeout)
  }, [searchTerm])
  useEffect(() => {
    const controller = new AbortController()
    void Promise.resolve().then(() => {
      if (controller.signal.aborted) return
      if (authLoading) { setOperationsLoading(true); return }
      if (!user) {
        setOperationsPage(null)
        setOperationsLoading(false)
        setOperationsError('Inicie sessão na aplicação para consultar os seus movimentos reais.')
        return
      }
      setOperationsLoading(true)
      setOperationsError(null)
      const state = activeFilter === 'Pendentes' ? 'PENDING' : activeFilter === 'Realizados' ? 'REALIZED' : activeFilter === 'Cancelados' ? 'CANCELLED' : undefined
      return fetchOperationsPage({ month, page, perPage: 25, state, type: typeFilter === 'ALL' ? undefined : typeFilter, accountId: accountFilter === 'ALL' ? undefined : accountFilter, categoryId: categoryFilter === 'ALL' ? undefined : categoryFilter, search: debouncedSearch }, controller.signal)
        .then((nextPage) => { setOperationsPage(nextPage) })
        .catch((error: unknown) => { if (!controller.signal.aborted) setOperationsError(error instanceof Error ? error.message : 'Não foi possível carregar os movimentos.') })
        .finally(() => { if (!controller.signal.aborted) setOperationsLoading(false) })
    })
    return () => controller.abort()
  }, [month, page, activeFilter, typeFilter, accountFilter, categoryFilter, debouncedSearch, reloadVersion, user, authLoading])

  useEffect(() => {
    const controller = new AbortController()
    void Promise.resolve().then(() => {
      if (controller.signal.aborted) return
      if (authLoading || !user) {
        setSummary(null)
        setSummaryError(authLoading ? null : 'Inicie sessão na aplicação para consultar o resumo financeiro.')
        return
      }
      setSummary(null)
      setSummaryError(null)
      return fetchOperationsSummary(month, controller.signal)
        .then((nextSummary) => { setSummary(nextSummary) })
        .catch((error: unknown) => { if (!controller.signal.aborted) setSummaryError(error instanceof Error ? error.message : 'Não foi possível carregar o resumo financeiro.') })
    })
    return () => controller.abort()
  }, [month, reloadVersion, user, authLoading])

  useEffect(() => {
    const occurrenceId = selectedMovement?.recurrence_occurrence?.id
    let active = true
    void Promise.resolve().then(() => {
      if (!occurrenceId || !finance.data.recurrences.length) { if (active) setRecurrenceOccurrence(undefined); return }
      return Promise.all(finance.data.recurrences.map((schedule) => fetchRecurrenceOccurrences(schedule.id)))
        .then((collections) => { if (active) setRecurrenceOccurrence(collections.flat().find((occurrence) => occurrence.id === occurrenceId)) })
    }).catch(() => { if (active) setRecurrenceOccurrence(undefined) })
    return () => { active = false }
  }, [selectedMovement?.id, selectedMovement?.recurrence_occurrence?.id, finance.data.recurrences])

  const confirmPendingOperation = async (operationId: number, accountId: number, effectiveAt: string) => {
    await confirmOperation(operationId, { account_id: accountId, effective_at: effectiveAt })
    setSelectedMovement(null); refreshFinancialData(); notify('Movimento confirmado como realizado.', 'success')
  }
  const cancelTransferOperation = async (transferId: number) => {
    await cancelTransfer(transferId)
    setSelectedMovement(null); refreshFinancialData(); notify('Transferência cancelada. Os saldos das duas contas foram atualizados.', 'success')
  }
  const payAccountInstallment = async (installmentId: number, accountId: number, paidAt: string) => {
    const fingerprint = accountId + ':' + paidAt
    const key = getRequestKey('installment-pay', installmentId, fingerprint)
    await payInstallment(installmentId, { account_id: accountId, paid_at: paidAt, idempotency_key: key })
    clearRequestKey('installment-pay', installmentId, fingerprint)
    setSelectedMovement(null); refreshFinancialData(); notify('Prestação paga. Os movimentos e saldos foram atualizados.', 'success')
  }
  const reverseAccountInstallmentPayment = async (installmentId: number) => {
    const key = getRequestKey('installment-reverse', installmentId)
    await reverseInstallmentPayment(installmentId, key)
    clearRequestKey('installment-reverse', installmentId)
    setSelectedMovement(null); refreshFinancialData(); notify('Pagamento revertido. A prestação voltou a ficar pendente.', 'success')
  }
  const updateAccountInstallmentPlan = async (planId: number, remainingAmount: string, nextDueAt: string) => {
    const fingerprint = remainingAmount + ':' + nextDueAt
    const key = getRequestKey('installment-plan-update', planId, fingerprint)
    await updateInstallmentPlan(planId, { remaining_amount: remainingAmount, next_due_at: nextDueAt, idempotency_key: key })
    clearRequestKey('installment-plan-update', planId, fingerprint)
    setSelectedMovement(null); refreshFinancialData(); notify('Prestações futuras atualizadas. Os pagamentos anteriores foram preservados.', 'success')
  }
  const confirmOccurrence = async (occurrenceId: number, accountId: number, effectiveAt: string) => {
    await materializeRecurrenceOccurrence(occurrenceId, { account_id: accountId, effective_at: effectiveAt })
    setSelectedMovement(null); refreshFinancialData(); notify('Ocorrência recorrente confirmada como realizada.', 'success')
  }
  const updateOccurrence = async (occurrenceId: number, input: { amount: string; category_id: number; description: string; scheduled_at?: string }, andFollowing: boolean) => {
    await updateRecurrenceOccurrence(occurrenceId, input, andFollowing)
    setSelectedMovement(null); refreshFinancialData(); notify('Ocorrência atualizada.', 'success')
  }
  const cancelOccurrence = async (occurrenceId: number, andFollowing: boolean) => {
    await cancelRecurrenceOccurrence(occurrenceId, andFollowing)
    setSelectedMovement(null); refreshFinancialData(); notify(andFollowing ? 'Esta ocorrência e as seguintes foram canceladas.' : 'Ocorrência cancelada.', 'success')
  }
  const visibleOperations = [
    ...(operationsPage?.items ?? []),
    ...(operationsPage?.reconstructed_items ?? []).map((item) => ({
      id: item.id, operation_type: item.operation_type, state: item.state, amount: item.amount,
      description: item.description, transaction_at: item.transaction_at, effective_at: item.effective_at,
      is_opening_balance_reconstruction: true, installment_number: item.installment_number,
      installments_count: item.installments_count, purchase_amount: item.purchase_amount,
      card_name: item.card_name, invoice_id: item.invoice_id, invoice_period: item.invoice_period,
    } as Operation)),
  ]
  const movementGroups = groupOperationsByDate(visibleOperations, month)
  const openPurchaseInvoice = (cardId: number, invoiceId: number, purchaseId: number) => {
    window.location.assign('/?orbePage=Cartões&cardId=' + cardId + '&invoiceId=' + invoiceId + '&purchaseId=' + purchaseId)
  }
  const openCreation = (type: 'Despesa' | 'Receita' | 'Transferência') => { setCreationType(type); setFabAnchor(null) }
  const closeCreation = () => setCreationType(null)
  const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark')
  return (
    <Box component="main" className="ds-preview-root" sx={{ color: 'var(--orbe-text)' }}>
      <Paper component="header" square elevation={0} className="ds-preview-toolbar" sx={{ borderBottom: '1px solid var(--orbe-border)' }}>
        <Stack direction="row" className="ds-preview-brand" sx={{ alignItems: "center", gap: 1.5 }}>
          <Box className="ds-brand-mark">O</Box>
          <Box><Typography sx={{ fontWeight: 800 }}>Orbe</Typography><Typography variant="caption" color="text.secondary">Design System · Protótipo MUI</Typography></Box>
        </Stack>
        <Stack direction="row" className="ds-preview-controls" sx={{ alignItems: "center", gap: 1.5 }}>
          <ToggleButtonGroup size="small" exclusive value={viewport} onChange={(_, value: PreviewViewport | null) => value && setViewport(value)} aria-label="Simular largura do dispositivo">
            <ToggleButton value="mobile">Mobile</ToggleButton><ToggleButton value="tablet">Tablet</ToggleButton><ToggleButton value="desktop">Desktop</ToggleButton>
          </ToggleButtonGroup>
          <Stack direction="row" className="ds-palette-control" sx={{ alignItems: "center", gap: 1 }}>
            <Typography variant="caption" color="text.secondary">Identidade</Typography>
            <Select native size="small" value={colorPalette} onChange={(event) => setColorPalette(event.target.value as ColorPalette)} inputProps={{ 'aria-label': 'Identidade visual' }}>
              {palettes.map((palette) => <option key={palette.value} value={palette.value}>{palette.label}</option>)}
            </Select>
          </Stack>
          <Button variant="outlined" size="small" startIcon={<AppIcon name={theme === 'dark' ? 'sun' : 'moon'} size={17} />} onClick={toggleTheme}>{theme === 'dark' ? 'Claro' : 'Escuro'}</Button>
        </Stack>
      </Paper>

      <Box component="section" className={`ds-preview-stage ds-preview-stage--${viewport}`} aria-label={`Pré-visualização ${viewport}`}>
        <Box className="ds-app-frame">
          <Box component="aside" className="ds-sidebar" aria-label="Navegação principal">
            <Stack direction="row" className="ds-sidebar-brand" sx={{ alignItems: "center", gap: 1.5 }}><Box className="ds-brand-mark">O</Box><Typography sx={{ fontWeight: 800 }}>Orbe</Typography></Stack>
            <Typography className="ds-nav-caption">PRINCIPAL</Typography>
            {navigation.slice(0, 3).map((item) => <ListItemButton key={item.label} selected={activeNavigation === item.label} onClick={() => setActiveNavigation(item.label)} className="ds-side-link">
              <ListItemIcon><AppIcon name={item.icon} size={18}/></ListItemIcon><ListItemText primary={item.label}/></ListItemButton>)}
            <Typography className="ds-nav-caption ds-nav-caption--spaced">GESTÃO FINANCEIRA</Typography>
            {(['Contas', 'Cartões'] as const).map((label) => <ListItemButton key={label} selected={activeNavigation === label} onClick={() => setActiveNavigation(label)} className="ds-side-link">
              <ListItemIcon><AppIcon name={label === 'Contas' ? 'wallet' : 'creditCard'} size={18}/></ListItemIcon><ListItemText primary={label}/></ListItemButton>)}
            <Stack direction="row" className="ds-sidebar-footer" sx={{ alignItems: "center", gap: 1.2 }}><Avatar sx={{ width: 34, height: 34, bgcolor: 'var(--orbe-surface-muted)', color: 'var(--orbe-text)', fontSize: 11 }}>{userInitials}</Avatar><Box><Typography variant="caption" sx={{ fontWeight: 700, display: "block" }}>{userLabel}</Typography><Typography variant="caption" color="text.secondary">Sessão autenticada</Typography></Box></Stack>
          </Box>

          <Box className="ds-workspace">
            <Stack component="header" direction="row" className="ds-page-header" sx={{ alignItems: "center", justifyContent: "space-between" }}>
              <Box className="ds-page-header-copy"><Typography variant="h5" sx={{ m: 0, fontSize: '28px', lineHeight: 1.2, fontWeight: 800, letterSpacing: '-0.04em' }}>Movimentos</Typography></Box>
              <Stack direction="row" className="ds-header-actions" sx={{ alignItems: "center", gap: 1 }}>
                <Tooltip title="Notificações"><IconButton aria-label="Notificações" onClick={() => notify('Não existem notificações novas.', 'info')} sx={{ border: '1px solid var(--orbe-border)' }}><AppIcon name="bell"/></IconButton></Tooltip>
                <TextField type="month" size="small" value={month} onChange={(event) => { setMonth(event.target.value); setPage(1) }} slotProps={{ htmlInput: { "aria-label": "Mês dos movimentos" } }} className="ds-period-button" />
              </Stack>
            </Stack>

            <Box className="ds-page-content">
              {summaryError && <Alert severity="error" sx={{ mb: 1 }}>{summaryError}</Alert>}
              <Box component="section" className="ds-kpi-grid" aria-label="Resumo financeiro do período">
                <Card className="ds-kpi-card ds-kpi-income">
                  <CardContent sx={{ p: '16px !important' }}>
                    <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                      <Typography className="ds-kpi-label">Receitas</Typography>
                      <Box className="ds-kpi-icon ds-kpi-icon--income"><AppIcon name="income" size={17}/></Box>
                    </Stack>
                    <Typography className="ds-kpi-value ds-positive">{summary ? formatCurrency(summary.income, symbol) : "—"}</Typography>
                    <Typography className="ds-kpi-foot">Total recebido no período</Typography>
                  </CardContent>
                </Card>
                <Card className="ds-kpi-card ds-kpi-expense">
                  <CardContent sx={{ p: '16px !important' }}>
                    <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                      <Typography className="ds-kpi-label">Despesas</Typography>
                      <Box className="ds-kpi-icon ds-kpi-icon--expense"><AppIcon name="expense" size={17}/></Box>
                    </Stack>
                    <Typography className="ds-kpi-value">{summary ? formatCurrency(summary.expenses, symbol) : "—"}</Typography>
                    <Typography className="ds-kpi-foot">Total gasto no período</Typography>
                  </CardContent>
                </Card>
                <Card className="ds-kpi-card ds-kpi-result">
                  <CardContent className="ds-result-content" sx={{ p: '16px !important', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1 }}>
                    <Typography className="ds-kpi-label">Resultado</Typography>
                    <Typography className="ds-kpi-value ds-result-value">{summary ? formatCurrency(subtractAmounts(summary.income, summary.expenses), symbol) : "—"}</Typography>
                    <Typography className="ds-kpi-foot">Receitas menos despesas</Typography>
                  </CardContent>
                </Card>
              </Box>

              <Box component="section" className="ds-movements-section">
                <Paper variant="outlined" className="ds-panel ds-transactions-panel">
                  <Stack direction="row" className="ds-panel-heading" sx={{ alignItems: "flex-start", justifyContent: "space-between", gap: 1.5 }}>
                    <Box><Typography variant="subtitle1" sx={{ fontWeight: 800 }}>Todos os movimentos</Typography><Typography variant="body2" color="text.secondary">Acompanhe as operações financeiras.</Typography></Box>
                    <Typography className="ds-results-count">{operationsPage?.meta.total ?? 0} movimentos</Typography>
                  </Stack>
                  <Stack direction="row" className="ds-list-toolbar" sx={{ alignItems: "center", gap: 1 }}>
                    <TextField fullWidth size="small" type="search" value={searchTerm} onChange={(event) => { setSearchTerm(event.target.value); setPage(1) }} placeholder="Pesquisar movimentos" aria-label="Pesquisar movimentos" slotProps={{ input: { startAdornment: <InputAdornment position="start"><AppIcon name="search" size={17}/></InputAdornment> } }}/>
                    <Tooltip title="Limpar filtros"><IconButton aria-label="Limpar filtros" onClick={() => { setActiveFilter('Todos'); setTypeFilter('ALL'); setAccountFilter('ALL'); setCategoryFilter('ALL'); setSearchTerm(''); setPage(1) }} sx={{ border: '1px solid var(--orbe-border)', borderRadius: 2 }}><AppIcon name="filter" size={16}/></IconButton></Tooltip>
                  </Stack>
                  <ToggleButtonGroup exclusive size="small" value={activeFilter} onChange={(_, value: string | null) => { if (value) { setActiveFilter(value); setPage(1) } }} aria-label="Filtrar movimentos por estado" className="ds-filter-row">
                    {['Todos', 'Pendentes', 'Realizados', 'Cancelados'].map((filter) => <ToggleButton key={filter} value={filter}>{filter}</ToggleButton>)}
                  </ToggleButtonGroup>
                  <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 1, flexWrap: "wrap" }}>
                    <Button size="small" variant="text" startIcon={<AppIcon name="filter" size={16}/>} onClick={() => setShowFilters((value) => !value)} aria-expanded={showFilters}>Filtros {showFilters ? "−" : "+"}</Button>
                    {showFilters && <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ width: "100%" }}>
                      <TextField select size="small" fullWidth label="Tipo" value={typeFilter} onChange={(event) => { setTypeFilter(event.target.value); setPage(1) }}>
                        <MenuItem value="ALL">Todos os tipos</MenuItem><MenuItem value="EXPENSE">Despesa</MenuItem><MenuItem value="INCOME">Receita</MenuItem><MenuItem value="CARD">Cartão de crédito</MenuItem><MenuItem value="TRANSFER">Transferência</MenuItem><MenuItem value="INSTALLMENT">Parcelamento</MenuItem>
                      </TextField>
                      <TextField select size="small" fullWidth label="Conta" value={accountFilter} onChange={(event) => { setAccountFilter(event.target.value); setPage(1) }}>
                        <MenuItem value="ALL">Todas as contas</MenuItem>{finance.data.accounts.map((account) => <MenuItem key={account.id} value={String(account.id)}>{account.name}</MenuItem>)}
                      </TextField>
                      <TextField select size="small" fullWidth label="Categoria" value={categoryFilter} onChange={(event) => { setCategoryFilter(event.target.value); setPage(1) }}>
                        <MenuItem value="ALL">Todas as categorias</MenuItem>{finance.data.categories.map((category) => <MenuItem key={category.id} value={String(category.id)}>{category.name}</MenuItem>)}
                      </TextField>
                    </Stack>}
                  </Stack>
                  {operationsLoading && <Box className="ds-empty-state"><Typography color="text.secondary">A carregar movimentos…</Typography></Box>}
                  {!operationsLoading && operationsError && <Box className="ds-empty-state"><Alert severity="error" action={<Button color="inherit" size="small" onClick={() => setReloadVersion((value) => value + 1)}>Tentar novamente</Button>}>{operationsError}{!user && !authLoading ? <Button color="inherit" size="small" onClick={() => window.location.assign("/")}>Abrir aplicação</Button> : null}</Alert></Box>}
                  {!operationsLoading && !operationsError && movementGroups.length === 0 && <Box className="ds-empty-state"><Typography color="text.secondary">Não existem movimentos para os critérios selecionados.</Typography></Box>}
                  {!operationsLoading && !operationsError && movementGroups.map((group) => <Box component="section" key={group.key} className="ds-movement-day-group" aria-label={"Movimentos de " + group.label}>
                    <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", px: 1.5, py: 1 }}><Typography variant="caption" sx={{ fontWeight: 750, textTransform: "capitalize" }}>{group.label}</Typography><Typography variant="caption" color="text.secondary">{group.operations.length} {group.operations.length === 1 ? "movimento" : "movimentos"}</Typography></Stack>
                    <List disablePadding className="ds-transaction-list">
                      {group.operations.map((operation) => {
                        const purchaseAmount = operation.operation_type === 'PURCHASE' ? purchaseAllocationForMonth(operation, month) : null
                        const amount = purchaseAmount ?? operation.amount
                        const isIncome = operation.operation_type === 'INCOME'
                        const isTransfer = operation.operation_type === 'TRANSFER'
                        const isCardPurchase = operation.operation_type === 'PURCHASE'
                        const icon: AppIconName = isIncome ? 'income' : isTransfer ? 'transfer' : isCardPurchase ? 'creditCard' : 'expense'
                        const installment = isCardPurchase ? purchaseInstallmentLabelForMonth(operation, month) : null
                        const detail = [isCardPurchase ? operation.card_name ?? 'Cartão' : isTransfer ? 'Transferência entre contas' : movementAccount(operation), installment ? 'Prestação ' + installment : null].filter(Boolean).join(' · ')
                        const status = operation.state === 'PARTIAL' ? 'Parcial' : stateLabel(operation.state)
                        const statusColor = operation.state === 'PENDING' ? 'warning' : operation.state === 'CANCELLED' ? 'error' : 'success'
                        const signedAmount = isIncome ? '+ ' + formatCurrency(amount, symbol) : isTransfer ? formatCurrency(amount, symbol) : '− ' + formatCurrency(amount, symbol)
                        return <ListItemButton key={operation.id} onClick={() => setSelectedMovement(operation)} className="ds-transaction-row" aria-label={"Ver detalhes de " + movementName(operation)}>
                          <ListItemIcon><Box className={"ds-transaction-icon ds-transaction-icon--" + (isIncome ? "income" : isTransfer ? "transfer" : "expense")}><AppIcon name={icon} size={18}/></Box></ListItemIcon>
                          <ListItemText primary={movementName(operation)} secondary={detail} className="ds-transaction-copy" />
                          <Stack className="ds-transaction-meta" direction="row" sx={{ alignItems: "center", gap: 0.5 }}><Stack sx={{ alignItems: "flex-end", gap: 0.5 }}><Typography variant="body2" className={isIncome ? "ds-positive" : ""} sx={{ fontWeight: 750 }}>{signedAmount}</Typography><Chip size="small" variant="outlined" color={statusColor} label={status}/></Stack><IconButton size="small" aria-label={"Opções de " + movementName(operation)} onClick={(event) => { event.stopPropagation(); setRowMenuAnchorEl(event.currentTarget); setRowMenuOperation(operation) }}><AppIcon name="more" size={18}/></IconButton></Stack>
                        </ListItemButton>
                      })}
                    </List>
                  </Box>)}
                  <Stack direction="row" sx={{ alignItems: "center", justifyContent: "center", gap: 1, p: 1.5 }}>
                    <Button size="small" disabled={!operationsPage || page <= 1 || operationsLoading} onClick={() => setPage((value) => Math.max(1, value - 1))}>Anterior</Button>
                    <Typography variant="caption" color="text.secondary">Página {operationsPage?.meta.current_page ?? page} de {operationsPage?.meta.last_page ?? 1}</Typography>
                    <Button size="small" disabled={!operationsPage || page >= operationsPage.meta.last_page || operationsLoading} onClick={() => setPage((value) => value + 1)}>Seguinte</Button>
                  </Stack>
                  <Menu anchorEl={rowMenuAnchorEl} open={Boolean(rowMenuAnchorEl)} onClose={() => { setRowMenuAnchorEl(null); setRowMenuOperation(null) }}>
                    {rowMenuOperation && rowMenuOperation.operation_type !== "PURCHASE" && rowMenuOperation.operation_type !== "TRANSFER" && ["EXPENSE", "INCOME"].includes(rowMenuOperation.operation_type) && ["PENDING", "REALIZED"].includes(rowMenuOperation.state) && !rowMenuOperation.installment && !rowMenuOperation.recurrence_occurrence ? <MenuItem onClick={() => { const target = rowMenuOperation; setRowMenuAnchorEl(null); setRowMenuOperation(null); setEditingOperation(target) }}>Editar movimento</MenuItem> : null}
                    {rowMenuOperation && ["EXPENSE", "INCOME"].includes(rowMenuOperation.operation_type) && rowMenuOperation.state === "PENDING" && !rowMenuOperation.installment ? <MenuItem onClick={() => { const target = rowMenuOperation; setRowMenuAnchorEl(null); setRowMenuOperation(null); setSelectedMovement(target) }}>{rowMenuOperation.operation_type === "INCOME" ? "Confirmar recebimento" : "Confirmar pagamento"}</MenuItem> : null}
                    <MenuItem onClick={() => { const target = rowMenuOperation; setRowMenuAnchorEl(null); setRowMenuOperation(null); if (target) setSelectedMovement(target) }}>{rowMenuOperation?.operation_type === "PURCHASE" ? "Ver fatura" : "Ver detalhes"}</MenuItem>
                  </Menu>
                </Paper>
              </Box>
            </Box>
          </Box>

          <BottomNavigation showLabels value={activeNavigation} onChange={(_, value) => setActiveNavigation(value)} className="ds-bottom-nav">
            {navigation.map((item) => <BottomNavigationAction key={item.label} value={item.label} label={item.label} icon={<AppIcon name={item.icon} size={19}/>} />)}
          </BottomNavigation>

          <Box className="ds-fab-wrap">
            <Fab color="primary" aria-label={fabOpen ? 'Fechar criação de movimento' : 'Criar movimento'} aria-haspopup="menu" aria-expanded={fabOpen} onClick={(event) => setFabAnchor(event.currentTarget)}><AppIcon name="plus" size={24}/></Fab>
            <Menu anchorEl={fabAnchor} open={fabOpen} onClose={() => setFabAnchor(null)} anchorOrigin={{ vertical: 'top', horizontal: 'right' }} transformOrigin={{ vertical: 'bottom', horizontal: 'right' }} slotProps={{ paper: { 'aria-label': 'Criar movimento' } }}>
              <MenuItem onClick={() => openCreation('Despesa')}><ListItemIcon><AppIcon name="expense" size={18}/></ListItemIcon>Nova despesa</MenuItem>
              <MenuItem onClick={() => openCreation('Receita')}><ListItemIcon><AppIcon name="income" size={18}/></ListItemIcon>Nova receita</MenuItem>
              <MenuItem onClick={() => openCreation('Transferência')}><ListItemIcon><AppIcon name="transfer" size={18}/></ListItemIcon>Nova transferência</MenuItem>
            </Menu>
          </Box>

          <Dialog open={Boolean(creationType)} onClose={closeCreation} disablePortal fullWidth maxWidth="sm" sx={{ position: 'absolute', inset: 0, display: 'grid', gridTemplateRows: 'minmax(0, 1fr)', '& .MuiDialog-container': { width: '100%', minHeight: '100%', boxSizing: 'border-box', alignItems: 'center', justifyContent: 'center', overflowY: 'auto', py: 1 }, '& .MuiDialog-paper': { my: 'auto', mx: 'auto', maxHeight: 'calc(100% - 16px)', minHeight: 0, flexShrink: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' } }}>
            <DialogTitle sx={{ pr: 7 }}>
              Nova {creationType?.toLocaleLowerCase('pt-PT')}
              <Typography variant="body2" color="text.secondary" sx={{ display: 'block', mt: .5 }}>{creationType === 'Despesa' ? 'Regista a despesa e define como será paga.' : creationType === 'Receita' ? 'Regista a entrada de dinheiro.' : 'Regista a transferência entre contas.'}</Typography>
              <IconButton aria-label="Fechar" onClick={closeCreation} sx={{ position: 'absolute', right: 12, top: 12 }}><AppIcon name="close" size={18}/></IconButton>
            </DialogTitle>
            <Box component="form" onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); closeCreation(); notifyPrototype() }} sx={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>
              <DialogContent dividers sx={{ overflowY: 'auto', flex: '1 1 auto', minHeight: 0, overscrollBehavior: 'contain' }}>
                {creationType === 'Transferência' ? <Stack spacing={1.75}>
                  <TextField fullWidth required label="Valor" placeholder="0,00" value={transferAmount} onChange={(e) => setTransferAmount(e.target.value)} slotProps={{ input: { startAdornment: <InputAdornment position="start">€</InputAdornment> }, htmlInput: { inputMode: 'decimal' } }} />
                  <TextField select fullWidth required label="Conta de origem" value={transferSource} onChange={(e) => { setTransferSource(e.target.value); if (e.target.value === transferDestination) setTransferDestination('') }}>
                    <MenuItem value="principal">Conta principal</MenuItem><MenuItem value="poupanca">Poupança</MenuItem><MenuItem value="dinheiro">Dinheiro</MenuItem>
                  </TextField>
                  <TextField select fullWidth required label="Conta de destino" value={transferDestination} onChange={(e) => setTransferDestination(e.target.value)}>
                    <MenuItem value="principal" disabled={transferSource === 'principal'}>Conta principal</MenuItem><MenuItem value="poupanca" disabled={transferSource === 'poupanca'}>Poupança</MenuItem><MenuItem value="dinheiro" disabled={transferSource === 'dinheiro'}>Dinheiro</MenuItem>
                  </TextField>
                  {transferSource && transferDestination && transferSource === transferDestination && <Alert severity="error">A conta de origem e a conta de destino têm de ser diferentes.</Alert>}
                  <TextField fullWidth multiline minRows={2} label="Observações (opcional)" value={transferNotes} onChange={(e) => setTransferNotes(e.target.value)} />
                  <Typography variant="caption" color="text.secondary" sx={{ px: 0.5, lineHeight: 1.45 }}>Protótipo demonstrativo. A transferência não será criada nem altera os saldos.</Typography>
                </Stack> : creationType === 'Despesa' || creationType === 'Receita' ? <Stack spacing={1.75}>
                  <TextField fullWidth required label="Descrição" placeholder={creationType === 'Despesa' ? 'Ex.: Supermercado' : 'Ex.: Salário'} value={expenseDescription} onChange={(e) => setExpenseDescription(e.target.value)} />
                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                    <TextField fullWidth required label="Valor" placeholder="0,00" value={expenseAmount} onChange={(e) => setExpenseAmount(e.target.value)} slotProps={{ input: { startAdornment: <InputAdornment position="start">€</InputAdornment> }, htmlInput: { inputMode: 'decimal' } }} />
                    <TextField fullWidth required select label="Categoria" value={expenseCategory} onChange={(e) => setExpenseCategory(e.target.value)}>
                      <MenuItem value="habitação">Habitação</MenuItem><MenuItem value="alimentação">Alimentação</MenuItem><MenuItem value="transportes">Transportes</MenuItem><MenuItem value="saúde">Saúde</MenuItem><MenuItem value="lazer">Lazer</MenuItem><MenuItem value="outros">Outros</MenuItem>
                    </TextField>
                  </Stack>
                  <TextField fullWidth required type="date" label={creationType === 'Despesa' ? 'Data do gasto' : incomeRecurring ? 'Primeira ocorrência' : 'Data da receita'} value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
                  {creationType === 'Despesa' && <Paper variant="outlined" sx={{ px: 1.5, py: 1.25, borderRadius: 2 }}>
                    <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 1.5 }}>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="body2" sx={{ fontWeight: 650, lineHeight: 1.3 }}>Recorrência</Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', lineHeight: 1.25, mt: 0.25 }}>Repetir este gasto</Typography>
                      </Box>
                      <ToggleButtonGroup exclusive size="small" value={expenseRecurring ? 'yes' : 'no'} onChange={(_, v) => v && setExpenseRecurring(v === 'yes')} sx={{ flexShrink: 0, '& .MuiToggleButton-root': { minWidth: 42, px: 1.25, py: 0.75, fontSize: 13, lineHeight: 1.2 } }}>
                        <ToggleButton value="no">Não</ToggleButton><ToggleButton value="yes">Sim</ToggleButton>
                      </ToggleButtonGroup>
                    </Stack>
                    {expenseRecurring && <Stack spacing={1.5} sx={{ mt: 1.75 }}><TextField select fullWidth label="Periodicidade" value={expenseFrequency} onChange={(e) => setExpenseFrequency(e.target.value)}><MenuItem value="DAILY">Diária</MenuItem><MenuItem value="WEEKLY">Semanal</MenuItem><MenuItem value="MONTHLY">Mensal</MenuItem></TextField><TextField fullWidth type="date" label="Data de fim (opcional)" value={expenseEndDate} onChange={(e) => setExpenseEndDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }}/></Stack>}
                  </Paper>}
                  {creationType === 'Receita' && <Paper variant="outlined" sx={{ px: 1.5, py: 1.25, borderRadius: 2 }}>
                    <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 1.5 }}>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="body2" sx={{ fontWeight: 650, lineHeight: 1.3 }}>Recorrência</Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', lineHeight: 1.25, mt: 0.25 }}>Repetir este rendimento</Typography>
                      </Box>
                      <ToggleButtonGroup exclusive size="small" value={incomeRecurring ? 'yes' : 'no'} onChange={(_, v) => v && setIncomeRecurring(v === 'yes')} sx={{ flexShrink: 0, '& .MuiToggleButton-root': { minWidth: 42, px: 1.25, py: 0.75, fontSize: 13, lineHeight: 1.2 } }}>
                        <ToggleButton value="no">Não</ToggleButton><ToggleButton value="yes">Sim</ToggleButton>
                      </ToggleButtonGroup>
                    </Stack>
                    {incomeRecurring && <Stack spacing={1.5} sx={{ mt: 1.75 }}>
                      <TextField select fullWidth label="Periodicidade" value={incomeFrequency} onChange={(e) => setIncomeFrequency(e.target.value)}>
                        <MenuItem value="DAILY">Diária</MenuItem><MenuItem value="WEEKLY">Semanal</MenuItem><MenuItem value="MONTHLY">Mensal</MenuItem>
                      </TextField>
                      <TextField fullWidth type="date" label="Data de fim (opcional)" value={incomeEndDate} onChange={(e) => setIncomeEndDate(e.target.value)} slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: expenseDate } }} />
                    </Stack>}
                  </Paper>}
                  {!expenseRecurring && creationType === 'Despesa' && <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2 }, borderRadius: 2.5, display: 'flex', flexDirection: 'column', gap: 1.5, minWidth: 0 }}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Como será pago?</Typography>
                    <ToggleButtonGroup exclusive fullWidth value={expensePayment} onChange={(_, v) => { if (v) { setExpensePayment(v); setExpenseAccountMode(''); setExpenseAccount(''); setExpensePlannedAccount(''); setExpenseCard(''); setExpensePurchaseType(''); setExpenseFirstPaid(false) } }} sx={{ width: '100%', '& .MuiToggleButton-root': { flex: 1, minWidth: 0, px: 1, py: 1.1, whiteSpace: 'normal', fontSize: 14, fontWeight: 650 } }}>
                      <ToggleButton value="account">Conta</ToggleButton><ToggleButton value="card">Cartão</ToggleButton>
                    </ToggleButtonGroup>
                    {expensePayment === 'account' && <Stack spacing={1.5} sx={{ mt: 1.75 }}>
                      <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 700 }}>Modalidade</Typography>
                      <ToggleButtonGroup exclusive fullWidth value={expenseAccountMode} onChange={(_, v) => v && setExpenseAccountMode(v)} sx={{ width: '100%', '& .MuiToggleButton-root': { flex: 1, minWidth: 0, px: 0.75, py: 1.1, whiteSpace: 'normal', fontSize: { xs: 12, sm: 13 }, lineHeight: 1.25, fontWeight: 650 } }}>
                        <ToggleButton value="immediate">Imediato</ToggleButton><ToggleButton value="future">Data futura</ToggleButton><ToggleButton value="installments">Prestações</ToggleButton>
                      </ToggleButtonGroup>
                      {expenseAccountMode === 'immediate' && <Stack spacing={1.5}>
                        <TextField select fullWidth label="Conta usada para pagar" value={expenseAccount} onChange={(e) => setExpenseAccount(e.target.value)}><MenuItem value="principal">Conta principal</MenuItem><MenuItem value="poupanca">Poupança</MenuItem></TextField>
                        {expenseAccount && <TextField fullWidth type="date" label="Data do pagamento" value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />}
                      </Stack>}
                      {expenseAccountMode === 'future' && <Stack spacing={1.5}>
                        <TextField select fullWidth label="Conta prevista para pagar" value={expensePlannedAccount} onChange={(e) => setExpensePlannedAccount(e.target.value)}><MenuItem value="principal">Conta principal</MenuItem><MenuItem value="poupanca">Poupança</MenuItem></TextField>
                        {expensePlannedAccount && <TextField fullWidth type="date" label="Data prevista de pagamento" value={expenseDueDate} onChange={(e) => setExpenseDueDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />}
                      </Stack>}
                      {expenseAccountMode === 'installments' && <Stack spacing={1.5}>
                        <TextField fullWidth type="number" label="Quantidade de prestações" slotProps={{ htmlInput: { min: 2, max: 120 } }} value={expenseInstallments} onChange={(e) => setExpenseInstallments(e.target.value)} />
                        {Number(expenseInstallments) >= 2 && Number(expenseInstallments) <= 120 && <Stack spacing={1.5}>
                          <Alert severity="info" icon={false}>Valor por prestação: {Number(expenseAmount.replace(',', '.')) > 0 ? (Number(expenseAmount.replace(',', '.')) / Number(expenseInstallments)).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' }) : 'Introduz o valor e a quantidade de prestações.'}</Alert>
                          <TextField fullWidth type="date" label="Vencimento da primeira prestação" value={expenseDueDate} onChange={(e) => setExpenseDueDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
                          {expenseDueDate && <Box><Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}><Typography variant="body2" sx={{ fontWeight: 600 }}>Já paguei a primeira prestação</Typography><ToggleButtonGroup exclusive size="small" value={expenseFirstPaid ? 'yes' : 'no'} onChange={(_, v) => v && setExpenseFirstPaid(v === 'yes')}><ToggleButton value="no">Não</ToggleButton><ToggleButton value="yes">Sim</ToggleButton></ToggleButtonGroup></Stack>
                            {expenseFirstPaid && <Stack spacing={1.5} sx={{ mt: 1.5 }}><TextField select fullWidth label="Conta usada no pagamento" value={expenseFirstPaidAccount} onChange={(e) => setExpenseFirstPaidAccount(e.target.value)}><MenuItem value="principal">Conta principal</MenuItem><MenuItem value="poupanca">Poupança</MenuItem></TextField>{expenseFirstPaidAccount && <TextField fullWidth type="date" label="Data efetiva do pagamento" value={expenseFirstPaidDate} onChange={(e) => setExpenseFirstPaidDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }}/>}</Stack>}
                          </Box>}
                        </Stack>}
                      </Stack>}
                    </Stack>}
                    {expensePayment === 'card' && <Stack spacing={1.5} sx={{ mt: 1.75 }}>
                      <TextField select fullWidth label="Cartão de crédito" value={expenseCard} onChange={(e) => { setExpenseCard(e.target.value); setExpensePurchaseType('') }}><MenuItem value="visa">Visa Gold</MenuItem><MenuItem value="mastercard">Mastercard</MenuItem></TextField>
                      {expenseCard && <Stack spacing={1.5}>
                        <ToggleButtonGroup exclusive fullWidth value={expensePurchaseType} onChange={(_, v) => v && setExpensePurchaseType(v)}><ToggleButton value="single">Compra única</ToggleButton><ToggleButton value="installments">Compra parcelada</ToggleButton></ToggleButtonGroup>
                        {expensePurchaseType === 'installments' && <Stack spacing={1.5}>
                          <TextField fullWidth type="number" label="Quantidade de prestações" slotProps={{ htmlInput: { min: 2 } }} value={expenseInstallments} onChange={(e) => setExpenseInstallments(e.target.value)} />
                          {Number(expenseInstallments) >= 2 && <Alert severity="info" icon={false}>Valor por prestação: {Number(expenseAmount.replace(',', '.')) > 0 ? (Number(expenseAmount.replace(',', '.')) / Number(expenseInstallments)).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' }) : 'Introduz o valor da compra.'}</Alert>}
                        </Stack>}
                        {expensePurchaseType && <Typography variant="caption" color="text.secondary">O Orbe distribui a compra pelas faturas conforme o ciclo do cartão. Não é necessário escolher a fatura.</Typography>}
                      </Stack>}
                    </Stack>}
                  </Paper>}

                  <TextField fullWidth multiline minRows={2} label="Notas (opcional)" value={expenseNotes} onChange={(e) => setExpenseNotes(e.target.value)} />
                  <Alert severity="info" variant="outlined" icon={false}>Protótipo demonstrativo. Os dados não são enviados nem guardados.</Alert>
                </Stack> : <Stack spacing={2}>
                  <Alert severity="info" icon={false}>Seleciona as contas para continuar.</Alert>
                </Stack>}
              </DialogContent>
              <DialogActions sx={{ p: 2, flexShrink: 0, bgcolor: 'background.paper' }}><Button onClick={closeCreation} color="inherit">Cancelar</Button><Button type="submit" variant="contained">{creationType === 'Despesa' ? 'Guardar despesa' : creationType === 'Receita' ? 'Guardar receita' : 'Guardar transferência'}</Button></DialogActions>
            </Box>
          </Dialog>

                    {selectedMovement && <MovementDetailsModal
            key={selectedMovement.id}
            operation={selectedMovement}
            selectedInvoiceId={selectedInvoiceId}
            accounts={finance.data.accounts}
            invoices={finance.data.invoices}
            categories={finance.data.categories}
            onClose={() => setSelectedMovement(null)}
            onEditOperation={(operation) => { setSelectedMovement(null); setEditingOperation(operation) }}
            onConfirmOperation={confirmPendingOperation}
            onCancelTransfer={cancelTransferOperation}
            onPayInstallment={payAccountInstallment}
            onReverseInstallmentPayment={reverseAccountInstallmentPayment}
            onUpdateInstallmentPlan={updateAccountInstallmentPlan}
            onViewPurchase={openPurchaseInvoice}
            recurrenceOccurrence={recurrenceOccurrence}
            onConfirmOccurrence={confirmOccurrence}
            onUpdateOccurrence={updateOccurrence}
            onCancelOccurrence={cancelOccurrence}
          />}
          {editingOperation && <EditMovementForm
            operation={editingOperation}
            accounts={finance.data.accounts}
            categories={finance.data.categories}
            onClose={() => setEditingOperation(null)}
            onSuccess={(message) => { setEditingOperation(null); refreshFinancialData(); notify(message, "success") }}
          />}
        </Box>
      </Box>

      {feedback && <Alert severity={feedbackSeverity} onClose={() => setFeedback('')} className="ds-feedback">{feedback}</Alert>}
      <Typography component="footer" className="ds-preview-footer">Protótipo MUI · movimentos ligados à API · criação ainda demonstrativa</Typography>
    </Box>
  )
}

export default function DesignSystemPreview() {
  return <OrbeThemeProvider><MUIThemeBridge><CurrencyProvider><AuthProvider><PreviewContent /></AuthProvider></CurrencyProvider></MUIThemeBridge></OrbeThemeProvider>
}
