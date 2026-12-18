import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Alert, Avatar, BottomNavigation, BottomNavigationAction, Box, Button,
  Chip, CssBaseline, Fab, IconButton, InputAdornment, List, ListItemButton, ListItemIcon,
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
import { fetchOperationsPage, confirmOperation, materializeRecurrenceOccurrence, cancelTransfer, payInstallment, reverseInstallmentPayment, updateInstallmentPlan, fetchRecurrenceOccurrences, updateRecurrenceOccurrence, cancelRecurrenceOccurrence, deletePendingOperation, annulOperation } from '../api/finance'
import type { Operation, OperationPage, RecurrenceOccurrence } from '../api/types'
import { MovementDetailsModal } from '../features/movements/components/MovementDetailsModal'
import { EditMovementForm, MovementForm } from '../features/movements/components/MovementForm'
import { movementName, movementAccount, stateLabel, purchaseAllocationForMonth, purchaseInstallmentLabelForMonth } from '../features/movements/utils'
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
  const [operationsLoading, setOperationsLoading] = useState(false)
  const [operationsError, setOperationsError] = useState<string | null>(null)
  const [selectedMovement, setSelectedMovement] = useState<Operation | null>(null)
  const [editingOperation, setEditingOperation] = useState<Operation | null>(null)
  const [recurrenceOccurrence, setRecurrenceOccurrence] = useState<RecurrenceOccurrence | undefined>()
  const requestKeys = useRef(new Map<string, string>())
  const loadMoreRef = useRef<HTMLDivElement | null>(null)
  const [viewport, setViewport] = useState<PreviewViewport>('desktop')
  const [activeFilter, setActiveFilter] = useState('Todos')
  const [searchTerm, setSearchTerm] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [activeNavigation, setActiveNavigation] = useState('Movimentos')
  const [feedback, setFeedback] = useState('')
  const [feedbackSeverity, setFeedbackSeverity] = useState<'success' | 'info' | 'warning' | 'error'>('info')
  const [fabAnchor, setFabAnchor] = useState<HTMLElement | null>(null)
  const [creationType, setCreationType] = useState<'expense' | 'income' | 'transfer' | null>(null)
  const fabOpen = Boolean(fabAnchor)
  const notify = (message: string, severity: 'success' | 'info' | 'warning' | 'error' = 'info') => { setFeedback(message); setFeedbackSeverity(severity) }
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
      const state = activeFilter === 'Pendentes' ? 'PENDING' : activeFilter === 'Realizados' ? 'REALIZED' : undefined
      return fetchOperationsPage({ month, page, perPage: 25, state, search: debouncedSearch }, controller.signal)
        .then((nextPage) => { setOperationsPage((current) => page > 1 && current ? { ...nextPage, items: [...current.items, ...nextPage.items], reconstructed_items: [...(current.reconstructed_items ?? []), ...(nextPage.reconstructed_items ?? [])] } : nextPage) })
        .catch((error: unknown) => { if (!controller.signal.aborted) setOperationsError(error instanceof Error ? error.message : 'Não foi possível carregar os movimentos.') })
        .finally(() => { if (!controller.signal.aborted) setOperationsLoading(false) })
    })
    return () => controller.abort()
  }, [month, page, activeFilter, debouncedSearch, reloadVersion, user, authLoading])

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

  const lastOperationsPage = operationsPage?.meta.last_page
  useEffect(() => {
    const target = loadMoreRef.current
    if (!target || operationsLoading || !lastOperationsPage || page >= lastOperationsPage) return
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setPage((current) => current + 1)
    }, { rootMargin: '240px' })
    observer.observe(target)
    return () => observer.disconnect()
  }, [page, lastOperationsPage, operationsLoading])

  const confirmPendingOperation = async (operationId: number, accountId: number, effectiveAt: string) => {
    await confirmOperation(operationId, { account_id: accountId, effective_at: effectiveAt })
    setSelectedMovement(null); refreshFinancialData(); notify('Movimento confirmado como realizado.', 'success')
  }
  const deletePendingMovement = async (operationId: number) => {
    await deletePendingOperation(operationId)
    setSelectedMovement(null); refreshFinancialData(); notify('Movimento pendente eliminado.', 'success')
  }
  const annulMovement = async (operationId: number, operationType: 'EXPENSE' | 'INCOME') => {
    const key = getRequestKey('operation-annulment', operationId)
    await annulOperation(operationId, key)
    clearRequestKey('operation-annulment', operationId)
    setSelectedMovement(null)
    refreshFinancialData()
    notify(operationType === 'INCOME'
      ? 'Recebimento anulado: foi criada uma despesa de igual valor na mesma conta.'
      : 'Pagamento anulado: foi criado um rendimento de igual valor na mesma conta.', 'success')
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
  const openPurchaseInvoice = (cardId: number, invoiceId: number, purchaseId: number) => {
    window.location.assign('/?orbePage=Cartões&cardId=' + cardId + '&invoiceId=' + invoiceId + '&purchaseId=' + purchaseId)
  }
  const openCreation = (type: 'expense' | 'income' | 'transfer') => { setCreationType(type); setFabAnchor(null) }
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
              <Box component="section" className="ds-movements-section">
                <Paper variant="outlined" className="ds-panel ds-transactions-panel">
                  <Stack direction="row" className="ds-panel-heading" sx={{ alignItems: "flex-start", justifyContent: "space-between", gap: 1.5 }}>
                    <Box><Typography variant="subtitle1" sx={{ fontWeight: 800 }}>Todos os movimentos</Typography><Typography variant="body2" color="text.secondary">Acompanhe as operações financeiras.</Typography></Box>
                    <Typography className="ds-results-count">{operationsPage?.meta.total ?? 0} movimentos</Typography>
                  </Stack>
                  <Stack direction="row" className="ds-list-toolbar" sx={{ alignItems: "center", gap: 1 }}>
                    <TextField fullWidth size="small" type="search" value={searchTerm} onChange={(event) => { setSearchTerm(event.target.value); setPage(1) }} placeholder="Pesquisar movimentos" aria-label="Pesquisar movimentos" slotProps={{ input: { startAdornment: <InputAdornment position="start"><AppIcon name="search" size={17}/></InputAdornment> } }}/>
                    <Tooltip title="Limpar filtros"><IconButton aria-label="Limpar filtros" onClick={() => { setActiveFilter('Todos'); setSearchTerm(''); setPage(1) }} sx={{ border: '1px solid var(--orbe-border)', borderRadius: 2 }}><AppIcon name="filter" size={16}/></IconButton></Tooltip>
                  </Stack>
                  <ToggleButtonGroup exclusive size="small" value={activeFilter} onChange={(_, value: string | null) => { if (value) { setActiveFilter(value); setPage(1) } }} aria-label="Filtrar movimentos por estado" className="ds-filter-row">
                    {['Todos', 'Pendentes', 'Realizados'].map((filter) => <ToggleButton key={filter} value={filter}>{filter}</ToggleButton>)}
                  </ToggleButtonGroup>
                  {operationsLoading && <Box className="ds-empty-state"><Typography color="text.secondary">A carregar movimentos…</Typography></Box>}
                  {!operationsLoading && operationsError && <Box className="ds-empty-state"><Alert severity="error" action={<Button color="inherit" size="small" onClick={() => setReloadVersion((value) => value + 1)}>Tentar novamente</Button>}>{operationsError}{!user && !authLoading ? <Button color="inherit" size="small" onClick={() => window.location.assign("/")}>Abrir aplicação</Button> : null}</Alert></Box>}
                  {!operationsLoading && !operationsError && visibleOperations.length === 0 && <Box className="ds-empty-state"><Typography color="text.secondary">Não existem movimentos para os critérios selecionados.</Typography></Box>}
                  <List disablePadding className="ds-transaction-list">
                    {!operationsLoading && !operationsError && visibleOperations.map((operation) => {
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
                          <Stack className="ds-transaction-meta" direction="row" sx={{ alignItems: "flex-end", gap: 0.5 }}>
                            <Stack sx={{ alignItems: "flex-end", gap: 0.5 }}>
                              <Typography variant="body2" className={isIncome ? "ds-positive" : ""} sx={{ fontWeight: 750 }}>{signedAmount}</Typography>
                              <Chip size="small" variant="outlined" color={statusColor} label={status}/>
                            </Stack>
                          </Stack>
                        </ListItemButton>
                    })}
                  </List>
                  <Box ref={loadMoreRef} aria-hidden="true" sx={{ height: 1 }} />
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
              <MenuItem onClick={() => openCreation('expense')}><ListItemIcon><AppIcon name="expense" size={18}/></ListItemIcon>Novo gasto</MenuItem>
              <MenuItem onClick={() => openCreation('income')}><ListItemIcon><AppIcon name="income" size={18}/></ListItemIcon>Novo rendimento</MenuItem>
              <MenuItem onClick={() => openCreation('transfer')}><ListItemIcon><AppIcon name="transfer" size={18}/></ListItemIcon>Nova transferência</MenuItem>
            </Menu>
          </Box>

          {creationType ? <MovementForm
            key={creationType}
            kind={creationType}
            accounts={finance.data.accounts}
            cards={finance.data.cards}
            categories={finance.data.categories}
            onClose={closeCreation}
            onSuccess={(message) => { closeCreation(); refreshFinancialData(); notify(message, 'success') }}
          /> : null}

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
            onDeletePendingOperation={deletePendingMovement}
            onAnnulOperation={annulMovement}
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
      <Typography component="footer" className="ds-preview-footer">Protótipo MUI · leitura e formulários de movimentos ligados à API</Typography>
    </Box>
  )
}

export default function DesignSystemPreview() {
  return <OrbeThemeProvider><MUIThemeBridge><CurrencyProvider><AuthProvider><PreviewContent /></AuthProvider></CurrencyProvider></MUIThemeBridge></OrbeThemeProvider>
}
