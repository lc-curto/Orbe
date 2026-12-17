import { useEffect, useMemo, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import {
  Alert, Avatar, BottomNavigation, BottomNavigationAction, Box, Button, Card,
  CardContent, Chip, CssBaseline, Dialog, DialogActions, DialogContent, DialogTitle,
  Fab, IconButton, InputAdornment, List, ListItemButton, ListItemIcon,
  ListItemText, Menu, MenuItem, Paper, Select, Stack, TextField, ThemeProvider as MuiThemeProvider,
  ToggleButton, ToggleButtonGroup, Tooltip, Typography, createTheme, Pagination
} from '@mui/material'
import { ThemeProvider as OrbeThemeProvider } from '../features/theme/ThemeProvider'
import { useTheme } from '../features/theme/useTheme'
import type { ColorPalette } from '../features/theme/types'
import { AppIcon, type AppIconName } from '../shared/components/AppIcon'
import { useAuth } from '../api/useAuth'
import { fetchOperationsPage, fetchOperationsSummary, type OperationsSummary } from '../api/finance'
import { formatCurrency } from '../features/currency/formatCurrency'
import type { Operation, ReconstructedMovement } from '../api/types'
import {
  movementAccount, movementDate, movementName,
  purchaseAllocationForMonth, purchaseInstallmentDateForMonth,
  purchaseInstallmentLabelForMonth,
} from '../features/movements/utils'
import { useCurrency } from '../features/currency/useCurrency'
import { MovementActionPrototypeDialog } from './MovementActionPrototypeDialog'

type PreviewViewport = 'mobile' | 'tablet' | 'desktop'
type MovementStatus = 'Realizado' | 'Pendente' | 'Parcial' | 'Cancelado'
type Movement = {
  id: number; title: string; detail: string; amount: string
  kind: 'income' | 'expense' | 'transfer'; status: MovementStatus
  icon: AppIconName; account?: string; card?: string; dueDate?: string
  invoice?: string; installment?: string; totalAmount?: string; paymentMethod?: string
  operation?: Operation; sortDate?: string; isReconstructed?: boolean; scenarioType?: string; scenarioRecurring?: boolean
}

function formatPreviewDate(value: string | null | undefined): string {
  if (!value) return 'Sem data'

  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  if (!year || !month || !day) return 'Sem data'

  return new Intl.DateTimeFormat('pt-PT', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(year, month - 1, day)).replace(/\./g, '')
}

function formatPreviewMonthCompact(value: string): string {
  const [year, month] = value.split('-').map(Number)
  if (!year || !month) return value
  const label = new Intl.DateTimeFormat('pt-PT', { month: 'short' })
    .format(new Date(year, month - 1, 1))
    .replace(/\.$/, '')
  return `${label}/${String(year).slice(-2)}`
}

function formatPreviewDay(value: string): string {
  const date = new Date(value + 'T12:00:00')
  const weekday = new Intl.DateTimeFormat('pt-PT', { weekday: 'short' }).format(date).replace(/\.$/, '')
  const day = new Intl.DateTimeFormat('pt-PT', { day: '2-digit' }).format(date)
  const month = new Intl.DateTimeFormat('pt-PT', { month: 'short' }).format(date).replace(/\.$/, '')
  const year = date.getFullYear()
  return `${weekday.charAt(0).toUpperCase() + weekday.slice(1)}, ${day} ${month} ${year}`
}
function formatPreviewMonth(value: string): string {
  const [year, month] = value.split('-').map(Number)
  if (!year || !month) return value

  return new Intl.DateTimeFormat('pt-PT', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, month - 1, 1))
}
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

