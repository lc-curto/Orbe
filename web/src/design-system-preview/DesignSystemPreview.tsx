import { useMemo, useState } from 'react'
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

type PreviewViewport = 'mobile' | 'tablet' | 'desktop'
type MovementStatus = 'Realizado' | 'Pendente'
type Movement = {
  id: number; title: string; detail: string; amount: string
  kind: 'income' | 'expense' | 'transfer'; status: MovementStatus
  icon: AppIconName; account?: string; card?: string; dueDate?: string
  invoice?: string; installment?: string; totalAmount?: string; paymentMethod?: string
}

const transactions: Movement[] = [
  { id: 1, title: 'Salário', detail: 'Hoje · Conta principal', amount: '+ 2.450,00 €', kind: 'income', status: 'Realizado', icon: 'income', account: 'Conta principal', paymentMethod: 'Transferência bancária' },
  { id: 2, title: 'Renda', detail: 'Ontem · Habitação', amount: '− 850,00 €', kind: 'expense', status: 'Realizado', icon: 'house', account: 'Conta à ordem', paymentMethod: 'Débito bancário' },
  { id: 3, title: 'Supermercado', detail: '15 dez · Visa Gold · Fatura janeiro', amount: '− 74,35 €', kind: 'expense', status: 'Pendente', icon: 'creditCard', card: 'Visa Gold', invoice: 'Janeiro de 2027', dueDate: '10 jan 2027', totalAmount: '74,35 €', paymentMethod: 'Compra a crédito' },
  { id: 4, title: 'Portátil', detail: '12 dez · Visa Gold · 3/12 prestações', amount: '− 89,90 €', kind: 'expense', status: 'Pendente', icon: 'creditCard', card: 'Visa Gold', invoice: 'Janeiro de 2027', dueDate: '10 jan 2027', installment: '3 de 12', totalAmount: '1.078,80 €', paymentMethod: 'Compra parcelada no cartão' },
  { id: 5, title: 'Seguro automóvel', detail: '10 dez · Conta principal · 2/4 prestações', amount: '− 62,50 €', kind: 'expense', status: 'Pendente', icon: 'expense', account: 'Conta principal', dueDate: '20 dez 2026', installment: '2 de 4', totalAmount: '250,00 €', paymentMethod: 'Pagamento a prazo pela conta' },
  { id: 6, title: 'Transferência', detail: '14 dez · Entre contas', amount: '250,00 €', kind: 'transfer', status: 'Realizado', icon: 'transfer', account: 'Conta principal → Poupança' },
]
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
  const fabOpen = Boolean(fabAnchor)
  const filteredTransactions = transactions.filter((item) =>
    (activeFilter === 'Todos' || item.status === (activeFilter === 'Pendentes' ? 'Pendente' : 'Realizado')) &&
    (item.title + ' ' + item.detail).toLocaleLowerCase('pt-PT').includes(searchTerm.toLocaleLowerCase('pt-PT')),
  )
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
                <Button variant="outlined" size="small" startIcon={<AppIcon name="calendar" size={16}/>} endIcon={<AppIcon name="chevronRight" size={15}/>} onClick={notifyPrototype} className="ds-period-button"><Box component="span" sx={{ whiteSpace: 'nowrap' }}>Dez 2026</Box></Button>
              </Stack>
            </Stack>

            <Box className="ds-page-content">
              <Box component="section" className="ds-kpi-grid" aria-label="Resumo financeiro do período">
                <Card className="ds-kpi-card ds-kpi-income">
                  <CardContent sx={{ p: '16px !important' }}>
                    <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                      <Typography className="ds-kpi-label">Receitas</Typography>
                      <Box className="ds-kpi-icon ds-kpi-icon--income"><AppIcon name="income" size={17}/></Box>
                    </Stack>
                    <Typography className="ds-kpi-value ds-positive">4.250,00 €</Typography>
                    <Typography className="ds-kpi-foot">Total recebido no período</Typography>
                  </CardContent>
                </Card>
                <Card className="ds-kpi-card ds-kpi-expense">
                  <CardContent sx={{ p: '16px !important' }}>
                    <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                      <Typography className="ds-kpi-label">Despesas</Typography>
                      <Box className="ds-kpi-icon ds-kpi-icon--expense"><AppIcon name="expense" size={17}/></Box>
                    </Stack>
                    <Typography className="ds-kpi-value">2.180,00 €</Typography>
                    <Typography className="ds-kpi-foot">Total gasto no período</Typography>
                  </CardContent>
                </Card>
                <Card className="ds-kpi-card ds-kpi-result">
                  <CardContent className="ds-result-content" sx={{ p: '16px !important', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1 }}>
                    <Typography className="ds-kpi-label">Resultado</Typography>
                    <Typography className="ds-kpi-value ds-result-value">+ 2.070,00 €</Typography>
                    <Typography className="ds-kpi-foot">Receitas menos despesas</Typography>
                  </CardContent>
                </Card>
              </Box>

              <Box component="section" className="ds-movements-section">
                <Paper variant="outlined" className="ds-panel ds-transactions-panel">
                  <Stack direction="row" className="ds-panel-heading" sx={{ alignItems: "flex-start", justifyContent: "space-between", gap: 1.5 }}>
                    <Box><Typography variant="subtitle1" sx={{ fontWeight: 800 }}>Todos os movimentos</Typography><Typography variant="body2" color="text.secondary">Acompanhe as operações financeiras.</Typography></Box>
                    <Typography className="ds-results-count">{filteredTransactions.length} movimentos</Typography>
                  </Stack>
                  <Stack direction="row" className="ds-list-toolbar" sx={{ alignItems: "center", gap: 1 }}>
                    <TextField fullWidth size="small" type="search" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="Pesquisar movimentos" aria-label="Pesquisar movimentos" slotProps={{ input: { startAdornment: <InputAdornment position="start"><AppIcon name="search" size={17}/></InputAdornment> } }}/>
                    <Tooltip title="Limpar filtros"><IconButton aria-label="Limpar filtros" onClick={() => { setActiveFilter('Todos'); setSearchTerm('') }} sx={{ border: '1px solid var(--orbe-border)', borderRadius: 2 }}><AppIcon name="filter" size={16}/></IconButton></Tooltip>
                  </Stack>
                  <ToggleButtonGroup exclusive size="small" value={activeFilter} onChange={(_, value: string | null) => value && setActiveFilter(value)} aria-label="Filtrar movimentos por estado" className="ds-filter-row">
                    {['Todos', 'Pendentes', 'Realizados'].map((filter) => <ToggleButton key={filter} value={filter}>{filter}</ToggleButton>)}
                  </ToggleButtonGroup>
                  <List disablePadding className="ds-transaction-list">
                    {filteredTransactions.map((transaction) => <ListItemButton key={transaction.id} onClick={() => setSelectedMovement(transaction)} className="ds-transaction-row" aria-label={`Ver detalhes de ${transaction.title}`}>
                      <ListItemIcon><Box className={`ds-transaction-icon ds-transaction-icon--${transaction.kind}`}><AppIcon name={transaction.icon} size={18}/></Box></ListItemIcon>
                      <ListItemText primary={transaction.title} secondary={transaction.detail} className="ds-transaction-copy" />
                      <Stack className="ds-transaction-meta" sx={{ alignItems: "flex-end", gap: 0.5 }}><Typography variant="body2" className={transaction.kind === 'income' ? 'ds-positive' : ''} sx={{ fontWeight: 750 }}>{transaction.amount}</Typography><Chip size="small" variant="outlined" color={transaction.status === 'Pendente' ? 'warning' : 'success'} label={transaction.status}/></Stack>
                    </ListItemButton>)}
                    {filteredTransactions.length === 0 && <Box className="ds-empty-state"><Typography color="text.secondary">Nenhum movimento corresponde à pesquisa ou ao filtro selecionado.</Typography></Box>}
                  </List>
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

          <Dialog open={Boolean(selectedMovement)} onClose={() => setSelectedMovement(null)} disablePortal fullWidth maxWidth="sm" sx={{ position: 'absolute', inset: 0, '& .MuiDialog-paper': { m: 2, maxHeight: 'calc(100% - 32px)' } }}>
            {selectedMovement && <>
              <DialogTitle sx={{ pr: 7 }}> {selectedMovement.title}<Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>DETALHE DO MOVIMENTO</Typography>
                <IconButton aria-label="Fechar detalhes" onClick={() => setSelectedMovement(null)} sx={{ position: 'absolute', right: 12, top: 12 }}><AppIcon name="close" size={18}/></IconButton>
              </DialogTitle>
              <DialogContent dividers>
                <Paper variant="outlined" sx={{ p: 2, mb: 2, bgcolor: 'var(--orbe-surface-muted)' }}>
                  <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 1 }}><Typography variant="h5" className={selectedMovement.kind === 'income' ? 'ds-positive' : ''} sx={{ fontWeight: 800 }}>{selectedMovement.amount}</Typography><Chip label={selectedMovement.status} color={selectedMovement.status === 'Pendente' ? 'warning' : 'success'} variant="outlined"/></Stack>
                </Paper>
                <Box className="ds-detail-fields">{detailFields.map(([label, value, icon]) => <Box key={label}><Typography variant="caption" color="text.secondary"><AppIcon name={icon as AppIconName} size={14}/> {label}</Typography><Typography variant="body2" sx={{ fontWeight: 650 }}>{value}</Typography></Box>)}</Box>
                {!selectedMovement.card && <Stack direction="row" sx={{ alignItems: "center", justifyContent: "flex-end", gap: 1, mt: 2, flexWrap: "wrap" }}>
                  <Button variant="outlined" startIcon={<AppIcon name="edit" size={16}/>} onClick={() => { setSelectedMovement(null); notify('Edição demonstrativa: o formulário de edição será apresentado nesta etapa.', 'info') }}>Editar</Button>
                  {selectedMovement.status === 'Pendente' && selectedMovement.kind !== 'transfer' && <Button variant="contained" startIcon={<AppIcon name="shield" size={16}/>} onClick={() => { setSelectedMovement(null); notify('Ação demonstrativa: operação pendente selecionada para liquidação.', 'info') }}>Liquidar</Button>}
                  {selectedMovement.kind === 'transfer' && <Button color="error" variant="outlined" startIcon={<AppIcon name="trash" size={16}/>} onClick={() => setTransferCancelOpen(true)}>Cancelar transferência</Button>}
                </Stack>}
                {selectedMovement.card && <Stack spacing={1.25} sx={{ mt: 2 }}>
                  <Typography variant="body2" color="text.secondary">A gestão desta compra é feita na fatura do cartão.</Typography>
                  <Button
                    fullWidth
                    variant="outlined"
                    startIcon={<AppIcon name="creditCard" size={16}/>}
                    endIcon={<AppIcon name="chevronRight" size={16}/>}
                    onClick={() => {
                      const invoiceLabel = selectedMovement.invoice ?? 'fatura do cartão'
                      setSelectedMovement(null)
                      setActiveNavigation('Cartões')
                      setFeedback(`Protótipo: abrir a ${invoiceLabel} do cartão ${selectedMovement.card} na área Cartões.`)
                    }}
                  >
                    Ver fatura {selectedMovement.invoice ? `· ${selectedMovement.invoice}` : 'do cartão'}
                  </Button>
                </Stack>}
                <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 2 }}>Dados demonstrativos. As ações não alteram o motor financeiro.</Typography>
              </DialogContent>
            </>}
          </Dialog>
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
