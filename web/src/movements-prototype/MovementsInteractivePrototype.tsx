import { useMemo, useState, type FormEvent, type ReactNode, type MouseEvent } from 'react'
import {
  Alert, Avatar, Box, Breadcrumbs, Button, Card, CardContent, Chip, Dialog, DialogActions,
  DialogContent, DialogTitle, Divider, Drawer, Fab, FormControlLabel, IconButton,
  InputAdornment, List, ListItemButton, ListItemText, Menu, MenuItem, Pagination,
  Paper, Radio, RadioGroup, Snackbar, Stack, Switch, Tab, Tabs, TextField,
  ToggleButton, ToggleButtonGroup, Tooltip, Typography,
} from '@mui/material'
import { useTheme } from '../features/theme/useTheme'
import type { ColorPalette } from '../features/theme/types'
import { AppIcon, type AppIconName } from '../shared/components/AppIcon'
import {
  actionLabel, getDemoActions, initialDemoMovements, primaryAction, statusLabel,
  type DemoAction, type DemoMovement, type DemoMovementStatus, type DemoMovementType,
} from './model'

type Viewport = 'desktop' | 'tablet' | 'mobile'
type FormMode = 'expense' | 'income' | 'transfer' | 'edit' | 'duplicate' | 'confirm' | 'payInstallment' | 'adjustPlan' | 'recurrence' | 'invoicePayment' | 'refund'
type FormValues = Record<string, string | number | boolean>

const money = (value: number) => new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format(value)
const dateLabel = (value: string) => {
  const parts = value.slice(0, 10).split('-').map(Number)
  return new Intl.DateTimeFormat('pt-PT', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(parts[0], parts[1] - 1, parts[2]))
}
const monthLabel = (value: string) => {
  const parts = value.split('-').map(Number)
  return new Intl.DateTimeFormat('pt-PT', { month: 'long', year: 'numeric' }).format(new Date(parts[0], parts[1] - 1, 1))
}
const shiftMonth = (value: string, delta: number) => {
  const parts = value.split('-').map(Number)
  const date = new Date(parts[0], parts[1] - 1 + delta, 1)
  return String(date.getFullYear()) + '-' + String(date.getMonth() + 1).padStart(2, '0')
}
const addMonths = (value: string, delta: number) => {
  const parts = value.split('-').map(Number)
  const monthStart = new Date(parts[0], parts[1] - 1 + delta, 1)
  const lastDay = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0).getDate()
  return String(monthStart.getFullYear()) + '-' + String(monthStart.getMonth() + 1).padStart(2, '0') + '-' + String(Math.min(parts[2], lastDay)).padStart(2, '0')
}
const typeIcon: Record<DemoMovementType, AppIconName> = {
  expense: 'expense', income: 'income', transfer: 'transfer', cardPurchase: 'creditCard',
  accountInstallment: 'calendar', invoicePayment: 'creditCard', refund: 'income', openingBalance: 'wallet',
}
const statusColor: Record<DemoMovementStatus, 'success' | 'warning' | 'default' | 'error'> = {
  pending: 'warning', realized: 'success', partial: 'warning', cancelled: 'default', reversed: 'error',
}
const labels: Record<DemoMovementType, string> = {
  expense: 'Gasto', income: 'Rendimento', transfer: 'Transferência', cardPurchase: 'Compra no cartão',
  accountInstallment: 'Prestação por conta', invoicePayment: 'Liquidação de fatura', refund: 'Devolução de compra', openingBalance: 'Saldo inicial',
}
const statusOptions: Array<{ value: DemoMovementStatus | 'all'; label: string }> = [
  { value: 'all', label: 'Todos' }, { value: 'pending', label: 'Pendentes' },
  { value: 'realized', label: 'Realizados' }, { value: 'partial', label: 'Parciais' },
  { value: 'cancelled', label: 'Cancelados' }, { value: 'reversed', label: 'Estornados' },
]
const typeOptions: Array<{ value: DemoMovementType | 'all'; label: string }> = [
  { value: 'all', label: 'Todos os tipos' }, { value: 'expense', label: 'Gastos' },
  { value: 'income', label: 'Rendimentos' }, { value: 'transfer', label: 'Transferências' },
  { value: 'cardPurchase', label: 'Compras no cartão' }, { value: 'accountInstallment', label: 'Prestações por conta' },
  { value: 'invoicePayment', label: 'Liquidações de fatura' },
]
const references = [
  ['MUI Material UI', '99,5 mil', 'Componentes, temas e acessibilidade.', 'https://github.com/mui/material-ui'],
  ['React Admin', '27 mil', 'Listas, filtros, formulários e gestão.', 'https://github.com/marmelab/react-admin'],
  ['Refine', '36,1 mil', 'Separação entre apresentação, dados e ações.', 'https://github.com/refinedev/refine'],
  ['Actual Budget', '30,9 mil', 'Fluxos reais, lista cronológica e interações com transações.', 'https://github.com/actualbudget/actual'],
  ['Sure', '19,5 mil', 'Dashboard e gestão financeira pessoal.', 'https://github.com/we-promise/sure'],
  ['MUI X', '5,9 mil', 'Componentes avançados de dados e tabelas.', 'https://github.com/mui/mui-x'],
  ['Mantis MUI', '971', 'Exemplo de implementação com React 19 e MUI 9.', 'https://github.com/codedthemes/mantis-free-react-admin-template'],
] as const

function StateChip({ status }: { status: DemoMovementStatus }) {
  return <Chip size="small" label={statusLabel(status)} color={statusColor[status]} variant={status === 'realized' ? 'filled' : 'outlined'} />
}

function Amount({ item, strong = false }: { item: DemoMovement; strong?: boolean }) {
  const prefix = item.type === 'income' || item.type === 'refund' ? '+' : item.type === 'expense' || item.type === 'accountInstallment' ? '−' : ''
  const color = item.type === 'income' || item.type === 'refund' ? 'success.main' : 'text.primary'
  return <Typography className="movement-prototype-amount" sx={{ fontWeight: strong ? 800 : 700, color, whiteSpace: 'nowrap' }}>{prefix}{money(item.amount)}</Typography>
}

function MetaLine({ label, value }: { label: string; value?: string }) {
  if (!value) return null
  return <Stack direction="row" spacing={2} sx={{ py: 0.75, justifyContent: 'space-between', alignItems: 'baseline' }}>
    <Typography variant="body2" sx={{ color: 'text.secondary' }}>{label}</Typography>
    <Typography variant="body2" sx={{ fontWeight: 650, textAlign: 'right' }}>{value}</Typography>
  </Stack>
}