function PreviewContent() {
  const { theme, setTheme, colorPalette, setColorPalette } = useTheme()
  const { user, loading: authLoading } = useAuth()
  const { symbol } = useCurrency()

  const [selectedMonth] = useState(() => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  })
  const [viewport, setViewport] = useState<PreviewViewport>('desktop')
  const [activeFilter, setActiveFilter] = useState('Todos')
  const [searchTerm, setSearchTerm] = useState('')
  const [activeNavigation, setActiveNavigation] = useState('Movimentos')
  const [feedback, setFeedback] = useState('')
  const [feedbackSeverity, setFeedbackSeverity] = useState<'success' | 'info' | 'warning' | 'error'>('info')
  const [transferCancelOpen, setTransferCancelOpen] = useState(false)
  const [transferCancelling, setTransferCancelling] = useState(false)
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
  const [selectedMovement, setSelectedMovement] = useState<Movement | null>(null)
  const [scenarioAnchor, setScenarioAnchor] = useState<HTMLElement | null>(null)

  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [operations, setOperations] = useState<Operation[]>([])
  const [reconstructedItems, setReconstructedItems] = useState<ReconstructedMovement[]>([])
  const [currentPage, setCurrentPage] = useState(1)
  const [lastPage, setLastPage] = useState(1)
  const [totalOperations, setTotalOperations] = useState(0)
  const [summary, setSummary] = useState<OperationsSummary | null>(null)
  const [operationsLoading, setOperationsLoading] = useState(true)
  const [summaryLoading, setSummaryLoading] = useState(true)
  const [operationsError, setOperationsError] = useState('')
  const [summaryError, setSummaryError] = useState('')

  const periodLabel = formatPreviewMonth(selectedMonth)
  const displayPeriodLabel = periodLabel.charAt(0).toUpperCase() + periodLabel.slice(1)

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setDebouncedSearch(searchTerm.trim().slice(0, 120))
      setCurrentPage(1)
    }, 300)

    return () => window.clearTimeout(timeout)
  }, [searchTerm])

  // O resumo vem diretamente do motor financeiro.
  useEffect(() => {
    if (authLoading) return

    if (!user) {
      const timeout = window.setTimeout(() => {
        setSummary(null)
        setSummaryLoading(false)
        setSummaryError('Inicia sessão para consultar o resumo financeiro.')
      }, 0)
      return () => window.clearTimeout(timeout)
    }

    const controller = new AbortController()
    const loadingTimeout = window.setTimeout(() => {
      setSummaryLoading(true)
      setSummaryError('')
    }, 0)

    void fetchOperationsSummary(selectedMonth, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setSummary(result)
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setSummaryError(cause instanceof Error ? cause.message : 'Não foi possível carregar o resumo.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setSummaryLoading(false)
      })

    return () => {
      window.clearTimeout(loadingTimeout)
      controller.abort()
    }
  }, [authLoading, user, selectedMonth])

  // Carrega apenas a página atual da API.
  useEffect(() => {
    if (authLoading) return

    if (!user) {
      const timeout = window.setTimeout(() => {
        setOperations([])
        setReconstructedItems([])
        setLastPage(1)
        setTotalOperations(0)
        setOperationsLoading(false)
        setOperationsError('Inicia sessão para consultar os movimentos.')
      }, 0)

      return () => window.clearTimeout(timeout)
    }

    const controller = new AbortController()

    const loadingTimeout = window.setTimeout(() => {
      setOperationsLoading(true)
      setOperationsError('')
    }, 0)

    void fetchOperationsPage({
      month: selectedMonth,
      page: currentPage,
      perPage: 25,
      state: activeFilter === 'Pendentes'
        ? 'PENDING'
        : activeFilter === 'Realizados'
          ? 'REALIZED'
          : undefined,
      search: debouncedSearch || undefined,
    }, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return

        setOperations(result.items)
        setReconstructedItems(result.reconstructed_items ?? [])
        setCurrentPage(result.meta.current_page)
        setLastPage(result.meta.last_page)
        setTotalOperations(result.meta.total)
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setOperationsError(
            cause instanceof Error
              ? cause.message
              : 'Não foi possível carregar os movimentos.',
          )
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setOperationsLoading(false)
        }
      })

    return () => {
      window.clearTimeout(loadingTimeout)
      controller.abort()
    }
  }, [
    authLoading,
    user,
    selectedMonth,
    activeFilter,
    debouncedSearch,
    currentPage,
  ])

  // Adapta as operações reais ao modelo visual existente.
  const transactions = useMemo<Movement[]>(() => {
    const mappedOperations = operations.flatMap((operation): Movement[] => {
      const isPurchase = operation.operation_type === 'PURCHASE'
      const isTransfer = operation.operation_type === 'TRANSFER'
      const isIncome = ['INCOME', 'PURCHASE_REFUND', 'PAYMENT_REVERSAL']
        .includes(operation.operation_type)

      const amountValue = isPurchase
        ? purchaseAllocationForMonth(operation, selectedMonth)
        : operation.amount

      if (amountValue === null) return []

      const date = isPurchase
        ? purchaseInstallmentDateForMonth(operation, selectedMonth) ?? movementDate(operation)
        : movementDate(operation)

      const status: MovementStatus =
        operation.state === 'REALIZED' ? 'Realizado'
          : operation.state === 'PENDING' ? 'Pendente'
            : operation.state === 'PARTIAL' ? 'Parcial'
              : operation.state === 'CANCELLED' ? 'Cancelado'
                : 'Pendente'

      const kind: Movement['kind'] = isTransfer
        ? 'transfer'
        : isIncome ? 'income' : 'expense'

      const outgoingAccount = operation.transfer_legs?.find((leg) => leg.direction === 'OUT')?.account?.name
      const incomingAccount = operation.transfer_legs?.find((leg) => leg.direction === 'IN')?.account?.name
      const transferLabel = outgoingAccount && incomingAccount
        ? `${outgoingAccount} → ${incomingAccount}`
        : 'Transferência entre contas'

      const cardName = operation.card_name ?? undefined
      const invoiceLabel = isPurchase ? `Fat. ${formatPreviewMonthCompact(selectedMonth)}` : undefined
      const accountLabel = isTransfer ? transferLabel : movementAccount(operation)
      const accountInstallment = operation.installment
      const recurrenceDate = operation.recurrence_occurrence?.scheduled_at

      const installmentLabel = isPurchase
        ? purchaseInstallmentLabelForMonth(operation, selectedMonth)
        : accountInstallment
          ? `${accountInstallment.sequence}/${accountInstallment.plan?.installments_count ?? accountInstallment.sequence}`
          : null

      const detail = [
        isPurchase
          ? [
              'Cartão de crédito',
              cardName,
              invoiceLabel,
              `Compra ${formatCurrency(operation.purchase_amount ?? operation.amount, symbol)}`,
              installmentLabel ? `Prestação ${installmentLabel}` : null,
            ].filter(Boolean).join(' · ')
          : [
              accountLabel,
              accountInstallment && installmentLabel ? `Prestação ${installmentLabel}` : null,
            ].filter(Boolean).join(' · '),
        recurrenceDate
          ? `Recorrência · Prevista ${new Intl.DateTimeFormat('pt-PT', { day: '2-digit', month: 'short' }).format(new Date(recurrenceDate.slice(0, 10) + 'T12:00:00')).replace('.', '')}`
          : null,
      ].filter(Boolean).join(' · ')

      return [{
        id: operation.id,
        title: movementName(operation),
        detail,
        amount: `${isIncome ? '+ ' : isTransfer ? '' : '− '}${formatCurrency(amountValue, symbol)}`,
        kind,
        status,
        icon: isPurchase ? 'creditCard' : kind === 'income' ? 'income' : kind === 'transfer' ? 'transfer' : 'expense',
        account: isPurchase ? undefined : accountLabel,
        card: cardName,
        invoice: invoiceLabel,
        installment: installmentLabel ?? undefined,
        totalAmount: isPurchase ? formatCurrency(operation.purchase_amount ?? operation.amount, symbol) : undefined,
        paymentMethod: isPurchase ? 'Compra a crédito' : undefined,
        operation,
        sortDate: date ?? '',
      }]
    })

    const mappedReconstructions: Movement[] = reconstructedItems.map((item) => ({
      id: item.id,
      title: item.description,
      detail: [
        formatPreviewDate(item.transaction_at),
        item.card_name,
        item.invoice_period ? `Fat. ${formatPreviewMonthCompact(item.invoice_period)}` : '',
      ].filter(Boolean).join(' · '),
      amount: `− ${formatCurrency(item.amount, symbol)}`,
      kind: 'expense',
      status: 'Realizado',
      icon: 'creditCard',
      card: item.card_name ?? undefined,
      invoice: item.invoice_period ? formatPreviewMonth(item.invoice_period) : undefined,
      installment: `${item.installment_number} de ${item.installments_count}`,
      totalAmount: formatCurrency(item.purchase_amount, symbol),
      sortDate: item.transaction_at,
      isReconstructed: true,
    }))

    return [...mappedOperations, ...mappedReconstructions].sort((left, right) =>
      (right.sortDate ?? '').localeCompare(left.sortDate ?? '') || right.id - left.id,
    )
  }, [operations, reconstructedItems, selectedMonth, symbol])

  const filteredTransactions = transactions
  const fabOpen = Boolean(fabAnchor)
  const summaryIncome = Number(summary?.income ?? '0')
  const summaryExpenses = Number(summary?.expenses ?? '0')
  const summaryResult = summaryIncome - summaryExpenses
  const notify = (message: string, severity: 'success' | 'info' | 'warning' | 'error' = 'info') => { setFeedback(message); setFeedbackSeverity(severity) }
  const notifyPrototype = () => notify('Protótipo visual: nenhuma operação financeira foi criada.', 'info')
  const openCreation = (type: 'Despesa' | 'Receita' | 'Transferência') => { setCreationType(type); setFabAnchor(null) }
  const closeCreation = () => setCreationType(null)
  const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark')
  const detailFields = selectedMovement ? selectedMovement.card ? [
    ['Data', selectedMovement.detail.split(' · ')[0], 'calendar'],
    ['Cartão', selectedMovement.card, 'creditCard'],
    ...(selectedMovement.invoice ? [['Fatura', selectedMovement.invoice, 'calendar']] : []),
    ['Categoria', selectedMovement.kind === 'expense' ? 'Despesa' : selectedMovement.kind === 'income' ? 'Receita' : 'Transferência', 'tag'],
  ] as Array<[string, string, string]> : [
    ['Data', selectedMovement.detail.split(' · ')[0], 'calendar'],
    ...(selectedMovement.account ? [['Conta', selectedMovement.account, 'wallet']] : []),
    ...(selectedMovement.dueDate ? [['Vencimento', selectedMovement.dueDate, 'calendar']] : []),
    ...(selectedMovement.installment ? [['Prestação', selectedMovement.installment, 'activity']] : []),
    ...(selectedMovement.totalAmount ? [['Valor total', selectedMovement.totalAmount, 'tag']] : []),
    ...(selectedMovement.paymentMethod ? [['Modalidade', selectedMovement.paymentMethod, 'creditCard']] : []),
    ['Categoria', selectedMovement.kind === 'income' ? 'Receita' : selectedMovement.kind === 'expense' ? 'Despesa' : 'Transferência', 'tag'],
  ] as Array<[string, string, string]> : []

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
          <Button variant="contained" size="small" onClick={(event) => setScenarioAnchor(event.currentTarget)}>Explorar fluxos</Button>
          <Menu anchorEl={scenarioAnchor} open={Boolean(scenarioAnchor)} onClose={() => setScenarioAnchor(null)}>
            {[
              { type: 'INCOME', label: 'Receita pendente', kind: 'income', status: 'Pendente' },
              { type: 'INCOME', label: 'Receita realizada', kind: 'income', status: 'Realizado' },
              { type: 'EXPENSE', label: 'Despesa pendente', kind: 'expense', status: 'Pendente' },
              { type: 'EXPENSE', label: 'Despesa recorrente', kind: 'expense', status: 'Pendente', recurring: true },
              { type: 'TRANSFER', label: 'Transferência pendente', kind: 'transfer', status: 'Pendente' },
              { type: 'TRANSFER', label: 'Transferência realizada', kind: 'transfer', status: 'Realizado' },
              { type: 'PURCHASE', label: 'Compra no cartão', kind: 'expense', status: 'Realizado', card: 'Cartão principal', invoice: 'Dezembro de 2026', installment: '1/3' },
              { type: 'INSTALLMENT', label: 'Prestação', kind: 'expense', status: 'Pendente', installment: '2/3' },
              { type: 'PURCHASE_REFUND', label: 'Devolução de compra', kind: 'income', status: 'Realizado' },
              { type: 'PURCHASE_REVERSAL', label: 'Compra anulada', kind: 'expense', status: 'Cancelado' },
              { type: 'ACCOUNT_OPENING_BALANCE', label: 'Saldo inicial da conta', kind: 'income', status: 'Realizado' },
              { type: 'OPENING_BALANCE_RECONSTRUCTION', label: 'Prestação reconstruída', kind: 'expense', status: 'Realizado', reconstructed: true, card: 'Cartão principal' },
            ].map((scenario) => <MenuItem key={scenario.label} onClick={() => {
              setSelectedMovement({
                id: -1, title: scenario.label, detail: '2026-12-17 · Cenário demonstrativo',
                amount: scenario.kind === 'income' ? '+ 180,00 €' : '− 180,00 €',
                kind: scenario.kind as Movement['kind'], status: scenario.status as MovementStatus,
                icon: scenario.kind === 'income' ? 'arrowUp' : scenario.kind === 'transfer' ? 'activity' : 'arrowDown',
                account: scenario.kind === 'transfer' ? 'Conta origem → Conta destino' : 'Conta principal',
                card: 'card' in scenario ? scenario.card : undefined,
                invoice: 'invoice' in scenario ? scenario.invoice : undefined,
                installment: 'installment' in scenario ? scenario.installment : undefined,
                sortDate: '2026-12-17',
                scenarioType: scenario.type,
                scenarioRecurring: 'recurring' in scenario ? Boolean(scenario.recurring) : false,
                isReconstructed: 'reconstructed' in scenario ? Boolean(scenario.reconstructed) : false,
              })
              setScenarioAnchor(null)
            }}>{scenario.label}</MenuItem>)}
          </Menu>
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
            <Stack direction="row" className="ds-sidebar-footer" sx={{ alignItems: "center", gap: 1.2 }}><Avatar sx={{ width: 34, height: 34, bgcolor: 'var(--orbe-surface-muted)', color: 'var(--orbe-text)', fontSize: 11 }}>LC</Avatar><Box><Typography variant="caption" sx={{ fontWeight: 700, display: "block" }}>Lucas Curto</Typography><Typography variant="caption" color="text.secondary">Conta de demonstração</Typography></Box></Stack>
          </Box>

          <Box className="ds-workspace">
            <Stack component="header" direction="row" className="ds-page-header" sx={{ alignItems: "center", justifyContent: "space-between" }}>
              <Box className="ds-page-header-copy"><Typography variant="h5" sx={{ m: 0, fontSize: '28px', lineHeight: 1.2, fontWeight: 800, letterSpacing: '-0.04em' }}>Movimentos</Typography></Box>
              <Stack direction="row" className="ds-header-actions" sx={{ alignItems: "center", gap: 1 }}>
                <Tooltip title="Notificações"><IconButton aria-label="Notificações" onClick={() => notify('Não existem notificações novas.', 'info')} sx={{ border: '1px solid var(--orbe-border)' }}><AppIcon name="bell"/></IconButton></Tooltip>
                <Button variant="outlined" size="small" startIcon={<AppIcon name="calendar" size={16}/>} endIcon={<AppIcon name="chevronRight" size={15}/>} onClick={notifyPrototype} className="ds-period-button"><Box component="span" sx={{ whiteSpace: 'nowrap' }}>{displayPeriodLabel}</Box></Button>
              </Stack>
            </Stack>

            <Box className="ds-page-content">
              <Box component="section" className="ds-kpi-grid" aria-label="Resumo financeiro do período">
                <Card className="ds-kpi-card ds-kpi-income">
                  <CardContent sx={{ p: '12px !important' }}>
                    <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                      <Typography className="ds-kpi-label">Receitas</Typography>
                      <Box className="ds-kpi-icon ds-kpi-icon--income"><AppIcon name="income" size={17}/></Box>
                    </Stack>
                    <Typography className="ds-kpi-value ds-positive">{summaryLoading ? "—" : formatCurrency(summaryIncome, symbol)}</Typography>
                    <Typography className="ds-kpi-foot">{summaryError || (summaryLoading ? "A carregar resumo..." : "Total recebido no período")}</Typography>
                  </CardContent>
                </Card>
                <Card className="ds-kpi-card ds-kpi-expense">
                  <CardContent sx={{ p: '12px !important' }}>
                    <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                      <Typography className="ds-kpi-label">Despesas</Typography>
                      <Box className="ds-kpi-icon ds-kpi-icon--expense"><AppIcon name="expense" size={17}/></Box>
                    </Stack>
                    <Typography className="ds-kpi-value">{summaryLoading ? "—" : formatCurrency(summaryExpenses, symbol)}</Typography>
                    <Typography className="ds-kpi-foot">Total gasto no período</Typography>
                  </CardContent>
                </Card>
                <Card className="ds-kpi-card ds-kpi-result">
                  <CardContent className="ds-result-content" sx={{ p: '12px !important', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 0.75 }}>
                    <Typography className="ds-kpi-label">Resultado</Typography>
                    <Typography className="ds-kpi-value ds-result-value">{summaryLoading ? "—" : `${summaryResult > 0 ? "+ " : summaryResult < 0 ? "− " : ""}${formatCurrency(Math.abs(summaryResult), symbol)}`}</Typography>
                    <Typography className="ds-kpi-foot">Receitas menos despesas</Typography>
                  </CardContent>
                </Card>
              </Box>

              <Box component="section" className="ds-movements-section">
                <Paper variant="outlined" className="ds-panel ds-transactions-panel">
                  <Stack direction="row" className="ds-panel-heading" sx={{ alignItems: "flex-start", justifyContent: "space-between", gap: 1.5 }}>
                    <Box><Typography variant="subtitle1" sx={{ fontWeight: 800 }}>Todos os movimentos</Typography><Typography variant="body2" color="text.secondary">Acompanhe as operações financeiras.</Typography></Box>
                    <Typography className="ds-results-count">{operationsLoading ? "A carregar..." : `${totalOperations} movimentos`}</Typography>
                  </Stack>
                  <Stack direction="row" className="ds-list-toolbar" sx={{ alignItems: "center", gap: 1 }}>
                    <TextField fullWidth size="small" type="search" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="Pesquisar movimentos" aria-label="Pesquisar movimentos" slotProps={{ input: { startAdornment: <InputAdornment position="start"><AppIcon name="search" size={17}/></InputAdornment> } }}/>
                    <Tooltip title="Limpar filtros"><IconButton aria-label="Limpar filtros" onClick={() => { setActiveFilter('Todos'); setSearchTerm(''); setCurrentPage(1) }} sx={{ border: '1px solid var(--orbe-border)', borderRadius: 2 }}><AppIcon name="filter" size={16}/></IconButton></Tooltip>
                  </Stack>
                  <ToggleButtonGroup exclusive size="small" value={activeFilter} onChange={(_, value: string | null) => { if (value) { setActiveFilter(value); setCurrentPage(1) } }} aria-label="Filtrar movimentos por estado" className="ds-filter-row">
                    {['Todos', 'Pendentes', 'Realizados'].map((filter) => <ToggleButton key={filter} value={filter}>{filter}</ToggleButton>)}
                  </ToggleButtonGroup>
                  <List disablePadding className="ds-transaction-list">
                    {operationsError && <Box sx={{ p: 2 }}><Alert severity="error">{operationsError}</Alert></Box>}
                    {operationsLoading && <Box className="ds-empty-state"><Typography color="text.secondary">A carregar movimentos...</Typography></Box>}
                    {Object.entries(filteredTransactions.reduce<Record<string, Movement[]>>((groups, transaction) => {
              const dateKey = transaction.sortDate?.slice(0, 10) || 'sem-data'
              ;(groups[dateKey] ??= []).push(transaction)
              return groups
            }, {})).map(([dateKey, dayTransactions]) => (
              <Box component="li" key={dateKey} sx={{ listStyle: 'none' }}>
                <Typography variant="caption" sx={{ display: 'block', px: 1.5, py: 1, fontWeight: 750, color: 'text.secondary', textTransform: 'capitalize', borderBottom: '1px solid var(--orbe-border)' }}>
                  {dateKey === 'sem-data' ? 'Sem data' : formatPreviewDay(dateKey)}
                </Typography>
                {dayTransactions.map((transaction) => (<ListItemButton key={transaction.id} onClick={() => setSelectedMovement(transaction)} className="ds-transaction-row" aria-label={`Ver detalhes de ${transaction.title}`}>
                      <ListItemIcon><Box className={`ds-transaction-icon ds-transaction-icon--${transaction.kind}`}><AppIcon name={transaction.icon} size={18}/></Box></ListItemIcon>
                      <Box className="ds-transaction-content" sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.35 }}>
  <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1, minWidth: 0 }}>
    <Typography variant="body2" sx={{ fontWeight: 750, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={transaction.title}>{transaction.title.replace(/QA Preview\s*[—-]\s*/g, '').trim()}</Typography>
    <Typography variant="body2" className={transaction.kind === 'income' ? 'ds-positive' : ''} sx={{ fontWeight: 750, flexShrink: 0, whiteSpace: 'nowrap' }}>{transaction.amount}</Typography>
   </Box>
   <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1, minWidth: 0 }}>
    <Typography variant="caption" color="text.secondary" sx={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={transaction.detail}>
      {[
  transaction.installment ? 'Prest. ' + transaction.installment : null,
  transaction.detail
    .replaceAll('Cartão de crédito', 'Cartão')
    .replaceAll('Fatura ', 'Fat. ')
    .replaceAll('Recorrência', 'Rec.')
    .replaceAll('Prevista ', 'Prev. ')
    .replaceAll('Prestação ', 'Prest. ')
    .replaceAll('Conta bancária principal', 'Cta. principal')
    .replaceAll('Conta principal', 'Cta. principal')
    .replace(/^QA Preview\s*[—-]\s*/, '')
].filter(Boolean).join(' · ')}
    </Typography>
    <Chip size="small" variant="outlined" color={transaction.status === 'Pendente' ? 'warning' : transaction.status === 'Cancelado' ? 'error' : transaction.status === 'Parcial' ? 'info' : 'success'} label={transaction.status} sx={{ flexShrink: 0 }} />
   </Box>
</Box>
                    </ListItemButton>                ))}
              </Box>
            ))}
                    {filteredTransactions.length === 0 && !operationsLoading && !operationsError && <Box className="ds-empty-state"><Typography color="text.secondary">Nenhum movimento corresponde à pesquisa ou ao filtro selecionado.</Typography></Box>}
                  </List>

                  {lastPage > 1 && (
                    <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1, py: 2, px: 1 }}>
                      <Typography variant="caption" color="text.secondary">
                        {totalOperations} movimentos · Página {currentPage} de {lastPage}
                      </Typography>

                      <Pagination
                        count={lastPage}
                        page={currentPage}
                        onChange={(_, page) => setCurrentPage(page)}
                        disabled={operationsLoading}
                        size="small"
                        color="primary"
                        showFirstButton
                        showLastButton
                      />
                    </Box>
                  )}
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

          <MovementActionPrototypeDialog
            open={Boolean(selectedMovement)}
            title={selectedMovement?.title ?? ''}
            amount={selectedMovement?.amount ?? ''}
            status={selectedMovement?.status ?? 'Pendente'}
            operationType={selectedMovement?.scenarioType ?? (selectedMovement?.isReconstructed ? 'OPENING_BALANCE_RECONSTRUCTION' : selectedMovement?.installment && !selectedMovement?.card ? 'INSTALLMENT' : selectedMovement?.operation?.operation_type ?? (selectedMovement?.card ? 'PURCHASE' : selectedMovement?.kind === 'transfer' ? 'TRANSFER' : selectedMovement?.kind === 'income' ? 'INCOME' : 'EXPENSE'))}
            date={selectedMovement?.sortDate ?? selectedMovement?.operation?.planned_at ?? selectedMovement?.operation?.effective_at ?? ''}
            account={selectedMovement?.account}
            category={selectedMovement?.operation?.category?.name}
            card={selectedMovement?.card}
            invoice={selectedMovement?.invoice}
            installment={selectedMovement?.installment}
            hasRecurrence={Boolean(selectedMovement?.scenarioRecurring || selectedMovement?.operation?.recurrence_occurrence)}
            isReconstructed={Boolean(selectedMovement?.isReconstructed)}
            onClose={() => setSelectedMovement(null)}
            onPreviewAction={(message) => { setSelectedMovement(null); notify(message, 'info') }}
          />
          <Dialog open={transferCancelOpen} onClose={() => { if (!transferCancelling) setTransferCancelOpen(false) }} disablePortal fullWidth maxWidth="xs" sx={{ position: 'absolute', inset: 0, '& .MuiDialog-paper': { m: 2 } }}>
            <DialogTitle>Cancelar transferência?</DialogTitle>
            <DialogContent dividers>
              <Typography variant="body2" color="text.secondary">Os efeitos serão revertidos nas duas contas. A ação só poderá ser concluída se a conta de destino ainda tiver saldo suficiente.</Typography>
              <Alert severity="warning" icon={false} sx={{ mt: 2 }}>Esta ação é irreversível no protótipo e não altera saldos reais.</Alert>
            </DialogContent>
            <DialogActions sx={{ p: 2 }}>
              <Button color="inherit" disabled={transferCancelling} onClick={() => setTransferCancelOpen(false)}>Manter transferência</Button>
              <Button color="error" variant="contained" disabled={transferCancelling} onClick={() => { setTransferCancelling(true); setTransferCancelOpen(false); setSelectedMovement(null); notify('Protótipo: cancelamento de transferência demonstrado. Nenhum saldo foi alterado.', 'warning'); setTransferCancelling(false) }}>Confirmar cancelamento</Button>
            </DialogActions>
          </Dialog>
        </Box>
      </Box>

      {feedback && <Alert severity={feedbackSeverity} onClose={() => setFeedback('')} className="ds-feedback">{feedback}</Alert>}
      <Typography component="footer" className="ds-preview-footer">Protótipo isolado · componentes MUI · sem alterações no comportamento financeiro</Typography>
    </Box>
  )
}

export default function DesignSystemPreview() {
  return <OrbeThemeProvider><MUIThemeBridge><PreviewContent /></MUIThemeBridge></OrbeThemeProvider>
}