function FormDialog({
  mode, movement, mobile, container, scope, onClose, onSubmit,
}: {
  mode: FormMode
  movement?: DemoMovement
  mobile: boolean
  container?: HTMLElement | null
  scope: 'single' | 'following'
  onClose: () => void
  onSubmit: (values: FormValues) => void
}) {
  const [kind, setKind] = useState<'expense' | 'income'>(movement?.type === 'income' || mode === 'income' ? 'income' : 'expense')
  const [title, setTitle] = useState(movement?.title ?? '')
  const [amount, setAmount] = useState(String(movement?.amount ?? ''))
  const [category, setCategory] = useState(movement?.category ?? '')
  const [status, setStatus] = useState<DemoMovementStatus>(movement?.status ?? 'pending')
  const [date, setDate] = useState(movement?.date ?? '2026-12-18')
  const [account, setAccount] = useState(movement?.account ?? '')
  const [origin, setOrigin] = useState(movement?.sourceAccount ?? '')
  const [destination, setDestination] = useState(movement?.destinationAccount ?? '')
  const [paymentMethod, setPaymentMethod] = useState<'account' | 'card'>('account')
  const [paymentMode, setPaymentMode] = useState<'immediate' | 'future' | 'installments'>(movement?.status === 'realized' ? 'immediate' : 'future')
  const [card, setCard] = useState(movement?.card ?? '')
  const [installments, setInstallments] = useState('1')
  const [firstPaid, setFirstPaid] = useState(false)
  const [firstPaidAccount, setFirstPaidAccount] = useState('')
  const [firstPaidDate, setFirstPaidDate] = useState('2026-12-18')
  const [recurring, setRecurring] = useState(Boolean(movement?.recurring))
  const [frequency, setFrequency] = useState<'Semanal' | 'Mensal' | 'Anual'>(movement?.recurring?.frequency ?? 'Mensal')
  const [endDate, setEndDate] = useState('')
  const [seriesScope, setSeriesScope] = useState<'single' | 'following'>(scope)
  const [notes, setNotes] = useState('')
  const [remaining, setRemaining] = useState(String(movement?.installment?.remaining ?? ''))
  const [nextDue, setNextDue] = useState('2027-01-20')
  const [refundDestination, setRefundDestination] = useState<'invoice' | 'account'>('invoice')
  const [refundPlanAction, setRefundPlanAction] = useState<'KEEP' | 'REDUCED' | 'CANCELLED'>('KEEP')

  const isCommon = ['expense', 'income', 'edit', 'duplicate', 'recurrence'].includes(mode)
  const isTransfer = mode === 'transfer'
  const isConfirm = mode === 'confirm' || mode === 'payInstallment'
  const titleMap: Record<FormMode, string> = {
    expense: 'Novo gasto', income: 'Novo rendimento', transfer: 'Nova transferência',
    edit: 'Editar movimento', duplicate: 'Duplicar movimento',
    confirm: movement?.type === 'income' ? 'Confirmar recebimento' : 'Confirmar pagamento',
    payInstallment: 'Pagar prestação', adjustPlan: 'Alterar prestações futuras',
    recurrence: 'Editar recorrência', invoicePayment: 'Registar pagamento de fatura', refund: 'Devolver compra',
  }

  const valid = () => {
    if (isConfirm) return Boolean(account && date && date <= '2026-12-18')
    if (mode === 'adjustPlan') return Boolean(Number(remaining) > 0 && nextDue)
    if (mode === 'invoicePayment') return Boolean(Number(amount) > 0 && account && date && date <= '2026-12-18')
    if (mode === 'refund') return Boolean(Number(amount) > 0 && date && date <= '2026-12-18' && (refundDestination === 'invoice' || account))
    if (isTransfer) return Boolean(Number(amount) > 0 && origin && destination && origin !== destination)
    return Boolean(title.trim() && Number(amount) > 0 && category && date)
      && (recurring || paymentMethod === 'card' || status !== 'realized' || Boolean(account))
      && (paymentMode !== 'installments' || !firstPaid || Boolean(firstPaidAccount && firstPaidDate && firstPaidDate <= '2026-12-18'))
      && (kind === 'income' ? status !== 'realized' || Boolean(account) : paymentMethod !== 'card' || Boolean(card))
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!valid()) return
    onSubmit({
      mode, type: kind, title: title.trim(), amount: Number(amount), category, status,
      date, account, origin, destination, paymentMethod, paymentMode, card,
      installments: Number(installments), firstPaid, firstPaidAccount, firstPaidDate,
      recurring, frequency, endDate, scope: seriesScope, notes,
      remaining: Number(remaining), nextDue, refundDestination, refundPlanAction,
    })
  }

  const footer = (
    <Stack direction="row" spacing={1} sx={{ pt: 2, justifyContent: 'flex-end' }}>
      <Button color="inherit" onClick={onClose}>Cancelar</Button>
      <Button variant="contained" type="submit" form="movement-demo-form" disabled={!valid()}>
        {mode === 'duplicate' ? 'Criar cópia' : isConfirm ? 'Confirmar no protótipo' : mode === 'adjustPlan' ? 'Guardar novo plano' : mode === 'invoicePayment' ? 'Rever pagamento' : mode === 'refund' ? 'Rever devolução' : isTransfer ? 'Guardar transferência' : mode === 'recurrence' ? 'Guardar recorrência' : mode === 'edit' ? 'Guardar alterações' : kind === 'income' ? 'Guardar rendimento' : 'Guardar gasto'}
      </Button>
    </Stack>
  )

  const body = (
    <Box component="form" id="movement-demo-form" onSubmit={submit} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {(mode === 'expense' || mode === 'income') ? (
        <ToggleButtonGroup size="small" exclusive fullWidth value={kind} onChange={(_, value: 'expense' | 'income' | null) => { if (value) setKind(value) }}>
          <ToggleButton value="expense">Gasto</ToggleButton><ToggleButton value="income">Rendimento</ToggleButton>
        </ToggleButtonGroup>
      ) : null}

      {isCommon ? (
        <>
          <TextField label="Descrição" value={title} onChange={event => setTitle(event.target.value)} fullWidth required/>
          <TextField label="Valor total" type="number" value={amount} onChange={event => setAmount(event.target.value)} fullWidth required slotProps={{ htmlInput: { min: 0.01, step: 0.01 }, input: { startAdornment: <InputAdornment position="start">€</InputAdornment> } }}/>
          <TextField select label="Categoria" value={category} onChange={event => setCategory(event.target.value)} fullWidth required>
            {['Alimentação', 'Habitação', 'Comunicações', 'Transporte', 'Equipamento', 'Serviços', 'Rendimento', 'Saúde', 'Outros'].map(option => <MenuItem key={option} value={option}>{option}</MenuItem>)}
          </TextField>
          <TextField type="date" label="Data" value={date} onChange={event => setDate(event.target.value)} fullWidth required slotProps={{ inputLabel: { shrink: true }}}/>
          {mode === 'recurrence' ? (
            <RadioGroup value={seriesScope} onChange={event => setSeriesScope(event.target.value as 'single' | 'following')}>
              <FormControlLabel value="single" control={<Radio size="small"/>} label="Esta ocorrência"/>
              <FormControlLabel value="following" control={<Radio size="small"/>} label="Esta e as seguintes"/>
            </RadioGroup>
          ) : (
            <FormField label="Estado">
              <RadioGroup row value={status} onChange={event => setStatus(event.target.value as DemoMovementStatus)}>
                <FormControlLabel value="pending" control={<Radio size="small"/>} label="Pendente"/>
                <FormControlLabel value="realized" control={<Radio size="small"/>} label="Realizado"/>
              </RadioGroup>
            </FormField>
          )}

          {kind === 'expense' && mode !== 'recurrence' ? (
            <>
              <FormField label="Como será pago?">
                <RadioGroup row value={paymentMethod} onChange={event => setPaymentMethod(event.target.value as 'account' | 'card')}>
                  <FormControlLabel value="account" control={<Radio size="small"/>} label="Conta"/>
                  <FormControlLabel value="card" control={<Radio size="small"/>} label="Cartão"/>
                </RadioGroup>
              </FormField>
              {paymentMethod === 'account' ? (
                <>
                  <FormField label="Modalidade">
                    <ToggleButtonGroup size="small" exclusive fullWidth value={paymentMode} onChange={(_, value: typeof paymentMode | null) => { if (value) { setPaymentMode(value); setStatus(value === 'immediate' ? 'realized' : 'pending') } }}>
                      <ToggleButton value="immediate">Imediato</ToggleButton><ToggleButton value="future">Data futura</ToggleButton><ToggleButton value="installments">Prestações</ToggleButton>
                    </ToggleButtonGroup>
                  </FormField>
                  {paymentMode === 'immediate' && status === 'realized' ? (
                    <TextField select label="Conta utilizada" value={account} onChange={event => setAccount(event.target.value)} fullWidth required>
                      {['Conta principal', 'Poupança', 'Carteira'].map(option => <MenuItem key={option} value={option}>{option}</MenuItem>)}
                    </TextField>
                  ) : null}
                  {paymentMode === 'future' ? <Alert severity="info" variant="outlined">O gasto permanece pendente. Não é apresentado destino de liquidação nesta fase.</Alert> : null}
                  {paymentMode === 'installments' ? (
                    <>
                      <TextField label="Quantidade de prestações" type="number" value={installments} onChange={event => setInstallments(event.target.value)} fullWidth slotProps={{ htmlInput: { min: 2, max: 120 } }}/>
                      <TextField type="date" label="Vencimento da primeira prestação" value={date} onChange={event => setDate(event.target.value)} fullWidth slotProps={{ inputLabel: { shrink: true }}}/>
                      <FormControlLabel control={<Switch checked={firstPaid} onChange={event => setFirstPaid(event.target.checked)}/>} label="Já paguei a primeira prestação"/>
                      {firstPaid ? <>
                        <TextField select label="Conta usada no primeiro pagamento" value={firstPaidAccount} onChange={event => setFirstPaidAccount(event.target.value)} fullWidth required>
                          {['Conta principal', 'Poupança', 'Carteira'].map(option => <MenuItem key={option} value={option}>{option}</MenuItem>)}
                        </TextField>
                        <TextField type="date" label="Data efetiva do primeiro pagamento" value={firstPaidDate} onChange={event => setFirstPaidDate(event.target.value)} fullWidth required slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: '2026-12-18' } }}/>
                      </> : null}
                    </>
                  ) : null}
                </>
              ) : (
                <>
                  <TextField select label="Cartão de crédito" value={card} onChange={event => setCard(event.target.value)} fullWidth required>
                    {['Visa Infinite', 'Mastercard Gold'].map(option => <MenuItem key={option} value={option}>{option}</MenuItem>)}
                  </TextField>
                  <FormField label="Tipo de compra">
                    <RadioGroup row value={installments === '1' ? 'single' : 'installments'} onChange={event => setInstallments(event.target.value === 'single' ? '1' : '12')}>
                      <FormControlLabel value="single" control={<Radio size="small"/>} label="Única"/>
                      <FormControlLabel value="installments" control={<Radio size="small"/>} label="Parcelada"/>
                    </RadioGroup>
                  </FormField>
                  {installments !== '1' ? <TextField label="Quantidade de prestações" type="number" value={installments} onChange={event => setInstallments(event.target.value)} fullWidth slotProps={{ htmlInput: { min: 2, max: 120 } }}/> : null}
                  <Alert severity="info" variant="outlined">Uma compra original, com alocações por fatura. Sem criação de despesas artificiais por prestação.</Alert>
                </>
              )}
            </>
          ) : null}

          {kind === 'income' && status === 'realized' && mode !== 'recurrence' ? (
            <TextField select label="Conta onde foi recebido" value={account} onChange={event => setAccount(event.target.value)} fullWidth required>
              {['Conta principal', 'Poupança', 'Carteira'].map(option => <MenuItem key={option} value={option}>{option}</MenuItem>)}
            </TextField>
          ) : null}
          {mode !== 'recurrence' ? <FormControlLabel control={<Switch checked={recurring} onChange={event => { setRecurring(event.target.checked); if (event.target.checked) setStatus('pending') }}/>} label="Programar recorrência"/> : null}
          {(recurring || mode === 'recurrence') ? (
            <>
              <TextField select label="Periodicidade" value={frequency} onChange={event => setFrequency(event.target.value as typeof frequency)} fullWidth>
                {['Semanal', 'Mensal', 'Anual'].map(option => <MenuItem key={option} value={option}>{option}</MenuItem>)}
              </TextField>
              <TextField type="date" label="Data de fim (opcional)" value={endDate} onChange={event => setEndDate(event.target.value)} fullWidth slotProps={{ inputLabel: { shrink: true }}}/>
            </>
          ) : null}
          <Alert severity="info" variant="outlined">Observações não são persistidas pela API nesta versão; o protótipo não apresenta este campo como gravável.</Alert>
        </>
      ) : null}

      {isTransfer ? (
        <>
          <TextField label="Valor" type="number" value={amount} onChange={event => setAmount(event.target.value)} fullWidth required slotProps={{ htmlInput: { min: 0.01, step: 0.01 }, input: { startAdornment: <InputAdornment position="start">€</InputAdornment> } }}/>
          <TextField select label="Conta de origem" value={origin} onChange={event => setOrigin(event.target.value)} fullWidth required>
            {['Conta principal', 'Poupança', 'Carteira'].map(option => <MenuItem key={option} value={option}>{option}</MenuItem>)}
          </TextField>
          <Box sx={{ display: 'flex', justifyContent: 'center' }}><AppIcon name="transfer" color="var(--orbe-muted)" size={22}/></Box>
          <TextField select label="Conta de destino" value={destination} onChange={event => setDestination(event.target.value)} fullWidth required>
            {['Conta principal', 'Poupança', 'Carteira'].filter(option => option !== origin).map(option => <MenuItem key={option} value={option}>{option}</MenuItem>)}
          </TextField>
          <TextField label="Observações (opcional)" value={notes} onChange={event => setNotes(event.target.value)} multiline minRows={2} fullWidth/>
          <Alert severity="info" variant="outlined">Uma transferência representa duas pernas associadas. Este protótipo não cria efeitos financeiros.</Alert>
        </>
      ) : null}

      {isConfirm ? (
        <>
          <Alert severity="info" variant="outlined">Confirme o destino e a data efetiva. Uma data futura não pode ser registada como operação realizada.</Alert>
          <TextField select label="Conta efetiva" value={account} onChange={event => setAccount(event.target.value)} fullWidth required>
            {['Conta principal', 'Poupança', 'Carteira'].map(option => <MenuItem key={option} value={option}>{option}</MenuItem>)}
          </TextField>
          <TextField type="date" label="Data efetiva" value={date} onChange={event => setDate(event.target.value)} fullWidth required slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: '2026-12-18' } }}/>
        </>
      ) : null}

      {mode === 'adjustPlan' ? (
        <>
          <Alert severity="warning" variant="outlined">Apenas prestações futuras pendentes são reorganizadas. Prestações pagas e a quantidade total não são alteradas.</Alert>
          <TextField label="Novo valor total em aberto" type="number" value={remaining} onChange={event => setRemaining(event.target.value)} fullWidth required slotProps={{ input: { startAdornment: <InputAdornment position="start">€</InputAdornment> } }}/>
          <TextField type="date" label="Novo vencimento da próxima prestação" value={nextDue} onChange={event => setNextDue(event.target.value)} fullWidth required slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: '2026-12-18' } }}/>
        </>
      ) : null}

      {mode === 'invoicePayment' ? (
        <>
          <Alert severity="info" variant="outlined">Pagamento parcial ou total da fatura. A liquidação não cria uma segunda despesa.</Alert>
          <MetaLine label="Cartão" value="Visa Infinite"/><MetaLine label="Fatura" value="Dezembro 2026"/><MetaLine label="Em aberto (exemplo)" value={money(840)}/>
          <TextField label="Valor a pagar" type="number" value={amount} onChange={event => setAmount(event.target.value)} fullWidth required slotProps={{ htmlInput: { min: 0.01, max: 840, step: 0.01 } }}/>
          <TextField select label="Conta de origem" value={account} onChange={event => setAccount(event.target.value)} fullWidth required>
            {['Conta principal', 'Poupança', 'Carteira'].map(option => <MenuItem key={option} value={option}>{option}</MenuItem>)}
          </TextField>
          <TextField type="date" label="Data efetiva" value={date} onChange={event => setDate(event.target.value)} fullWidth required slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: '2026-12-18' } }}/>
        </>
      ) : null}

      {mode === 'refund' ? (
        <>
          <Alert severity="info" variant="outlined">A devolução é gerida em Cartões/Faturas. A compra original e os pagamentos históricos permanecem preservados.</Alert>
          <TextField label="Valor a devolver" type="number" value={amount} onChange={event => setAmount(event.target.value)} fullWidth required slotProps={{ htmlInput: { min: 0.01, max: 1248, step: 0.01 } }}/>
          <RadioGroup value={refundDestination} onChange={event => setRefundDestination(event.target.value as 'invoice' | 'account')}>
            <FormControlLabel value="invoice" control={<Radio/>} label="Crédito na fatura"/>
            <FormControlLabel value="account" control={<Radio/>} label="Reembolso numa conta"/>
          </RadioGroup>
          {refundDestination === 'account' ? <TextField select label="Conta de recebimento" value={account} onChange={event => setAccount(event.target.value)} fullWidth>
            {['Conta principal', 'Poupança', 'Carteira'].map(option => <MenuItem key={option} value={option}>{option}</MenuItem>)}
          </TextField> : <TextField select label="Fatura de destino" defaultValue="Visa Infinite · Dezembro 2026" fullWidth>
            <MenuItem value="Visa Infinite · Dezembro 2026">Visa Infinite · Dezembro 2026</MenuItem>
            <MenuItem value="Visa Infinite · Janeiro 2027">Visa Infinite · Janeiro 2027</MenuItem>
          </TextField>}
          <TextField type="date" label="Data efetiva" value={date} onChange={event => setDate(event.target.value)} fullWidth required slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: '2026-12-18' } }}/>
          <TextField select label="Tratamento das prestações futuras" value={refundPlanAction} onChange={event => setRefundPlanAction(event.target.value as typeof refundPlanAction)} fullWidth>
            <MenuItem value="KEEP">Manter o plano</MenuItem><MenuItem value="REDUCED">Reduzir prestações futuras</MenuItem><MenuItem value="CANCELLED">Cancelar prestações elegíveis</MenuItem>
          </TextField>
          <Alert severity="warning" variant="outlined">A alteração do plano depende da confirmação do comerciante/emissor e dos limites de devolução disponíveis.</Alert>
        </>
      ) : null}

      {footer}
    </Box>
  )

  if (mobile) {
    return <Drawer anchor="bottom" open onClose={onClose} ModalProps={{ container: container ?? undefined, keepMounted: true }} sx={{ '& .MuiDrawer-paper': { height: 'min(92vh, 900px)', borderRadius: '18px 18px 0 0', backgroundImage: 'none' } }}>
      <Box sx={{ width: 36, height: 4, borderRadius: 99, bgcolor: 'action.disabled', mx: 'auto', mt: 1.2 }}/>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', px: 2.5, py: 2 }}>
        <Box><Typography variant="h6" sx={{ fontWeight: 800 }}>{titleMap[mode]}</Typography><Typography variant="caption" sx={{ color: 'text.secondary' }}>Protótipo · dados demonstrativos</Typography></Box>
        <IconButton onClick={onClose} aria-label="Fechar"><AppIcon name="close"/></IconButton>
      </Stack>
      <Box sx={{ px: 2.5, pb: 3, overflowY: 'auto' }}>{body}</Box>
    </Drawer>
  }
  return <Dialog open fullWidth maxWidth="sm" onClose={onClose}>
    <DialogTitle><Typography variant="h6" sx={{ fontWeight: 800 }}>{titleMap[mode]}</Typography><Typography variant="caption" sx={{ color: 'text.secondary' }}>Protótipo · dados demonstrativos</Typography></DialogTitle>
    <DialogContent dividers>{body}</DialogContent>
  </Dialog>
}

function FormField({ label, children }: { label: string; children: ReactNode }) {
  return <Stack spacing={0.4}><Typography variant="caption" sx={{ fontWeight: 750, color: 'text.secondary' }}>{label}</Typography>{children}</Stack>
}

function DetailSurface({
  item, mobile, container, onClose, onAction,
}: {
  item: DemoMovement
  mobile: boolean
  container?: HTMLElement | null
  onClose: () => void
  onAction: (action: DemoAction) => void
}) {
  const [tab, setTab] = useState(0)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const allActions = getDemoActions(item).filter(action => action !== 'view')
  const primary = primaryAction(item)
  const summary = (
    <>
      <Box sx={{ px: 3, pt: 2.5, pb: 1.5 }}>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="overline" sx={{ color: 'text.secondary', letterSpacing: 1 }}>DETALHE DO MOVIMENTO</Typography>
            <Typography variant="h5" sx={{ fontWeight: 800 }}>{item.title}</Typography>
            <Stack direction="row" spacing={0.8} sx={{ mt: 1, flexWrap: 'wrap' }}><Chip size="small" label={labels[item.type]} variant="outlined"/><StateChip status={item.status}/></Stack>
          </Box>
          <IconButton onClick={event => setAnchor(event.currentTarget)} aria-label="Mais ações"><AppIcon name="more"/></IconButton>
          <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
            {allActions.map(action => <MenuItem key={action} onClick={() => { setAnchor(null); onAction(action) }}>{actionLabel(action)}</MenuItem>)}
          </Menu>
        </Stack>
        <Typography variant="h3" className="movement-prototype-amount" sx={{ mt: 2, fontWeight: 850 }}><Amount item={item} strong/></Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>{dateLabel(item.date)} · {item.category}</Typography>
      </Box>
      <Tabs value={tab} onChange={(_, value: number) => setTab(value)} variant="fullWidth" sx={{ borderBottom: 1, borderColor: 'divider', px: 2 }}>
        <Tab label="Resumo"/><Tab label="Histórico"/><Tab label="Observações"/>
      </Tabs>
      <Box sx={{ px: 3, py: 2.5, minHeight: 240 }}>
        {tab === 0 ? <Stack spacing={2}>
          <Paper variant="outlined" sx={{ borderRadius: 2, p: 2 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 800, mb: 1 }}>Informações do movimento</Typography>
            <MetaLine label="Tipo" value={labels[item.type]}/><MetaLine label="Categoria" value={item.category}/>
            <MetaLine label="Data" value={dateLabel(item.date)}/><MetaLine label="Estado" value={statusLabel(item.status)}/>
            {item.account ? <MetaLine label="Conta" value={item.account}/> : null}
            {item.recurring ? <MetaLine label="Periodicidade" value={item.recurring.frequency}/> : null}
          </Paper>
          {item.type === 'transfer' ? <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 800, mb: 1 }}>Contas da transferência</Typography>
            <MetaLine label="Origem" value={item.sourceAccount}/><Box sx={{ textAlign: 'center', py: 0.5 }}><AppIcon name="transfer" color="var(--orbe-muted)"/></Box>
            <MetaLine label="Destino" value={item.destinationAccount}/>
            <Alert severity="info" variant="outlined" sx={{ mt: 1 }}>Transferência não é receita nem gasto.</Alert>
          </Paper> : null}
          {item.type === 'cardPurchase' ? <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 800, mb: 1 }}>Compra no cartão</Typography>
            <MetaLine label="Cartão" value={item.card}/><MetaLine label="Fatura" value={item.invoice}/>
            <MetaLine label="Valor original" value={money(item.installment?.total ?? item.amount)}/><MetaLine label="Plano" value={item.installment ? item.installment.count + ' prestações' : 'Compra única'}/>
            <Alert severity="info" variant="outlined" sx={{ mt: 1 }}>Devolução e anulação continuam em Cartões/Faturas.</Alert>
            <Button sx={{ mt: 1 }} variant="outlined" onClick={() => onAction('viewInvoice')}>Ver fatura</Button>
          </Paper> : null}
          {item.type === 'accountInstallment' && item.installment ? <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 800, mb: 1 }}>Plano de prestações</Typography>
            <MetaLine label="Prestação" value={item.installment.sequence + ' de ' + item.installment.count}/>
            <MetaLine label="Valor total" value={money(item.installment.total)}/><MetaLine label="Total pago" value={money(item.installment.paid)}/>
            <MetaLine label="Saldo em aberto" value={money(item.installment.remaining)}/><MetaLine label="Esta prestação" value={money(item.amount)}/><MetaLine label="Vencimento" value={dateLabel(item.dueDate ?? item.date)}/>{item.status === 'realized' ? <MetaLine label="Data do pagamento" value={dateLabel(item.date)}/> : null}
            <Stack direction="row" spacing={1} sx={{ mt: 1 }}><Button variant="outlined" onClick={() => onAction('adjustPlan')}>Alterar futuras</Button></Stack>
          </Paper> : null}
          {item.type === 'invoicePayment' || item.type === 'refund' ? <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 800, mb: 1 }}>{item.type === 'refund' ? 'Destino do crédito' : 'Fatura liquidada'}</Typography>
            <MetaLine label="Cartão" value={item.card}/><MetaLine label="Fatura" value={item.invoice}/><MetaLine label="Conta" value={item.account}/>
            <Alert severity="info" variant="outlined" sx={{ mt: 1 }}>A gestão especializada permanece em Cartões/Faturas.</Alert>
            <Button sx={{ mt: 1 }} variant="outlined" onClick={() => onAction('viewInvoice')}>Abrir Cartões/Faturas</Button>
          </Paper> : null}
          {item.recurring ? <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 800, mb: 1 }}>Programação associada</Typography>
            <MetaLine label="Periodicidade" value={item.recurring.frequency}/><MetaLine label="Âmbito" value={item.recurring.scope}/>
            <MetaLine label="Ocorrência" value={dateLabel(item.date)}/>
            <Alert severity="info" variant="outlined" sx={{ mt: 1 }}>Editar esta ocorrência ou esta e as seguintes; preservar passado e realizadas.</Alert>
          </Paper> : null}
          {item.type === 'openingBalance' ? <Alert severity="info" variant="outlined">Saldo inicial é uma posição de abertura; não é receita nem gasto e não permite edição direta.</Alert> : null}
        </Stack> : null}
        {tab === 1 ? <Stack spacing={1.8}>
          <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>Eventos associados</Typography>
          {item.history.map((event, index) => <Stack key={event.id} direction="row" spacing={1.4}>
            <Box sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: event.tone === 'success' ? 'success.main' : event.tone === 'warning' ? 'warning.main' : event.tone === 'danger' ? 'error.main' : 'text.disabled', mt: 0.8, flex: '0 0 auto' }}/>
            <Box sx={{ flex: 1, pb: index === item.history.length - 1 ? 0 : 1.2, borderBottom: index === item.history.length - 1 ? 0 : 1, borderColor: 'divider' }}>
              <Typography variant="body2" sx={{ fontWeight: 750 }}>{event.title}</Typography><Typography variant="body2" sx={{ color: 'text.secondary' }}>{event.description}</Typography><Typography variant="caption" sx={{ color: 'text.secondary' }}>{event.date}</Typography>
            </Box>
          </Stack>)}
          <Alert severity="info" variant="outlined">Eventos ilustrativos. O histórico definitivo depende dos eventos disponibilizados pela API.</Alert>
        </Stack> : null}
        {tab === 2 ? <Stack spacing={1.5}>
          <Alert severity="warning" variant="outlined">As observações ainda não têm persistência funcional completa. Esta área não simula gravação.</Alert>
          <TextField label="Observações" multiline minRows={4} fullWidth disabled placeholder="Disponível quando a persistência estiver implementada."/>
        </Stack> : null}
      </Box>
      {primary ? <Box sx={{ px: 3, pb: 2.5 }}>
        <Button fullWidth size="large" variant="contained" onClick={() => onAction(primary)}>
          {primary === 'settle' ? (item.type === 'income' ? 'Confirmar recebimento' : 'Confirmar pagamento') : primary === 'payInstallment' ? 'Pagar prestação' : 'Ver fatura'}
        </Button>
      </Box> : null}
    </>
  )
  if (mobile) return <Drawer anchor="bottom" open onClose={onClose} ModalProps={{ container: container ?? undefined, keepMounted: true }} sx={{ '& .MuiDrawer-paper': { height: 'min(91vh, 820px)', borderRadius: '18px 18px 0 0', backgroundImage: 'none' } }}>
    <Box sx={{ width: 36, height: 4, borderRadius: 99, bgcolor: 'action.disabled', mx: 'auto', mt: 1.2 }}/>
    <Stack direction="row" sx={{ justifyContent: 'flex-end', px: 2, pt: 0.5 }}><IconButton onClick={onClose} aria-label="Fechar detalhe"><AppIcon name="close"/></IconButton></Stack>
    <Box sx={{ overflowY: 'auto', pb: 2 }}>{summary}</Box>
  </Drawer>
  return <Dialog open fullWidth maxWidth="md" onClose={onClose} sx={{ '& .MuiDialog-paper': { maxHeight: '86vh' } }}>
    <Stack direction="row" sx={{ justifyContent: 'flex-end', px: 2, pt: 1 }}><IconButton onClick={onClose} aria-label="Fechar detalhe"><AppIcon name="close"/></IconButton></Stack>
    {summary}
  </Dialog>
}

function ActionConfirmation({
  item, action, mobile, container, onClose, onConfirm,
}: {
  item: DemoMovement
  action: DemoAction
  mobile: boolean
  container?: HTMLElement | null
  onClose: () => void
  onConfirm: () => void
}) {
  const reverse = action === 'reverse'
  const title = reverse ? 'Estornar movimento?' : action === 'cancelTransfer' ? 'Cancelar transferência?' : action === 'cancelFollowing' ? 'Cancelar esta e as seguintes?' : action === 'cancelOccurrence' ? 'Cancelar esta ocorrência?' : 'Cancelar movimento?'
  const explanation = reverse
    ? 'Será criado um evento compensatório associado à operação original. O histórico não será apagado.'
    : action === 'cancelFollowing'
      ? 'Esta ocorrência e as futuras pendentes serão canceladas. As anteriores e realizadas serão preservadas.'
      : action === 'cancelOccurrence'
        ? 'Apenas esta ocorrência será cancelada. As restantes continuam programadas.'
        : action === 'cancelTransfer'
          ? 'Os efeitos das duas pernas serão revertidos de forma associada, respeitando os saldos das contas.'
          : 'O registo será marcado como cancelado nesta demonstração.'
  const body = <>
    <DialogContent>
      <Alert severity="warning" variant="outlined" sx={{ mb: 2 }}>Ação demonstrativa. Nenhuma operação financeira real será alterada.</Alert>
      <Typography variant="body2">{explanation}</Typography>
      <Paper variant="outlined" sx={{ p: 2, mt: 2 }}>
        <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>{item.title}</Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>{labels[item.type]} · {dateLabel(item.date)}</Typography>
        <Typography variant="h6" sx={{ fontWeight: 800, mt: 1 }}>{money(item.amount)}</Typography>
      </Paper>
    </DialogContent>
    <DialogActions sx={{ px: 3, pb: 2 }}>
      <Button color="inherit" onClick={onClose}>Voltar</Button>
      <Button variant="contained" color="error" onClick={onConfirm}>Confirmar no protótipo</Button>
    </DialogActions>
  </>
  if (mobile) return <Drawer anchor="bottom" open onClose={onClose} ModalProps={{ container: container ?? undefined }} sx={{ '& .MuiDrawer-paper': { borderRadius: '18px 18px 0 0' } }}>
    <Typography variant="h6" sx={{ fontWeight: 800, px: 3, pt: 2 }}>{title}</Typography>{body}
  </Drawer>
  return <Dialog open onClose={onClose} fullWidth maxWidth="xs"><DialogTitle sx={{ fontWeight: 800 }}>{title}</DialogTitle>{body}</Dialog>
}

function MovementRow({
  item, compact, onOpen, onMenu,
}: {
  item: DemoMovement
  compact: boolean
  onOpen: () => void
  onMenu: (event: MouseEvent<HTMLElement>) => void
}) {
  const secondary = item.type === 'transfer'
    ? (item.sourceAccount ?? 'Origem') + ' → ' + (item.destinationAccount ?? 'Destino')
    : item.type === 'cardPurchase' || item.type === 'invoicePayment' || item.type === 'refund'
      ? [item.card, item.invoice].filter(Boolean).join(' · ')
      : item.category + (item.recurring ? ' · Recorrente' : '')
  return <ListItemButton className="movement-prototype-row" onClick={onOpen} sx={{ px: compact ? 1.5 : 2, py: 1.35, gap: 1.2, borderRadius: 1.5 }}>
    <Avatar variant="rounded" sx={{ width: 38, height: 38, bgcolor: 'action.hover', color: 'text.secondary' }}><AppIcon name={typeIcon[item.type]} size={18}/></Avatar>
    <ListItemText sx={{ minWidth: 0, m: 0 }}
      primary={<Typography variant="body2" sx={{ fontWeight: 750 }} noWrap>{item.title}</Typography>}
      secondary={<Typography variant="caption" sx={{ color: 'text.secondary' }} noWrap>{secondary}{item.installment && item.type === 'cardPurchase' ? ' · ' + item.installment.sequence + '/' + item.installment.count : ''}</Typography>}
    />
    <Stack spacing={0.45} sx={{ ml: 'auto', minWidth: compact ? 90 : 120, alignItems: 'flex-end' }}>
      <Amount item={item}/><StateChip status={item.status}/>
    </Stack>
    <Tooltip title="Ações do movimento"><IconButton size="small" aria-label={'Ações de ' + item.title} onClick={event => { event.stopPropagation(); onMenu(event) }}><AppIcon name="more" size={17}/></IconButton></Tooltip>
  </ListItemButton>
}

export default function MovementsInteractivePrototype() {
  const { theme, setTheme, colorPalette, setColorPalette } = useTheme()
  const [viewport, setViewport] = useState<Viewport>('desktop')
  const [area, setArea] = useState<'movements' | 'invoice'>('movements')
  const [month, setMonth] = useState('2026-12')
  const [rows, setRows] = useState<DemoMovement[]>(initialDemoMovements)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<DemoMovementStatus | 'all'>('all')
  const [typeFilter, setTypeFilter] = useState<DemoMovementType | 'all'>('all')
  const [currentPage, setCurrentPage] = useState(1)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [formMode, setFormMode] = useState<FormMode | null>(null)
  const [formId, setFormId] = useState<string | null>(null)
  const [recurrenceScope, setRecurrenceScope] = useState<'single' | 'following'>('single')
  const [confirmation, setConfirmation] = useState<{ id: string; action: DemoAction } | null>(null)
  const [fabAnchor, setFabAnchor] = useState<HTMLElement | null>(null)
  const [rowMenu, setRowMenu] = useState<{ anchor: HTMLElement; id: string } | null>(null)
  const [invoiceContext, setInvoiceContext] = useState<DemoMovement | null>(null)
  const [referencesOpen, setReferencesOpen] = useState(false)
  const [snackbar, setSnackbar] = useState<string | null>(null)
  const [frameElement, setFrameElement] = useState<HTMLDivElement | null>(null)

  const mobile = viewport === 'mobile'
  const frameWidth = viewport === 'mobile' ? 390 : viewport === 'tablet' ? 860 : 1480
  const selected = rows.find(item => item.id === selectedId) ?? null
  const editing = rows.find(item => item.id === formId) ?? undefined
  const confirming = confirmation ? rows.find(item => item.id === confirmation.id) ?? null : null

  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('pt-PT')
    return rows.filter(item => item.date.slice(0, 7) === month)
      .filter(item => statusFilter === 'all' || item.status === statusFilter)
      .filter(item => typeFilter === 'all' || item.type === typeFilter)
      .filter(item => !query || [item.title, item.category, item.account, item.card, item.invoice].filter(Boolean).join(' ').toLocaleLowerCase('pt-PT').includes(query))
      .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title))
  }, [rows, month, statusFilter, typeFilter, search])
  const pageSize = 8
  const pageItems = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  const groups = useMemo(() => {
    const result = new Map<string, DemoMovement[]>()
    pageItems.forEach(item => result.set(item.date, [...(result.get(item.date) ?? []), item]))
    return [...result.entries()]
  }, [pageItems])
  const income = rows.filter(item => item.date.slice(0, 7) === month && item.status === 'realized' && item.type === 'income').reduce((sum, item) => sum + item.amount, 0)
  const expense = rows.filter(item => item.date.slice(0, 7) === month && item.status === 'realized' && ['expense', 'cardPurchase', 'accountInstallment'].includes(item.type)).reduce((sum, item) => sum + item.amount, 0)

  function addEvent(item: DemoMovement, title: string, description: string, tone: DemoMovement['history'][number]['tone'] = 'neutral') {
    return [...item.history, { id: 'h-' + String(Date.now()), title, description, date: '18 dez 2026', tone }]
  }

  function openForm(mode: FormMode, id?: string, scope: 'single' | 'following' = 'single') {
    setSelectedId(null)
    setFormId(id ?? null)
    setRecurrenceScope(scope)
    setFormMode(mode)
    setFabAnchor(null)
    setRowMenu(null)
  }

  function openInvoice(item?: DemoMovement) {
    setInvoiceContext(item ?? null)
    setArea('invoice')
    setSelectedId(null)
    setFormMode(null)
    setRowMenu(null)
  }

  function handleAction(item: DemoMovement, action: DemoAction) {
    setSelectedId(null)
    if (action === 'view') { setSelectedId(item.id); return }
    if (action === 'viewInvoice') { openInvoice(item); return }
    if (action === 'edit') { openForm('edit', item.id); return }
    if (action === 'duplicate') { openForm('duplicate', item.id); return }
    if (action === 'settle') { openForm('confirm', item.id); return }
    if (action === 'payInstallment') { openForm('payInstallment', item.id); return }
    if (action === 'adjustPlan') { openForm('adjustPlan', item.id); return }
    if (action === 'editOccurrence') { openForm('recurrence', item.id, 'single'); return }
    if (action === 'editFollowing') { openForm('recurrence', item.id, 'following'); return }
    setConfirmation({ id: item.id, action })
  }

  function submitForm(values: FormValues) {
    const mode = String(values.mode) as FormMode
    if ((mode === 'confirm' || mode === 'payInstallment') && editing) {
      setRows(current => current.map(item => item.id === editing.id ? {
        ...item, status: 'realized', account: String(values.account),
        history: addEvent(item, mode === 'payInstallment' ? 'Prestação paga' : item.type === 'income' ? 'Recebimento confirmado' : 'Pagamento confirmado', 'Registo demonstrativo confirmado na ' + String(values.account) + '.', 'success'),
      } : item))
      setFormMode(null)
      setSnackbar('Simulação concluída. Nenhuma operação real foi gravada.')
      return
    }
    if (mode === 'adjustPlan' && editing) {
      setRows(current => current.map(item => item.id === editing.id && item.installment ? {
        ...item, installment: { ...item.installment, remaining: Number(values.remaining) },
        history: addEvent(item, 'Plano ajustado', 'Apenas o saldo futuro foi alterado no protótipo.', 'warning'),
      } : item))
      setFormMode(null)
      setSnackbar('Plano atualizado apenas na simulação.')
      return
    }
    if (mode === 'invoicePayment' || mode === 'refund') {
      setFormMode(null)
      setSnackbar(mode === 'invoicePayment' ? 'Pagamento simulado em Cartões/Faturas.' : 'Devolução simulada em Cartões/Faturas.')
      return
    }

    if ((mode === 'edit' || mode === 'recurrence') && editing) {
      setRows(current => current.map(item => item.id === editing.id ? {
        ...item, title: String(values.title ?? item.title), amount: Number(values.amount ?? item.amount),
        category: String(values.category ?? item.category), date: String(values.date ?? item.date),
        status: mode === 'recurrence' ? item.status : String(values.status ?? item.status) as DemoMovementStatus,
        history: addEvent(item, mode === 'recurrence' ? 'Recorrência alterada' : 'Movimento editado', mode === 'recurrence' && values.scope === 'following' ? 'Esta ocorrência e as seguintes foram atualizadas no protótipo.' : 'Alteração aplicada apenas à demonstração.', 'warning'),
      } : item))
    } else if (mode === 'expense' && values.paymentMethod === 'account' && values.paymentMode === 'installments') {
      const totalCents = Math.round(Number(values.amount) * 100)
      const count = Math.max(2, Math.min(120, Number(values.installments)))
      const baseCents = Math.floor(totalCents / count)
      const remainderCents = totalCents - baseCents * count
      const firstDue = String(values.date ?? '2026-12-18')
      const firstPaid = values.firstPaid === true
      const paidAccount = String(values.firstPaidAccount ?? '')
      const paidDate = String(values.firstPaidDate ?? firstDue)
      const planRows: DemoMovement[] = Array.from({ length: count }, (_, index) => {
        const cents = baseCents + (index < remainderCents ? 1 : 0)
        const dueDate = addMonths(firstDue, index)
        const installmentValue = cents / 100
        return {
          id: 'demo-' + String(Date.now()) + '-' + String(index + 1),
          type: 'accountInstallment',
          title: String(values.title) + ' · prestação ' + String(index + 1) + '/' + String(count),
          amount: installmentValue,
          status: firstPaid && index === 0 ? 'realized' : 'pending',
          date: firstPaid && index === 0 ? paidDate : dueDate,
          dueDate,
          category: String(values.category),
          account: firstPaid && index === 0 ? paidAccount : undefined,
          installment: {
            sequence: index + 1,
            count,
            total: totalCents / 100,
            paid: firstPaid ? baseCents / 100 + (remainderCents > 0 ? 0.01 : 0) : 0,
            remaining: (totalCents - (firstPaid ? baseCents + (remainderCents > 0 ? 1 : 0) : 0)) / 100,
          },
          history: [{
            id: 'h-demo-' + String(Date.now()) + '-' + String(index + 1),
            title: firstPaid && index === 0 ? 'Primeira prestação paga' : 'Prestação criada',
            description: firstPaid && index === 0 ? 'Pagamento inicial simulado.' : 'Prestação individual do plano demonstrativo.',
            date: dateLabel(dueDate),
            tone: firstPaid && index === 0 ? 'success' : 'neutral',
          }],
        }
      })
      setRows(current => [...planRows, ...current])
    } else {
      const id = 'demo-' + String(Date.now())
      const totalAmount = Number(values.amount ?? 0)
      const cardPurchase = mode === 'expense' && values.paymentMethod === 'card'
      const cardInstallmentCount = Number(values.installments ?? 1)
      const cardFirstCents = Math.floor(Math.round(totalAmount * 100) / Math.max(1, cardInstallmentCount))
      const newItem: DemoMovement = {
        id,
        type: mode === 'transfer' ? 'transfer' : cardPurchase ? 'cardPurchase' : values.type === 'income' ? 'income' : 'expense',
        title: String(values.title ?? (mode === 'transfer' ? 'Transferência' : 'Novo movimento')),
        amount: cardPurchase && cardInstallmentCount > 1 ? cardFirstCents / 100 : totalAmount,
        status: mode === 'transfer' ? 'realized' : values.recurring === true ? 'pending' : values.paymentMethod === 'card' ? 'realized' : String(values.status ?? 'pending') as DemoMovementStatus,
        date: String(values.date ?? '2026-12-18'),
        category: String(values.category ?? (mode === 'transfer' ? 'Transferência' : 'Outros')),
        account: String(values.account ?? '') || undefined,
        sourceAccount: String(values.origin ?? '') || undefined,
        destinationAccount: String(values.destination ?? '') || undefined,
        card: String(values.card ?? '') || undefined,
        installment: cardPurchase && cardInstallmentCount > 1 ? {
          sequence: 1,
          count: cardInstallmentCount,
          total: totalAmount,
          paid: 0,
          remaining: totalAmount,
        } : undefined,
        recurring: values.recurring ? { frequency: String(values.frequency ?? 'Mensal') as 'Semanal' | 'Mensal' | 'Anual', scope: 'Série mensal' } : undefined,
        history: [{ id: 'h-' + id, title: 'Movimento criado no protótipo', description: 'Registo mantido apenas nesta sessão de demonstração.', date: '18 dez 2026' }],
      }
      setRows(current => [newItem, ...current])
    }
    setMonth(String(values.date ?? '2026-12-18').slice(0, 7))
    setCurrentPage(1)
    setFormMode(null)
    setSnackbar(mode === 'duplicate' ? 'Cópia criada apenas na demonstração.' : 'Movimento criado ou atualizado apenas na demonstração.')
  }

  function confirmAction() {
    if (!confirmation || !confirming) return
    const reverse = confirmation.action === 'reverse'
    setRows(current => current.map(item => item.id === confirming.id ? {
      ...item,
      status: reverse ? 'reversed' : 'cancelled',
      history: addEvent(item, reverse ? 'Estorno simulado' : 'Cancelamento simulado', reverse ? 'Operação original preservada; evento compensatório ilustrativo.' : 'Cancelamento demonstrativo sem efeitos financeiros reais.', reverse ? 'warning' : 'danger'),
    } : item))
    setConfirmation(null)
    setSnackbar(reverse ? 'Estorno simulado. Nenhum efeito real foi criado.' : 'Cancelamento simulado. Nenhum efeito real foi criado.')
  }

  const renderToolbar = (
    <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ maxWidth: 1480, mx: 'auto', mb: 2, justifyContent: 'space-between', alignItems: { xs: 'stretch', md: 'center' } }}>
      <Stack direction="row" spacing={1.2} sx={{ alignItems: 'center' }}>
        <Box sx={{ width: 36, height: 36, display: 'grid', placeItems: 'center', bgcolor: 'primary.main', color: 'primary.contrastText', borderRadius: 2, fontWeight: 900 }}>O</Box>
        <Box><Typography sx={{ fontWeight: 850, lineHeight: 1.1 }}>Orbe · Protótipo interativo</Typography><Typography variant="caption" sx={{ color: 'text.secondary' }}>Movimentos, ações e formulários · dados demonstrativos</Typography></Box>
        <Chip size="small" label="MUI 9" color="primary" variant="outlined"/>
      </Stack>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <ToggleButtonGroup size="small" exclusive value={viewport} onChange={(_, value: Viewport | null) => { if (value) setViewport(value) }}>
          <ToggleButton value="desktop">Desktop</ToggleButton><ToggleButton value="tablet">Tablet</ToggleButton><ToggleButton value="mobile">Mobile</ToggleButton>
        </ToggleButtonGroup>
        <TextField select size="small" label="Paleta" value={colorPalette} onChange={event => setColorPalette(event.target.value as ColorPalette)} sx={{ minWidth: 110 }}>
          <MenuItem value="obsidian">Obsidian</MenuItem><MenuItem value="paper">Paper</MenuItem><MenuItem value="pulse">Pulse</MenuItem><MenuItem value="blush">Blush</MenuItem>
        </TextField>
        <Tooltip title="Alternar modo claro/escuro"><IconButton onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} sx={{ border: 1, borderColor: 'divider', borderRadius: 2 }}><AppIcon name={theme === 'dark' ? 'sun' : 'moon'}/></IconButton></Tooltip>
        <Button size="small" color="inherit" onClick={() => setReferencesOpen(true)}>Referências</Button>
      </Stack>
    </Stack>
  )

  const listPage = (
    <Stack spacing={2.2} sx={{ p: mobile ? 1.5 : 3, minWidth: 0 }}>
      <Stack direction="row" spacing={1} sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Box sx={{ minWidth: 0 }}><Typography variant="h4" sx={{ fontWeight: 850, letterSpacing: '-.04em' }}>Movimentos</Typography><Typography variant="body2" sx={{ color: 'text.secondary' }}>Registo e gestão das operações financeiras</Typography></Box>
        <Stack direction="row" spacing={0.3} sx={{ alignItems: 'center' }}>
          <IconButton size="small" onClick={() => { setMonth(shiftMonth(month, -1)); setCurrentPage(1) }} aria-label="Mês anterior"><AppIcon name="chevronLeft"/></IconButton>
          <Button size="small" color="inherit" onClick={() => { setMonth('2026-12'); setCurrentPage(1) }}>{monthLabel(month)}</Button>
          <IconButton size="small" onClick={() => { setMonth(shiftMonth(month, 1)); setCurrentPage(1) }} aria-label="Mês seguinte"><AppIcon name="chevronRight"/></IconButton>
        </Stack>
      </Stack>
      <Alert severity="info" icon={false} sx={{ py: 0.1 }}><Typography component="span" variant="caption" sx={{ fontWeight: 800 }}>DEMONSTRAÇÃO — </Typography><Typography component="span" variant="caption">dados fictícios e ações simuladas. Nenhuma informação é enviada à API.</Typography></Alert>
      <Box sx={{ display: 'grid', gridTemplateColumns: mobile ? '1fr 1fr' : 'repeat(3, 1fr)', gap: 1.2 }}>
        <Card variant="outlined"><CardContent sx={{ p: 1.8, '&:last-child': { pb: 1.8 } }}><Typography variant="caption" sx={{ color: 'text.secondary' }}>Receitas realizadas</Typography><Typography variant="h6" sx={{ color: 'success.main', fontWeight: 850 }}>{money(income)}</Typography></CardContent></Card>
        <Card variant="outlined"><CardContent sx={{ p: 1.8, '&:last-child': { pb: 1.8 } }}><Typography variant="caption" sx={{ color: 'text.secondary' }}>Gastos realizados</Typography><Typography variant="h6" sx={{ fontWeight: 850 }}>{money(expense)}</Typography></CardContent></Card>
        <Card variant="outlined" sx={{ gridColumn: mobile ? '1 / -1' : 'auto' }}><CardContent sx={{ p: 1.8, '&:last-child': { pb: 1.8 } }}><Typography variant="caption" sx={{ color: 'text.secondary' }}>Resultado do período</Typography><Typography variant="h6" sx={{ fontWeight: 850, color: income - expense >= 0 ? 'success.main' : 'error.main' }}>{money(income - expense)}</Typography></CardContent></Card>
      </Box>
      <Stack direction={mobile ? 'column' : 'row'} spacing={1.2}>
        <TextField size="small" fullWidth placeholder="Pesquisar movimentos" value={search} onChange={event => { setSearch(event.target.value); setCurrentPage(1) }} slotProps={{ input: { startAdornment: <InputAdornment position="start"><AppIcon name="search"/></InputAdornment>, endAdornment: search ? <InputAdornment position="end"><IconButton size="small" onClick={() => setSearch('')}><AppIcon name="close" size={15}/></IconButton></InputAdornment> : null } }}/>
        <TextField select size="small" label="Tipo" value={typeFilter} onChange={event => { setTypeFilter(event.target.value as DemoMovementType | 'all'); setCurrentPage(1) }} sx={{ minWidth: { md: 190 } }}>
          {typeOptions.map(option => <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>)}
        </TextField>
      </Stack>
      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75 }}>
        {statusOptions.map(option => <Chip key={option.value} clickable label={option.label} color={statusFilter === option.value ? 'primary' : 'default'} variant={statusFilter === option.value ? 'filled' : 'outlined'} onClick={() => { setStatusFilter(option.value); setCurrentPage(1) }}/>)}
      </Stack>
      <Paper variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden' }}>
        <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', px: 2, py: 1.35, borderBottom: 1, borderColor: 'divider' }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>Movimentos do período</Typography><Typography variant="caption" sx={{ color: 'text.secondary' }}>{filtered.length} registos · cronológico</Typography>
        </Stack>
        {groups.length === 0 ? <Box sx={{ py: 6, textAlign: 'center' }}><Typography sx={{ fontWeight: 750 }}>Nenhum movimento encontrado</Typography><Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>Altera os filtros ou a pesquisa.</Typography></Box> : groups.map(([date, items]) => <Box key={date}>
          <Box sx={{ px: 2, py: 0.8, bgcolor: 'action.hover', borderBottom: 1, borderColor: 'divider' }}><Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 800 }}>{dateLabel(date)}</Typography></Box>
          <List disablePadding>{items.map(item => <Box key={item.id}><MovementRow item={item} compact={mobile} onOpen={() => setSelectedId(item.id)} onMenu={event => setRowMenu({ anchor: event.currentTarget, id: item.id })}/><Divider component="li" sx={{ ml: 2 }}/></Box>)}</List>
        </Box>)}
        <Stack direction={mobile ? 'column' : 'row'} sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1, px: 2, py: 1.4 }}>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>Página {currentPage} de {Math.max(1, Math.ceil(filtered.length / pageSize))} · 25 por página no produto</Typography>
          <Pagination count={Math.max(1, Math.ceil(filtered.length / pageSize))} page={currentPage} onChange={(_, value) => setCurrentPage(value)} size="small"/>
        </Stack>
      </Paper>
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>A listagem do produto mantém paginação server-side de 25 operações. A demonstração usa 8 linhas por página para facilitar a avaliação.</Typography>
    </Stack>
  )

  const invoicePage = (
    <Stack spacing={2.2} sx={{ p: mobile ? 1.5 : 3, minWidth: 0 }}>
      <Breadcrumbs><Button size="small" color="inherit" onClick={() => setArea('movements')}>Movimentos</Button><Typography variant="body2" sx={{ color: 'text.primary' }}>Cartões/Faturas</Typography></Breadcrumbs>
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
        <Box><Typography variant="h4" sx={{ fontWeight: 850, letterSpacing: '-.04em' }}>Cartões/Faturas</Typography><Typography variant="body2" sx={{ color: 'text.secondary' }}>Gestão especializada da fatura selecionada</Typography></Box>
        <Button color="inherit" startIcon={<AppIcon name="chevronLeft"/>} onClick={() => setArea('movements')}>Voltar</Button>
      </Stack>
      <Card variant="outlined"><CardContent>
        <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 2 }}>
          <Box><Typography variant="overline" sx={{ color: 'text.secondary' }}>CARTÃO</Typography><Typography variant="h6" sx={{ fontWeight: 850 }}>Visa Infinite</Typography><Typography variant="body2" sx={{ color: 'text.secondary' }}>Fatura de Dezembro 2026</Typography></Box>
          <Chip color="warning" label="Parcialmente paga"/>
        </Stack>
        <Divider sx={{ my: 2 }}/>
        <Box sx={{ display: 'grid', gridTemplateColumns: mobile ? '1fr 1fr' : 'repeat(3,1fr)', gap: 2 }}>
          <Box><Typography variant="caption" sx={{ color: 'text.secondary' }}>Total da fatura</Typography><Typography variant="h6" sx={{ fontWeight: 850 }}>{money(1440)}</Typography></Box>
          <Box><Typography variant="caption" sx={{ color: 'text.secondary' }}>Pago</Typography><Typography variant="h6" sx={{ color: 'success.main', fontWeight: 850 }}>{money(600)}</Typography></Box>
          <Box><Typography variant="caption" sx={{ color: 'text.secondary' }}>Em aberto</Typography><Typography variant="h6" sx={{ fontWeight: 850 }}>{money(840)}</Typography></Box>
        </Box>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mt: 2.5 }}>
          <Button variant="contained" onClick={() => openForm('invoicePayment')}>Registar pagamento</Button>
          <Button variant="outlined" onClick={() => openForm('refund', invoiceContext?.id)}>Registar devolução</Button>
        </Stack>
      </CardContent></Card>
      <Paper variant="outlined" sx={{ borderRadius: 2 }}>
        <Box sx={{ px: 2, py: 1.5 }}><Typography variant="subtitle2" sx={{ fontWeight: 800 }}>Movimentos incluídos</Typography></Box>
        {([
          ['Portátil', 'Compra · 4/12', 312], ['Acessórios de informática', 'Compra', 72.5], ['Pagamento de fatura', 'Liquidação', -600],
        ] as Array<[string, string, number]>).map(item => <Box key={item[0]}><Divider/><Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', px: 2, py: 1.5 }}>
          <Box><Typography variant="body2" sx={{ fontWeight: 750 }}>{item[0]}</Typography><Typography variant="caption" sx={{ color: 'text.secondary' }}>{item[1]}</Typography></Box>
          <Typography sx={{ fontWeight: 750, color: item[2] < 0 ? 'success.main' : 'text.primary' }}>{money(Math.abs(item[2]))}</Typography>
        </Stack></Box>)}
      </Paper>
      <Alert severity="info" variant="outlined">Subpágina ilustrativa de ligação contextual. Os fluxos reais permanecem em Cartões/Faturas.</Alert>
    </Stack>
  )

  const currentMenuItem = rowMenu ? rows.find(item => item.id === rowMenu.id) : null

  return <Box className="movement-prototype-root">
    {renderToolbar}
    <Box className="movement-prototype-frame" ref={setFrameElement} sx={{ width: '100%', maxWidth: frameWidth, minHeight: mobile ? '100vh' : 800, mx: 'auto' }}>
      <Stack direction="row" sx={{ minHeight: 'inherit', alignItems: 'stretch' }}>
        <Box sx={{ width: 220, flex: '0 0 220px', bgcolor: 'background.paper', borderRight: 1, borderColor: 'divider', p: 2, display: viewport === 'desktop' ? 'flex' : 'none', flexDirection: 'column' }}>
          <Stack direction="row" spacing={1} sx={{ px: 1, mb: 3, alignItems: "center" }}><Box sx={{ width: 32, height: 32, display: 'grid', placeItems: 'center', bgcolor: 'primary.main', color: 'primary.contrastText', borderRadius: 1.5, fontWeight: 900 }}>O</Box><Typography sx={{ fontWeight: 850 }}>ORBE</Typography></Stack>
          <Typography variant="overline" sx={{ color: 'text.secondary', px: 1 }}>PRINCIPAL</Typography>
          <List dense disablePadding>
            <ListItemButton selected sx={{ borderRadius: 1.5 }} onClick={() => setArea('movements')}><AppIcon name="activity"/><ListItemText sx={{ ml: 1 }} primary="Movimentos"/></ListItemButton>
            <ListItemButton sx={{ borderRadius: 1.5 }} onClick={() => setArea('invoice')}><AppIcon name="creditCard"/><ListItemText sx={{ ml: 1 }} primary="Cartões/Faturas"/></ListItemButton>
            <ListItemButton sx={{ borderRadius: 1.5 }}><AppIcon name="route"/><ListItemText sx={{ ml: 1 }} primary="Rota Financeira"/></ListItemButton>
            <ListItemButton sx={{ borderRadius: 1.5 }}><AppIcon name="wallet"/><ListItemText sx={{ ml: 1 }} primary="Contas"/></ListItemButton>
          </List>
          <Box sx={{ mt: 'auto' }}><Divider sx={{ mb: 1.5 }}/><Stack direction="row" spacing={1} sx={{ px: 1, alignItems: "center" }}><Avatar sx={{ width: 30, height: 30 }}>OC</Avatar><Box><Typography variant="caption" sx={{ fontWeight: 800, display: 'block' }}>Conta de demonstração</Typography><Typography variant="caption" sx={{ color: 'text.secondary' }}>Ambiente isolado</Typography></Box></Stack></Box>
        </Box>
        <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <Box component="header" sx={{ px: { xs: 1.5, md: 3 }, py: 1.5, borderBottom: 1, borderColor: 'divider', bgcolor: 'background.paper', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}><Box sx={{ width: 28, height: 28, display: viewport === 'desktop' ? 'none' : 'grid', placeItems: 'center', bgcolor: 'primary.main', color: 'primary.contrastText', borderRadius: 1, fontWeight: 900 }}>O</Box><Typography variant="subtitle2" sx={{ fontWeight: 800 }}>Área financeira</Typography></Stack>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}><Chip size="small" label="Demonstração" color="info" variant="outlined"/><Avatar sx={{ width: 30, height: 30 }}>OC</Avatar></Stack>
          </Box>
          <Box sx={{ flex: 1, minHeight: 0 }}>{area === 'movements' ? listPage : invoicePage}</Box>
          {mobile ? <Box className="movement-prototype-mobile-nav"><Stack direction="row" sx={{ justifyContent: 'space-around', py: 1 }}>
            {([['home', 'Início'], ['activity', 'Movimentos'], ['route', 'Rota'], ['wallet', 'Contas'], ['more', 'Mais']] as Array<[AppIconName, string]>).map(([icon, text]) => <Stack key={text} spacing={0.2} sx={{ alignItems: "center", color: text === 'Movimentos' ? 'primary.main' : 'text.secondary' }}><AppIcon name={icon}/><Typography variant="caption" sx={{ fontWeight: text === 'Movimentos' ? 800 : 500 }}>{text}</Typography></Stack>)}
          </Stack></Box> : null}
        </Box>
      </Stack>
      {area === 'movements' ? <Fab color="primary" aria-label="Novo movimento" onClick={event => setFabAnchor(event.currentTarget)} sx={{ position: 'absolute', right: { xs: 18, md: 28 }, bottom: { xs: 78, md: 26 }, zIndex: 5 }}><AppIcon name="plus" color="inherit" size={24}/></Fab> : null}
    </Box>

    <Menu anchorEl={fabAnchor} open={Boolean(fabAnchor)} onClose={() => setFabAnchor(null)}>
      <MenuItem onClick={() => openForm('expense')}><AppIcon name="expense"/><Box sx={{ ml: 1 }}>Novo gasto</Box></MenuItem>
      <MenuItem onClick={() => openForm('income')}><AppIcon name="income"/><Box sx={{ ml: 1 }}>Novo rendimento</Box></MenuItem>
      <MenuItem onClick={() => openForm('transfer')}><AppIcon name="transfer"/><Box sx={{ ml: 1 }}>Nova transferência</Box></MenuItem>
    </Menu>
    <Menu anchorEl={rowMenu?.anchor ?? null} open={Boolean(rowMenu)} onClose={() => setRowMenu(null)}>
      {currentMenuItem ? getDemoActions(currentMenuItem).filter(action => action !== 'view').map(action => <MenuItem key={action} onClick={() => { setRowMenu(null); handleAction(currentMenuItem, action) }}>{actionLabel(action)}</MenuItem>) : null}
    </Menu>

    {selected ? <DetailSurface key={selected.id} item={selected} mobile={mobile} container={frameElement} onClose={() => setSelectedId(null)} onAction={action => handleAction(selected, action)}/> : null}
    {formMode ? <FormDialog key={formMode + ':' + (editing?.id ?? '')} mode={formMode} movement={editing} mobile={mobile} container={frameElement} scope={recurrenceScope} onClose={() => setFormMode(null)} onSubmit={submitForm}/> : null}
    {confirmation && confirming ? <ActionConfirmation item={confirming} action={confirmation.action} mobile={mobile} container={frameElement} onClose={() => setConfirmation(null)} onConfirm={confirmAction}/> : null}

    <Dialog open={referencesOpen} onClose={() => setReferencesOpen(false)} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ fontWeight: 850 }}>Referências de implementação</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Alert severity="info" variant="outlined">Referências usadas para estudar padrões. O protótipo não copia código, imagens ou identidade visual desses projetos.</Alert>
          {references.map(ref => <Box key={ref[0]}>
            <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1 }}><Typography sx={{ fontWeight: 800 }}>{ref[0]}</Typography><Chip size="small" label={ref[1] + ' estrelas'} variant="outlined"/></Stack>
            <Typography variant="body2" sx={{ color: 'text.secondary', my: 0.5 }}>{ref[2]}</Typography>
            <Button size="small" href={ref[3]} target="_blank" rel="noreferrer">Abrir repositório</Button>
          </Box>)}
          <Alert severity="warning" variant="outlined">Maybe Finance está arquivado; Sure é o fork comunitário. Estrelas medem adoção, não certificam qualidade.</Alert>
        </Stack>
      </DialogContent>
      <DialogActions><Button onClick={() => setReferencesOpen(false)}>Fechar</Button></DialogActions>
    </Dialog>
    <Snackbar open={Boolean(snackbar)} autoHideDuration={4500} onClose={() => setSnackbar(null)} message={snackbar}/>
  </Box>
}
