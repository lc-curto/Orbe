import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import {
  Alert, Avatar, Box, Button, Chip, Dialog, DialogActions,
  DialogContent, DialogTitle, Divider, Drawer, Fab, FormControlLabel, IconButton,
  InputAdornment, List, ListItemButton, ListItemText, Menu, MenuItem, Pagination,
  Paper, Radio, RadioGroup, Snackbar, Stack, Switch, TextField,
  ToggleButton, ToggleButtonGroup, Tooltip, Typography,
} from '@mui/material'
import { useTheme } from '../features/theme/useTheme'
import type { ColorPalette } from '../features/theme/types'
import { AppIcon, type AppIconName } from '../shared/components/AppIcon'
import {
  actionLabel, getDemoActions, initialDemoMovements, movementStatusLabel, primaryAction,
  type DemoAction, type DemoMovement, type DemoMovementStatus, type DemoMovementType,
} from './model'

type Viewport = 'desktop' | 'tablet' | 'mobile'
const viewportDimensions: Record<Viewport, { width: number; height: number }> = {
  mobile: { width: 390, height: 844 },
  tablet: { width: 768, height: 1024 },
  desktop: { width: 1440, height: 900 },
}
function initialViewport(): Viewport {
  if (typeof window === 'undefined') return 'desktop'
  if (window.matchMedia('(max-width: 600px)').matches) return 'mobile'
  if (window.matchMedia('(max-width: 1024px)').matches) return 'tablet'
  return 'desktop'
}
type FormMode = 'expense' | 'income' | 'transfer' | 'edit' | 'confirm' | 'payInstallment' | 'adjustPlan' | 'recurrence'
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

const DEMO_TODAY = '2026-12-18'

function parseAmountCents(value: string | number): bigint | null {
  let normalized = String(value).trim().replace(/[€\s]/g, '')
  if (normalized.includes(',')) normalized = normalized.replace(/\./g, '').replace(',', '.')
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(normalized)
  if (!match) return null
  return BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0'))
}

function centsToInput(value: bigint): string {
  return String(value / 100n) + ',' + String(value % 100n).padStart(2, '0')
}

function sumInstallmentCents(items: Array<{ amount: number }>): bigint {
  return items.reduce((total, item) => total + (parseAmountCents(item.amount) ?? 0n), 0n)
}

function splitInstallmentCents(total: bigint, count: number): bigint[] {
  if (count <= 0) return []
  const base = total / BigInt(count)
  const remainder = total % BigInt(count)
  return Array.from({ length: count }, (_, index) => base + (BigInt(index) < remainder ? 1n : 0n))
}

function monthlyInstallmentDates(firstDate: string, count: number, anchorDay: number): string[] {
  return Array.from({ length: count }, (_, index) => {
    const monthStart = new Date(firstDate.slice(0, 10) + 'T00:00:00')
    const target = new Date(monthStart.getFullYear(), monthStart.getMonth() + index, 1)
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
    const day = Math.min(anchorDay, lastDay)
    return target.getFullYear() + '-' + String(target.getMonth() + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0')
  })
}

/**
 * The standalone prototype may retain rows in React state during Vite Fast Refresh.
 * Older rows predate the optional full schedule field. Reconstruct only this local
 * demonstration schedule from the plan summary; persisted plans always use the API.
 */
function getDemoInstallmentSchedule(movement?: DemoMovement): NonNullable<NonNullable<DemoMovement['installment']>['schedule']> {
  const installment = movement?.installment
  if (!movement || movement.type !== 'accountInstallment' || !installment) return []
  if (installment.schedule?.length) return installment.schedule

  const count = installment.count
  const sequence = installment.sequence
  const currentDueDate = movement.dueDate ?? movement.date
  const totalCents = parseAmountCents(installment.total)
  const paidCents = parseAmountCents(installment.paid)
  if (!Number.isInteger(count) || count < 2 || count > 120
    || !Number.isInteger(sequence) || sequence < 1 || sequence > count
    || !/^\d{4}-\d{2}-\d{2}$/.test(currentDueDate)
    || totalCents === null || paidCents === null) return []

  const dueDay = installment.dueDay ?? Number(currentDueDate.slice(8, 10))
  const currentMonth = new Date(currentDueDate + 'T00:00:00')
  const firstMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() - sequence + 1, 1)
  const lastDay = new Date(firstMonth.getFullYear(), firstMonth.getMonth() + 1, 0).getDate()
  const firstDueDate = firstMonth.getFullYear() + '-' + String(firstMonth.getMonth() + 1).padStart(2, '0') + '-' + String(Math.min(dueDay, lastDay)).padStart(2, '0')
  const dates = monthlyInstallmentDates(firstDueDate, count, dueDay)
  const amounts = splitInstallmentCents(totalCents, count)
  let unpaidPaidCents = paidCents

  return amounts.map((amount, index) => {
    const paidByAmount = unpaidPaidCents >= amount
    const paidCurrent = index === sequence - 1 && movement.status === 'realized'
    const state = paidByAmount || paidCurrent ? 'realized' as const : 'pending' as const
    if (paidByAmount) unpaidPaidCents -= amount
    return {
      sequence: index + 1,
      amount: Number(amount) / 100,
      dueDate: dates[index],
      state,
    }
  })
}
const typeIcon: Record<DemoMovementType, AppIconName> = {
  expense: 'expense', income: 'income', transfer: 'transfer', cardPurchase: 'creditCard',
  accountInstallment: 'calendar', invoicePayment: 'creditCard', refund: 'income', openingBalance: 'wallet',
}
const labels: Record<DemoMovementType, string> = {
  expense: 'Gasto', income: 'Rendimento', transfer: 'Transferência', cardPurchase: 'Compra no cartão',
  accountInstallment: 'Prestação por conta', invoicePayment: 'Liquidação de fatura', refund: 'Devolução de compra',
  openingBalance: 'Saldo inicial',
}
const statusOptions: Array<{ value: DemoMovementStatus | 'all'; label: string }> = [
  { value: 'all', label: 'Todos' },
  { value: 'realized', label: 'Realizados' },
  { value: 'pending', label: 'Pendentes' },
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

function StateChip({ item }: { item: DemoMovement }) {
  const tone = item.status === 'realized'
    ? { background: 'var(--orbe-success-soft)', text: 'var(--orbe-success-text)', border: 'var(--orbe-success-border)' }
    : item.status === 'pending'
      ? { background: 'var(--orbe-warning-soft)', text: 'var(--orbe-warning)', border: 'color-mix(in srgb, var(--orbe-warning) 16%, transparent)' }
      : item.status === 'cancelled'
        ? { background: 'var(--orbe-danger-soft)', text: 'var(--orbe-danger)', border: 'color-mix(in srgb, var(--orbe-danger) 16%, transparent)' }
        : { background: 'var(--orbe-primary-soft)', text: 'var(--orbe-primary)', border: 'color-mix(in srgb, var(--orbe-primary) 16%, transparent)' }

  return <Chip
    size="small"
    label={movementStatusLabel(item)}
    variant="outlined"
    sx={{
      height: 22,
      minWidth: 0,
      maxWidth: '100%',
      flex: '0 1 auto',
      borderRadius: 999,
      backgroundColor: tone.background,
      color: tone.text,
      borderColor: tone.border,
      '& .MuiChip-label': {
        px: 0.8,
        py: 0,
        fontSize: 10,
        fontWeight: 650,
        lineHeight: 1,
        whiteSpace: 'nowrap',
      },
    }}
  />
}

function Amount({ item, strong = false }: { item: DemoMovement; strong?: boolean }) {
  const credit = item.type === 'income' || item.type === 'refund'
  const debit = item.type === 'expense' || item.type === 'accountInstallment'
  const prefix = credit ? '+' : debit ? '−' : ''
  const color = credit ? 'success.main' : debit ? 'error.main' : 'text.primary'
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
  const planSchedule = mode === 'adjustPlan' ? getDemoInstallmentSchedule(movement) : []
  const eligibleFutureInstallments = planSchedule
    .filter(item => item.state === 'pending' && item.dueDate >= DEMO_TODAY)
    .sort((left, right) => left.sequence - right.sequence)
  const fixedPlanInstallments = planSchedule.filter(item => !eligibleFutureInstallments.some(future => future.sequence === item.sequence))
  const overduePendingInstallments = planSchedule.filter(item => item.state === 'pending' && item.dueDate < DEMO_TODAY)
  const currentFutureTotalCents = sumInstallmentCents(eligibleFutureInstallments)
  const fixedPlanTotalCents = sumInstallmentCents(fixedPlanInstallments)
  const paidPlanInstallments = planSchedule.filter(item => item.state === 'realized')
  const paidPlanTotalCents = sumInstallmentCents(paidPlanInstallments)
  const currentFirstFutureDate = eligibleFutureInstallments[0]?.dueDate ?? ''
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
  const [remaining, setRemaining] = useState(eligibleFutureInstallments.length ? centsToInput(currentFutureTotalCents) : '')
  const [nextDue, setNextDue] = useState(currentFirstFutureDate)

  const requestedFutureCents = parseAmountCents(remaining)
  const minimumFutureCents = BigInt(eligibleFutureInstallments.length)
  const hasValidFutureProposal = eligibleFutureInstallments.length > 0
    && requestedFutureCents !== null
    && requestedFutureCents >= minimumFutureCents
    && Boolean(nextDue)
    && nextDue >= DEMO_TODAY
  const canUpdatePlan = hasValidFutureProposal
    && (requestedFutureCents !== currentFutureTotalCents || nextDue !== currentFirstFutureDate)
  const previewFutureAmounts = hasValidFutureProposal
    ? splitInstallmentCents(requestedFutureCents, eligibleFutureInstallments.length)
    : []
  const previewAnchorDay = nextDue === currentFirstFutureDate
    ? movement?.installment?.dueDay ?? Number(currentFirstFutureDate.slice(8, 10))
    : Number(nextDue.slice(8, 10))
  const previewFutureDates = hasValidFutureProposal
    ? monthlyInstallmentDates(nextDue, eligibleFutureInstallments.length, previewAnchorDay)
    : []
  const overduePendingTotalCents = sumInstallmentCents(overduePendingInstallments)

  const isCommon = ['expense', 'income', 'edit', 'recurrence'].includes(mode)
  const isTransfer = mode === 'transfer'
  const isConfirm = mode === 'confirm' || mode === 'payInstallment'
  const titleMap: Record<FormMode, string> = {
    expense: 'Novo gasto', income: 'Novo rendimento', transfer: 'Nova transferência',
    edit: 'Editar movimento',
    confirm: movement?.type === 'income' ? 'Confirmar recebimento' : 'Confirmar pagamento',
    payInstallment: 'Pagar prestação', adjustPlan: 'Alterar prestações futuras',
    recurrence: 'Editar recorrência',
  }

  const valid = () => {
    if (isConfirm) return Boolean(account && date && date <= '2026-12-18')
    if (mode === 'adjustPlan') return canUpdatePlan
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
      recurring, frequency, endDate, scope: seriesScope,
      remaining, nextDue, planId: movement?.installment?.planId ?? movement?.id ?? '',
    })
  }

  const footer = (
    <Stack direction="row" spacing={1} sx={{ pt: 2, justifyContent: 'flex-end' }}>
      <Button color="inherit" onClick={onClose}>Cancelar</Button>
      <Button variant="contained" type="submit" form="movement-demo-form" disabled={!valid()}>
        {isConfirm ? 'Confirmar no protótipo' : mode === 'adjustPlan' ? 'Confirmar alteração' : isTransfer ? 'Guardar transferência' : mode === 'recurrence' ? 'Guardar recorrência' : mode === 'edit' ? 'Guardar alterações' : kind === 'income' ? 'Guardar rendimento' : 'Guardar gasto'}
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
          {mode === 'edit' ? null : mode === 'recurrence' ? (
            <RadioGroup value={seriesScope} onChange={event => setSeriesScope(event.target.value as 'single' | 'following')}>
              <FormControlLabel value="single" control={<Radio size="small"/>} label="Esta ocorrência"/>
              <FormControlLabel value="following" control={<Radio size="small"/>} label="Esta e as seguintes"/>
            </RadioGroup>
          ) : <FormControlLabel control={<Switch checked={recurring} onChange={event => { setRecurring(event.target.checked); if (event.target.checked) setStatus('pending') }}/>} label="Programar recorrência"/>}

          {mode !== 'edit' && (recurring || mode === 'recurrence') ? (
            <>
              <TextField select label="Periodicidade" value={frequency} onChange={event => setFrequency(event.target.value as typeof frequency)} fullWidth>
                {['Semanal', 'Mensal', 'Anual'].map(option => <MenuItem key={option} value={option}>{option}</MenuItem>)}
              </TextField>
              <TextField type="date" label="Data de fim (opcional)" value={endDate} onChange={event => setEndDate(event.target.value)} fullWidth slotProps={{ inputLabel: { shrink: true }}}/>
            </>
          ) : null}

          {mode !== 'edit' && !recurring && mode !== 'recurrence' ? <>
            <FormField label="Estado">
              <RadioGroup row value={status} onChange={event => setStatus(event.target.value as DemoMovementStatus)}>
                <FormControlLabel value="pending" control={<Radio size="small"/>} label="Pendente"/>
                <FormControlLabel value="realized" control={<Radio size="small"/>} label="Realizado"/>
              </RadioGroup>
            </FormField>

          {kind === 'expense' ? (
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

          {kind === 'income' && status === 'realized' ? (
            <TextField select label="Conta onde foi recebido" value={account} onChange={event => setAccount(event.target.value)} fullWidth required>
              {['Conta principal', 'Poupança', 'Carteira'].map(option => <MenuItem key={option} value={option}>{option}</MenuItem>)}
            </TextField>
          ) : null}
          </> : null}
          {mode === 'edit' ? <>
            <TextField
              label="Estado atual"
              value={status === 'realized' ? (kind === 'income' ? 'Recebido' : 'Pago') : (kind === 'income' ? 'Por receber' : 'Por pagar')}
              disabled
              fullWidth
            />
            {status === 'realized' ? <TextField
              label={kind === 'income' ? 'Conta onde foi recebido' : 'Conta utilizada no pagamento'}
              value={account || 'Conta não identificada'}
              disabled
              fullWidth
            /> : null}
            <Alert severity="info" variant="outlined">
              {status === 'realized'
                ? 'O estado e a conta efetiva não podem ser alterados pela edição. Para desfazer este movimento, usa ' + (kind === 'income' ? 'Anular recebimento' : 'Anular pagamento') + ' no detalhe.'
                : 'O estado permanece pendente. Para registar ' + (kind === 'income' ? 'o recebimento' : 'o pagamento') + ', utiliza a confirmação própria no detalhe.'}
            </Alert>
          </> : null}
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
          <Alert severity="warning" variant="outlined">
            Apenas prestações PENDENTES com vencimento hoje ou posterior serão reorganizadas. Prestações pagas e prestações pendentes vencidas permanecem inalteradas. A quantidade de prestações elegíveis mantém-se.
          </Alert>
          {eligibleFutureInstallments.length ? <>
            <TextField
              label="Novo total das prestações futuras"
              type="text"
              value={remaining}
              onChange={event => setRemaining(event.target.value)}
              fullWidth
              required
              helperText={`Distribuído por ${eligibleFutureInstallments.length} prestações. Mínimo: ${money(eligibleFutureInstallments.length / 100)}.`}
              slotProps={{ htmlInput: { inputMode: 'decimal' }, input: { startAdornment: <InputAdornment position="start">€</InputAdornment> } }}
            />
            <TextField
              type="date"
              label="Novo vencimento da próxima prestação"
              value={nextDue}
              onChange={event => setNextDue(event.target.value)}
              fullWidth
              required
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: DEMO_TODAY } }}
            />
            <Paper variant="outlined" sx={{ p: 1.75, borderRadius: 2, display: 'flex', flexDirection: 'column', gap: 1.25 }}>
              <Box>
                <Typography variant="subtitle2" sx={{ fontWeight: 850 }}>Resumo do plano atual</Typography>
                <Typography variant="caption" color="text.secondary">Apenas as prestações elegíveis entram na nova distribuição.</Typography>
              </Box>
              <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1.25 }}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="caption" color="text.secondary">Total já pago</Typography>
                  <Typography variant="body2" sx={{ fontWeight: 800 }}>{money(Number(paidPlanTotalCents) / 100)}</Typography>
                  <Typography variant="caption" color="text.secondary">{paidPlanInstallments.length} prestações</Typography>
                </Box>
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="caption" color="text.secondary">Futuro elegível</Typography>
                  <Typography variant="body2" sx={{ fontWeight: 800 }}>{money(Number(currentFutureTotalCents) / 100)}</Typography>
                  <Typography variant="caption" color="text.secondary">{eligibleFutureInstallments.length} prestações</Typography>
                </Box>
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="caption" color="text.secondary">Vencidas preservadas</Typography>
                  <Typography variant="body2" sx={{ fontWeight: 800 }}>{money(Number(overduePendingTotalCents) / 100)}</Typography>
                  <Typography variant="caption" color="text.secondary">{overduePendingInstallments.length} prestações</Typography>
                </Box>
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="caption" color="text.secondary">Total fora da alteração</Typography>
                  <Typography variant="body2" sx={{ fontWeight: 800 }}>{money(Number(fixedPlanTotalCents) / 100)}</Typography>
                  <Typography variant="caption" color="text.secondary">Valores preservados</Typography>
                </Box>
              </Box>
            </Paper>
            <Paper variant="outlined" sx={{ p: 1.75, borderRadius: 2, display: 'flex', flexDirection: 'column', gap: 1.25 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 850 }}>Nova distribuição</Typography>
                <Chip size="small" color="info" variant="outlined" label={eligibleFutureInstallments.length + ' prestações'}/>
              </Box>
              {previewFutureAmounts.length ? <Stack spacing={1}>
                {eligibleFutureInstallments.map((installment, index) => (
                  <Box key={installment.sequence} sx={{ border: 1, borderColor: 'divider', borderRadius: 1.5, p: 1.25, display: 'grid', gap: 0.8 }}>
                    <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
                      <Typography variant="body2" sx={{ fontWeight: 800 }}>Prestação {installment.sequence}</Typography>
                      <Chip size="small" label="Pendente" color="warning" variant="outlined"/>
                    </Stack>
                    <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)', gap: 1, alignItems: 'center' }}>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="caption" color="text.secondary">Atual</Typography>
                        <Typography variant="body2" sx={{ fontWeight: 700 }}>{money(installment.amount)}</Typography>
                        <Typography variant="caption" color="text.secondary">{dateLabel(installment.dueDate)}</Typography>
                      </Box>
                      <Typography aria-hidden="true" color="text.secondary">→</Typography>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="caption" color="text.secondary">Proposta</Typography>
                        <Typography variant="body2" sx={{ fontWeight: 800, color: 'primary.main' }}>{money(Number(previewFutureAmounts[index]) / 100)}</Typography>
                        <Typography variant="caption" color="text.secondary">{dateLabel(previewFutureDates[index])}</Typography>
                      </Box>
                    </Box>
                  </Box>
                ))}
              </Stack> : <Alert severity="error" variant="outlined">O novo total tem de permitir pelo menos 0,01 € por cada prestação elegível, e a data tem de ser hoje ou posterior.</Alert>}
              <Divider/>
              <MetaLine label="Novo total futuro" value={requestedFutureCents === null ? '—' : money(Number(requestedFutureCents) / 100)}/>
              <MetaLine label="Novo total do plano" value={requestedFutureCents === null ? '—' : money(Number(fixedPlanTotalCents + requestedFutureCents) / 100)}/>
              {!canUpdatePlan && hasValidFutureProposal ? <Alert severity="info" variant="outlined">A proposta mantém os mesmos valores e vencimentos. Altera o total ou a próxima data para confirmar uma reorganização.</Alert> : null}
            </Paper>
          </> : <Alert severity="error" variant="outlined">Não existem prestações pendentes com vencimento hoje ou posterior para reorganizar. Nenhuma prestação será alterada.</Alert>}
        </>
      ) : null}

      {footer}
    </Box>
  )

  if (mobile) {
    return <Drawer anchor="bottom" open onClose={onClose} ModalProps={{ container: container ?? undefined, keepMounted: true }} sx={{ position: 'absolute', inset: 0, '& .MuiDrawer-paper': { position: 'absolute', left: 0, right: 0, bottom: 0, width: '100%', height: 'min(92%, 760px)', maxHeight: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden', borderRadius: '18px 18px 0 0', backgroundImage: 'none' } }}>
      <Box sx={{ width: 36, height: 4, borderRadius: 99, bgcolor: 'action.disabled', mx: 'auto', mt: 1.2 }}/>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', px: 2.5, py: 2 }}>
        <Box><Typography variant="h6" sx={{ fontWeight: 800 }}>{titleMap[mode]}</Typography><Typography variant="caption" sx={{ color: 'text.secondary' }}>Protótipo · dados demonstrativos</Typography></Box>
        <IconButton onClick={onClose} aria-label="Fechar"><AppIcon name="close"/></IconButton>
      </Stack>
      <Box sx={{ px: 2.5, pt: 1.5, pb: 3, overflowY: 'auto', flex: 1, minHeight: 0 }}>{body}</Box>
    </Drawer>
  }
  return <Dialog open container={container ?? undefined} fullWidth maxWidth="sm" onClose={onClose} sx={{ position: 'absolute', inset: 0, '& .MuiDialog-container': { width: '100%', height: '100%', boxSizing: 'border-box', alignItems: 'center', justifyContent: 'center', overflowY: 'auto', py: 1 }, '& .MuiDialog-paper': { my: 'auto', mx: 'auto', maxHeight: 'calc(100% - 16px)', minHeight: 0, flexShrink: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' } }}>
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
  const installmentSchedule = getDemoInstallmentSchedule(item)
  const futureInstallments = installmentSchedule.filter(entry => entry.state === 'pending' && entry.dueDate >= DEMO_TODAY)
  const overduePendingInstallments = installmentSchedule.filter(entry => entry.state === 'pending' && entry.dueDate < DEMO_TODAY)
  const paidInstallmentTotal = installmentSchedule.length
    ? Number(sumInstallmentCents(installmentSchedule.filter(entry => entry.state === 'realized'))) / 100
    : item.installment?.paid
  const openInstallmentTotal = installmentSchedule.length
    ? Number(sumInstallmentCents(installmentSchedule.filter(entry => entry.state === 'pending'))) / 100
    : item.installment?.remaining
  const futureInstallmentTotal = installmentSchedule.length
    ? Number(sumInstallmentCents(futureInstallments)) / 100
    : 0
  const overdueInstallmentTotal = Number(sumInstallmentCents(overduePendingInstallments)) / 100
  const allActions = getDemoActions(item).filter(action => action !== 'view')
  const primary = primaryAction(item) ?? allActions[0] ?? null
  const secondaryActions = allActions.filter(action => action !== primary)
  const visibleSecondaryAction = secondaryActions[0] ?? null
  const hiddenActions = secondaryActions.slice(1)
  const [moreActionsAnchor, setMoreActionsAnchor] = useState<HTMLElement | null>(null)
  const isDangerousAction = (action: DemoAction) => ['reverse', 'reverseMovement', 'deleteMovement', 'cancelTransfer', 'cancelOccurrence', 'cancelFollowing'].includes(action)
  const primaryLabel = primary === 'settle'
    ? (item.type === 'income' ? 'Confirmar recebimento' : 'Confirmar pagamento')
    : primary === 'payInstallment'
      ? 'Pagar prestação'
      : primary === 'viewInvoice'
        ? 'Ver fatura'
        : primary ? actionLabel(primary, item) : ''

  const actionPanel = allActions.length ? (
    <Box sx={{ px: 3, pb: 2, display: 'flex', flexDirection: 'column', gap: 1.1 }}>
      {primary ? <Button
        fullWidth
        size="large"
        color={isDangerousAction(primary) ? 'error' : 'primary'}
        variant={isDangerousAction(primary) ? 'outlined' : 'contained'}
        onClick={() => onAction(primary)}
      >{primaryLabel}</Button> : null}
      {visibleSecondaryAction ? <Button
        fullWidth
        variant="outlined"
        color={isDangerousAction(visibleSecondaryAction) ? 'error' : 'primary'}
        onClick={() => onAction(visibleSecondaryAction)}
      >{actionLabel(visibleSecondaryAction, item)}</Button> : null}
      {hiddenActions.length ? <>
        <Button
          fullWidth
          color="inherit"
          variant="text"
          aria-haspopup="menu"
          aria-expanded={Boolean(moreActionsAnchor)}
          onClick={event => setMoreActionsAnchor(event.currentTarget)}
          sx={{ alignSelf: 'flex-start', minHeight: 40, px: 1 }}
        >Mais ações</Button>
        <Menu
          anchorEl={moreActionsAnchor}
          container={container ?? undefined}
          open={Boolean(moreActionsAnchor)}
          onClose={() => setMoreActionsAnchor(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
          transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        >
          {hiddenActions.map(action => <MenuItem
            key={action}
            onClick={() => { setMoreActionsAnchor(null); onAction(action) }}
            sx={isDangerousAction(action) ? { color: 'error.main' } : undefined}
          >{actionLabel(action, item)}</MenuItem>)}
        </Menu>
      </> : null}
    </Box>
  ) : null

  const content = (
    <>
      <Box sx={{ px: 3, pt: 2.5, pb: 1.5 }}>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="overline" sx={{ color: 'text.secondary', letterSpacing: 1 }}>DETALHE DO MOVIMENTO</Typography>
            <Typography variant="h5" sx={{ fontWeight: 800, overflowWrap: 'anywhere' }}>{item.title}</Typography>
            <Stack direction="row" spacing={0.8} sx={{ mt: 1, flexWrap: 'wrap' }}>
              <Chip size="small" label={labels[item.type]} variant="outlined"/>
              <StateChip item={item}/>
            </Stack>
          </Box>
          <IconButton onClick={onClose} aria-label="Fechar detalhe"><AppIcon name="close"/></IconButton>
        </Stack>
        <Typography variant="h3" className="movement-prototype-amount" sx={{ mt: 2, fontWeight: 850 }}><Amount item={item} strong/></Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>{dateLabel(item.date)} · {item.category}</Typography>
      </Box>

      {actionPanel}

      <Box sx={{ px: 3, pb: 2.5, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <Paper variant="outlined" sx={{ borderRadius: 2, p: 2 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 800, mb: 1 }}>Informações do movimento</Typography>
          <MetaLine label="Tipo" value={labels[item.type]}/>
          <MetaLine label="Categoria" value={item.category}/>
          <MetaLine label="Data" value={dateLabel(item.date)}/>
          <MetaLine label="Estado" value={movementStatusLabel(item)}/>
          {item.account ? <MetaLine label="Conta" value={item.account}/> : null}
          {item.recurring ? <MetaLine label="Periodicidade" value={item.recurring.frequency}/> : null}
        </Paper>

        {item.type === 'transfer' ? <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 800, mb: 1 }}>Contas da transferência</Typography>
          <MetaLine label="Origem" value={item.sourceAccount}/>
          <Box sx={{ textAlign: 'center', py: 0.5 }}><AppIcon name="transfer" color="var(--orbe-muted)"/></Box>
          <MetaLine label="Destino" value={item.destinationAccount}/>
          <Alert severity="info" variant="outlined" sx={{ mt: 1 }}>Transferência não é receita nem gasto.</Alert>
        </Paper> : null}

        {item.type === 'cardPurchase' ? <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 800, mb: 1 }}>Compra no cartão</Typography>
          <MetaLine label="Cartão" value={item.card}/>
          <MetaLine label="Fatura" value={item.invoice}/>
          <MetaLine label="Valor original" value={money(item.installment?.total ?? item.amount)}/>
          <MetaLine label="Plano" value={item.installment ? item.installment.count + ' prestações' : 'Compra única'}/>
          <Alert severity="info" variant="outlined" sx={{ mt: 1 }}>Ações de devolução e anulação dependem da página Cartões/Faturas, que não faz parte desta entrega. A compra continua consultável aqui.</Alert>
        </Paper> : null}

        {item.type === 'accountInstallment' && item.installment ? <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 800, mb: 1 }}>Plano de prestações</Typography>
          <MetaLine label="Prestação" value={item.installment.sequence + ' de ' + item.installment.count}/>
          <MetaLine label="Valor total" value={money(item.installment.total)}/>
          <MetaLine label="Total pago" value={money(paidInstallmentTotal ?? 0)}/>
          <MetaLine label="Saldo em aberto" value={money(openInstallmentTotal ?? 0)}/>
          <MetaLine label="Total futuro reorganizável" value={money(futureInstallmentTotal)}/>
          <MetaLine label="Prestações vencidas pendentes" value={overduePendingInstallments.length + ' · ' + money(overdueInstallmentTotal)}/>
          <MetaLine label="Esta prestação" value={money(item.amount)}/>
          <MetaLine label="Vencimento" value={dateLabel(item.dueDate ?? item.date)}/>
          {item.status === 'realized' ? <MetaLine label="Data do pagamento" value={dateLabel(item.date)}/> : null}
        </Paper> : null}

        {item.type === 'invoicePayment' || item.type === 'refund' ? <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 800, mb: 1 }}>{item.type === 'refund' ? 'Destino do crédito' : 'Fatura liquidada'}</Typography>
          <MetaLine label="Cartão" value={item.card}/>
          <MetaLine label="Fatura" value={item.invoice}/>
          <MetaLine label="Conta" value={item.account}/>
          <Alert severity="info" variant="outlined" sx={{ mt: 1 }}>Esta operação depende dos fluxos da página Cartões/Faturas, fora do escopo atual. Nesta entrega, o movimento fica disponível apenas para consulta.</Alert>
        </Paper> : null}

        {item.recurring ? <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 800, mb: 1 }}>Programação associada</Typography>
          <MetaLine label="Periodicidade" value={item.recurring.frequency}/>
          <MetaLine label="Âmbito" value={item.recurring.scope}/>
          <MetaLine label="Ocorrência" value={dateLabel(item.date)}/>
        </Paper> : null}

        {item.type === 'openingBalance' ? <Alert severity="info" variant="outlined">Saldo inicial é uma posição de abertura; não é receita nem gasto e não permite edição direta.</Alert> : null}
      </Box>
    </>
  )

  if (mobile) return <Drawer
    anchor="bottom"
    open
    onClose={onClose}
    ModalProps={{ container: container ?? undefined, keepMounted: true }}
    sx={{
      position: 'absolute',
      inset: 0,
      '& .MuiDrawer-paper': {
        position: 'absolute', left: 0, right: 0, bottom: 0, width: '100%',
        height: 'min(91%, 760px)', maxHeight: '100%', display: 'flex',
        flexDirection: 'column', overflowY: 'auto',
        borderRadius: '18px 18px 0 0', backgroundImage: 'none',
      },
    }}
  >
    {content}
  </Drawer>

  return <Dialog
    open
    container={container ?? undefined}
    fullWidth
    maxWidth="md"
    onClose={onClose}
    sx={{
      position: 'absolute',
      inset: 0,
      '& .MuiDialog-container': { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
      '& .MuiDialog-paper': { maxHeight: 'calc(100% - 32px)', m: 2 },
    }}
  >
    {content}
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
  const deleting = action === 'deleteMovement'
  const cancelling = ['cancelTransfer', 'cancelOccurrence', 'cancelFollowing'].includes(action)
  const isIncome = item.type === 'income'
  const annulmentMovementName = (isIncome ? 'Anulação de rendimento — ' : 'Anulação de despesa — ') + item.title
  const annulmentActionLabel = isIncome ? 'Anular recebimento' : 'Anular pagamento'
  const title = deleting
    ? 'Eliminar movimento pendente?'
    : action === 'reverse'
      ? 'Reverter pagamento da prestação?'
      : action === 'reverseMovement'
        ? (isIncome ? 'Anular recebimento?' : 'Anular pagamento?')
        : action === 'cancelTransfer'
          ? 'Cancelar transferência?'
          : action === 'cancelFollowing'
            ? 'Cancelar esta e as seguintes?'
            : action === 'cancelOccurrence'
              ? 'Cancelar esta ocorrência?'
              : 'Confirmar ação?'
  const explanation = deleting
    ? 'O movimento ainda não foi realizado e será eliminado desta demonstração. Não existe efeito em saldo ou movimento bancário.'
    : action === 'reverseMovement'
      ? isIncome
        ? 'Será criada uma despesa de ' + money(item.amount) + ' na mesma conta, com a descrição «' + annulmentMovementName + '». Essa despesa neutraliza este recebimento. O rendimento original continua realizado.'
        : 'Será criado um rendimento de ' + money(item.amount) + ' na mesma conta, com a descrição «' + annulmentMovementName + '». Esse rendimento neutraliza este pagamento. A despesa original continua realizada.'
      : action === 'reverse'
        ? 'O pagamento desta prestação será revertido. A prestação voltará ao estado Pendente; as restantes prestações do plano não serão alteradas.'
        : action === 'cancelFollowing'
          ? 'Esta ocorrência e as seguintes pendentes da mesma série serão canceladas. As anteriores e realizadas serão preservadas.'
          : action === 'cancelOccurrence'
            ? 'Apenas esta ocorrência será cancelada. As restantes continuam programadas.'
            : action === 'cancelTransfer'
              ? 'Será criada uma nova transferência no sentido inverso: a conta de destino atual passa a ser a origem e a conta de origem atual passa a ser o destino. Os dois movimentos neutralizam-se.'
              : 'Esta ação altera apenas os dados da demonstração.'
  const confirmLabel = deleting
    ? 'Eliminar movimento'
    : action === 'reverseMovement'
      ? annulmentActionLabel
      : action === 'reverse'
        ? 'Reverter pagamento da prestação'
        : cancelling ? 'Confirmar cancelamento' : 'Confirmar'
  const body = <>
    <DialogContent>
      <Alert severity="info" variant="outlined" sx={{ mb: 2 }}>
        Demonstração interativa: esta ação altera apenas os dados locais do protótipo. Não altera movimentos persistidos na aplicação.
      </Alert>
      <Typography variant="body2">{explanation}</Typography>
      <Paper variant="outlined" sx={{ p: 2, mt: 2 }}>
        <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>{item.title}</Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>{labels[item.type]} · {dateLabel(item.date)}</Typography>
        <Typography variant="h6" sx={{ fontWeight: 800, mt: 1 }}>{money(item.amount)}</Typography>
        {item.account ? <MetaLine label="Conta" value={item.account}/> : null}
        {item.type === 'transfer' ? <>
          <MetaLine label="Origem" value={item.sourceAccount}/>
          <MetaLine label="Destino" value={item.destinationAccount}/>
        </> : null}
      </Paper>
    </DialogContent>
    <DialogActions sx={{ px: 3, pb: 2 }}>
      <Button color="inherit" onClick={onClose}>Voltar</Button>
      <Button variant="contained" color="error" onClick={onConfirm}>
{confirmLabel}
      </Button>
    </DialogActions>
  </>
  if (mobile) return <Drawer anchor="bottom" open onClose={onClose} ModalProps={{ container: container ?? undefined }} sx={{ position: 'absolute', inset: 0, '& .MuiDrawer-paper': { position: 'absolute', left: 0, right: 0, bottom: 0, width: '100%', maxHeight: '85%', overflowY: 'auto', borderRadius: '18px 18px 0 0' } }}>
    <Typography variant="h6" sx={{ fontWeight: 800, px: 3, pt: 2 }}>{title}</Typography>{body}
  </Drawer>
  return <Dialog open container={container ?? undefined} onClose={onClose} fullWidth maxWidth="xs" sx={{ position: 'absolute', inset: 0, '& .MuiDialog-container': { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' }, '& .MuiDialog-paper': { maxHeight: 'calc(100% - 32px)', m: 2 } }}><DialogTitle sx={{ fontWeight: 800 }}>{title}</DialogTitle>{body}</Dialog>
}

function MovementRow({
  item, compact, onOpen,
}: {
  item: DemoMovement
  compact: boolean
  onOpen: () => void
}) {
  const secondary = item.type === 'transfer'
    ? (item.sourceAccount ?? 'Origem') + ' → ' + (item.destinationAccount ?? 'Destino')
    : item.type === 'cardPurchase' || item.type === 'invoicePayment' || item.type === 'refund'
      ? [item.card, item.invoice].filter(Boolean).join(' · ')
      : item.category + (item.recurring ? ' · Recorrente' : '')
  return <ListItemButton className="movement-prototype-row" onClick={onOpen} sx={{ width: '100%', minWidth: 0, px: compact ? 1.5 : 2, py: 1.35, gap: 1.2, borderRadius: 1.5 }}>
    <Avatar variant="rounded" sx={{ width: 38, height: 38, bgcolor: 'action.hover', color: 'text.secondary' }}><AppIcon name={typeIcon[item.type]} size={18}/></Avatar>
    <ListItemText sx={{ minWidth: 0, width: 0, flex: '1 1 0', m: 0 }}
      primary={<Typography variant="body2" sx={{ fontWeight: 750 }} noWrap>{item.title}</Typography>}
      secondary={<Typography variant="caption" sx={{ color: 'text.secondary' }} noWrap>{secondary}{item.installment && item.type === 'cardPurchase' ? ' · ' + item.installment.sequence + '/' + item.installment.count : ''}</Typography>}
    />
    <Stack spacing={0.45} sx={{ ml: 'auto', minWidth: 'max-content', flex: '0 0 auto', alignItems: 'flex-end' }}>
      <Amount item={item}/><StateChip item={item}/>
    </Stack>
  </ListItemButton>
}

export default function MovementsInteractivePrototype() {
  const { theme, setTheme, colorPalette, setColorPalette } = useTheme()
  const [viewport, setViewport] = useState<Viewport>(initialViewport)
  const [month, setMonth] = useState('2026-12')
  const [rows, setRows] = useState<DemoMovement[]>(initialDemoMovements)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<DemoMovementStatus | 'all'>('all')
  const [currentPage, setCurrentPage] = useState(1)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [formMode, setFormMode] = useState<FormMode | null>(null)
  const [formId, setFormId] = useState<string | null>(null)
  const [recurrenceScope, setRecurrenceScope] = useState<'single' | 'following'>('single')
  const [confirmation, setConfirmation] = useState<{ id: string; action: DemoAction } | null>(null)
  const [fabAnchor, setFabAnchor] = useState<HTMLElement | null>(null)
  const [referencesOpen, setReferencesOpen] = useState(false)
  const [snackbar, setSnackbar] = useState<string | null>(null)
  const [frameElement, setFrameElement] = useState<HTMLDivElement | null>(null)

  const mobile = viewport === 'mobile'
  const frameWidth = viewportDimensions[viewport].width
  const frameHeight = viewportDimensions[viewport].height
  const selected = rows.find(item => item.id === selectedId) ?? null
  const editing = rows.find(item => item.id === formId) ?? undefined
  const confirming = confirmation ? rows.find(item => item.id === confirmation.id) ?? null : null

  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('pt-PT')
    return rows.filter(item => item.date.slice(0, 7) === month)
      .filter(item => statusFilter === 'all' || item.status === statusFilter)
      .filter(item => !query || [item.title, item.category, item.account, item.card, item.invoice].filter(Boolean).join(' ').toLocaleLowerCase('pt-PT').includes(query))
      .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title))
  }, [rows, month, statusFilter, search])
  const pageSize = 8
  const pageItems = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  const groups = useMemo(() => {
    const result = new Map<string, DemoMovement[]>()
    pageItems.forEach(item => result.set(item.date, [...(result.get(item.date) ?? []), item]))
    return [...result.entries()]
  }, [pageItems])
  function addEvent(item: DemoMovement, title: string, description: string, tone: DemoMovement['history'][number]['tone'] = 'neutral') {
    return [...item.history, { id: 'h-' + String(Date.now()), title, description, date: '18 dez 2026', tone }]
  }

  function openForm(mode: FormMode, id?: string, scope: 'single' | 'following' = 'single') {
    setSelectedId(null)
    setFormId(id ?? null)
    setRecurrenceScope(scope)
    setFormMode(mode)
    setFabAnchor(null)
  }


  function handleAction(item: DemoMovement, action: DemoAction) {
    if (action === 'view') { setSelectedId(item.id); return }
    if (action === 'viewInvoice') {
      setSnackbar('As ações de fatura, devolução e anulação de compras no cartão dependem da página Cartões/Faturas, fora do escopo desta entrega.')
      return
    }
    setSelectedId(null)
    if (action === 'edit') { openForm('edit', item.id); return }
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
    if (mode === 'adjustPlan' && editing?.installment) {
      const currentSchedule = getDemoInstallmentSchedule(editing)
      const eligible = currentSchedule
        .filter(item => item.state === 'pending' && item.dueDate >= DEMO_TODAY)
        .sort((left, right) => left.sequence - right.sequence)
      const requestedCents = parseAmountCents(String(values.remaining ?? ''))
      const nextDueDate = String(values.nextDue ?? '')
      if (!eligible.length || requestedCents === null || requestedCents < BigInt(eligible.length) || !nextDueDate || nextDueDate < DEMO_TODAY) {
        setSnackbar('Não foi possível reorganizar: verifica o total futuro elegível e a data da próxima prestação.')
        setFormMode(null)
        return
      }

      const currentFirstDueDate = eligible[0].dueDate
      const anchorDay = nextDueDate === currentFirstDueDate
        ? editing.installment.dueDay ?? Number(currentFirstDueDate.slice(8, 10))
        : Number(nextDueDate.slice(8, 10))
      const newAmounts = splitInstallmentCents(requestedCents, eligible.length)
      const newDates = monthlyInstallmentDates(nextDueDate, eligible.length, anchorDay)
      const eligibleSequences = new Set(eligible.map(item => item.sequence))
      const updatedSchedule = currentSchedule.map(item => {
        if (!eligibleSequences.has(item.sequence)) return item
        const index = eligible.findIndex(future => future.sequence === item.sequence)
        return { ...item, amount: Number(newAmounts[index]) / 100, dueDate: newDates[index] }
      })
      const paidTotalCents = sumInstallmentCents(updatedSchedule.filter(item => item.state === 'realized'))
      const openTotalCents = sumInstallmentCents(updatedSchedule.filter(item => item.state === 'pending'))
      const planTotalCents = sumInstallmentCents(updatedSchedule)
      const planId = String(values.planId || editing.installment.planId || editing.id)

      setRows(current => current.map(item => {
        const samePlan = item.installment?.planId
          ? item.installment.planId === planId
          : item.id === editing.id
        if (!samePlan || !item.installment) return item
        const scheduleItem = updatedSchedule.find(entry => entry.sequence === item.installment?.sequence)
        const changed = Boolean(scheduleItem && eligibleSequences.has(scheduleItem.sequence))
        return {
          ...item,
          amount: scheduleItem?.amount ?? item.amount,
          date: changed && scheduleItem?.state === 'pending' ? scheduleItem.dueDate : item.date,
          dueDate: scheduleItem?.dueDate ?? item.dueDate,
          installment: {
            ...item.installment,
            total: Number(planTotalCents) / 100,
            paid: Number(paidTotalCents) / 100,
            remaining: Number(openTotalCents) / 100,
            schedule: updatedSchedule,
          },
          history: changed
            ? addEvent(item, 'Plano ajustado', 'As prestações futuras pendentes foram redistribuídas. Prestações pagas e pendentes vencidas foram preservadas.', 'warning')
            : item.history,
        }
      }))
      setFormMode(null)
      setSnackbar('Plano reorganizado apenas na demonstração. Prestações pagas e pendentes vencidas foram preservadas; nenhum dado real foi gravado.')
      return
    }
    if ((mode === 'edit' || mode === 'recurrence') && editing) {
      if (mode === 'recurrence') {
        const seriesId = editing.recurring?.seriesId
        const updatedDate = String(values.date ?? editing.date)
        const dayDelta = Math.round((Date.parse(updatedDate + 'T00:00:00Z') - Date.parse(editing.date + 'T00:00:00Z')) / 86400000)
        setRows(current => current.map(item => {
          const isCurrent = item.id === editing.id
          const isFollowing = values.scope === 'following'
            && Boolean(seriesId)
            && item.recurring?.seriesId === seriesId
            && item.date >= editing.date
            && item.status === 'pending'
          if (!isCurrent && !isFollowing) return item
          const occurrenceDate = isCurrent
            ? updatedDate
            : new Date(Date.parse(item.date + 'T00:00:00Z') + dayDelta * 86400000).toISOString().slice(0, 10)
          return {
            ...item,
            title: String(values.title ?? item.title),
            amount: Number(values.amount ?? item.amount),
            category: String(values.category ?? item.category),
            date: occurrenceDate,
            dueDate: item.dueDate && dayDelta
              ? new Date(Date.parse(item.dueDate + 'T00:00:00Z') + dayDelta * 86400000).toISOString().slice(0, 10)
              : item.dueDate,
            recurring: item.recurring ? {
              ...item.recurring,
              frequency: String(values.frequency ?? item.recurring.frequency) as 'Semanal' | 'Mensal' | 'Anual',
            } : item.recurring,
            history: addEvent(item, 'Recorrência alterada', values.scope === 'following'
              ? 'Esta ocorrência e as seguintes pendentes foram atualizadas no protótipo.'
              : 'Apenas esta ocorrência foi atualizada no protótipo.', 'warning'),
          }
        }))
      } else {
        setRows(current => current.map(item => item.id === editing.id ? {
          ...item,
          title: String(values.title ?? item.title),
          amount: Number(values.amount ?? item.amount),
          category: String(values.category ?? item.category),
          date: String(values.date ?? item.date),
          recurring: item.recurring,
          status: item.status,
          account: item.account,
          history: addEvent(item, 'Movimento editado', 'Alteração aplicada apenas à demonstração.', 'warning'),
        } : item))
      }    } else if (mode === 'expense' && values.paymentMethod === 'account' && values.paymentMode === 'installments') {
      const totalCents = Math.round(Number(values.amount) * 100)
      const count = Math.max(2, Math.min(120, Number(values.installments)))
      const baseCents = Math.floor(totalCents / count)
      const remainderCents = totalCents - baseCents * count
      const firstDue = String(values.date ?? '2026-12-18')
      const firstPaid = values.firstPaid === true
      const paidAccount = String(values.firstPaidAccount ?? '')
      const paidDate = String(values.firstPaidDate ?? firstDue)
      const planId = 'plan-demo-' + String(Date.now())
      const schedule = Array.from({ length: count }, (_, index) => {
        const cents = baseCents + (index < remainderCents ? 1 : 0)
        return {
          sequence: index + 1,
          amount: cents / 100,
          dueDate: addMonths(firstDue, index),
          state: firstPaid && index === 0 ? 'realized' as const : 'pending' as const,
        }
      })
      const paidTotalCents = sumInstallmentCents(schedule.filter(item => item.state === 'realized'))
      const openTotalCents = sumInstallmentCents(schedule.filter(item => item.state === 'pending'))
      const planTotalCents = sumInstallmentCents(schedule)
      const planRows: DemoMovement[] = Array.from({ length: count }, (_, index) => {
        const scheduleItem = schedule[index]
        const dueDate = scheduleItem.dueDate
        const installmentValue = scheduleItem.amount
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
            total: Number(planTotalCents) / 100,
            paid: Number(paidTotalCents) / 100,
            remaining: Number(openTotalCents) / 100,
            planId,
            dueDay: Number(firstDue.slice(8, 10)),
            schedule,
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
        recurring: values.recurring ? { frequency: String(values.frequency ?? 'Mensal') as 'Semanal' | 'Mensal' | 'Anual', scope: 'Série mensal', seriesId: id } : undefined,
        history: [{ id: 'h-' + id, title: 'Movimento criado no protótipo', description: 'Registo mantido apenas nesta sessão de demonstração.', date: '18 dez 2026' }],
      }
      setRows(current => [newItem, ...current])
    }
    setMonth(String(values.date ?? '2026-12-18').slice(0, 7))
    setCurrentPage(1)
    setFormMode(null)
    setSnackbar('Movimento criado ou atualizado apenas na demonstração.')
  }

  function confirmAction() {
    if (!confirmation || !confirming) return
    const action = confirmation.action

    if (action === 'deleteMovement') {
      setRows(current => current.filter(item => item.id !== confirming.id))
      setConfirmation(null)
      setCurrentPage(1)
      setSnackbar('Movimento pendente removido apenas desta demonstração. Nenhum dado persistido foi eliminado.')
      return
    }

    if (action === 'cancelOccurrence' || action === 'cancelFollowing') {
      const seriesId = confirming.recurring?.seriesId
      setRows(current => current.map(item => {
        const isCurrent = item.id === confirming.id
        const isFollowing = action === 'cancelFollowing'
          && Boolean(seriesId)
          && item.recurring?.seriesId === seriesId
          && item.date >= confirming.date
          && item.status === 'pending'
        if (!isCurrent && !isFollowing) return item
        return {
          ...item,
          status: 'cancelled',
          history: addEvent(item, 'Ocorrência cancelada', action === 'cancelFollowing'
            ? 'Esta ocorrência e as seguintes pendentes da mesma série foram canceladas.'
            : 'Apenas esta ocorrência foi cancelada.', 'danger'),
        }
      }))
      setConfirmation(null)
      setSnackbar('Cancelamento demonstrativo concluído. A API ainda precisa suportar o âmbito da série.')
      return
    }

    const isInstallmentReversal = action === 'reverse'
    const isMovementReversal = action === 'reverseMovement'
    const isTransferCancellation = action === 'cancelTransfer'
    const reversalDate = '2026-12-18'

    if (isInstallmentReversal) {
      setRows(current => current.map(item => item.id === confirming.id ? {
        ...item,
        status: 'pending',
        installment: item.installment ? {
          ...item.installment,
          paid: Math.max(0, item.installment.paid - item.amount),
          remaining: item.installment.remaining + item.amount,
        } : item.installment,
      } : item))
      setConfirmation(null)
      setSnackbar('Pagamento revertido. A prestação voltou a ficar pendente.')
      return
    }

    if (isMovementReversal) {
      const reversalId = 'annulment-' + confirming.id + '-' + String(Date.now())
      const reversalType: 'expense' | 'income' = confirming.type === 'income' ? 'expense' : 'income'
      const annulment: DemoMovement = {
        id: reversalId,
        type: reversalType,
        title: (confirming.type === 'income' ? 'Anulação de rendimento — ' : 'Anulação de despesa — ') + confirming.title,
        amount: confirming.amount,
        status: 'realized',
        date: reversalDate,
        category: reversalType === 'income' ? 'Outros rendimentos' : 'Outros',
        account: confirming.account,
        history: [{
          id: 'h-' + reversalId,
          title: 'Movimento registado',
          description: confirming.type === 'income'
            ? 'Despesa criada na mesma conta para anular este recebimento.'
            : 'Rendimento criado na mesma conta para anular este pagamento.',
          date: dateLabel(reversalDate),
          tone: 'success',
        }],
      }
      setRows(current => [annulment, ...current])
      setMonth(reversalDate.slice(0, 7))
      setCurrentPage(1)
      setConfirmation(null)
      setSnackbar(confirming.type === 'income'
        ? 'Recebimento anulado: foi criada uma despesa de igual valor na mesma conta.'
        : 'Pagamento anulado: foi criado um rendimento de igual valor na mesma conta.')
      return
    }

    if (isTransferCancellation) {
      const transferReversalId = 'transfer-annulment-' + confirming.id + '-' + String(Date.now())
      const transferAnnulment: DemoMovement = {
        id: transferReversalId,
        type: 'transfer',
        title: 'Anulação de transferência — ' + confirming.title,
        amount: confirming.amount,
        status: 'realized',
        date: reversalDate,
        category: 'Transferências',
        sourceAccount: confirming.destinationAccount,
        destinationAccount: confirming.sourceAccount,
        history: [{
          id: 'h-' + transferReversalId,
          title: 'Transferência registada',
          description: 'Transferência no sentido inverso para neutralizar a transferência original.',
          date: dateLabel(reversalDate),
          tone: 'success',
        }],
      }
      setRows(current => [transferAnnulment, ...current])
      setMonth(reversalDate.slice(0, 7))
      setCurrentPage(1)
      setConfirmation(null)
      setSnackbar('Transferência cancelada: foi criada outra transferência com as contas invertidas.')
      return
    }

    setRows(current => current.map(item => item.id === confirming.id ? {
      ...item,
      status: 'cancelled',
      history: addEvent(item, 'Movimento cancelado', 'Cancelamento demonstrativo sem efeitos financeiros reais.', 'danger'),
    } : item))
    setConfirmation(null)
    setSnackbar('Cancelamento simulado. Nenhum efeito real foi criado.')
  }

  const renderToolbar = (
    <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ maxWidth: 1480, mx: 'auto', mb: 2, justifyContent: 'space-between', alignItems: { xs: 'stretch', md: 'center' } }}>
      <Stack direction="row" spacing={1.2} sx={{ alignItems: 'center' }}>
        <Box sx={{ width: 36, height: 36, display: 'grid', placeItems: 'center', bgcolor: 'primary.main', color: 'primary.contrastText', borderRadius: 2, fontWeight: 900 }}>O</Box>
        <Box><Typography sx={{ fontWeight: 850, lineHeight: 1.1 }}>Orbe · Protótipo interativo</Typography><Typography variant="caption" sx={{ color: 'text.secondary' }}>Movimentos, ações e formulários · dados demonstrativos</Typography></Box>
        <Chip size="small" label="MUI 9" color="primary" variant="outlined"/>
      </Stack>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <ToggleButtonGroup size="small" exclusive value={viewport} onChange={(_, value: Viewport | null) => { if (value) setViewport(value) }} aria-label="Dimensão do ecrã simulado">
          <ToggleButton value="mobile">Mobile</ToggleButton><ToggleButton value="tablet">Tablet</ToggleButton><ToggleButton value="desktop">Desktop</ToggleButton>
        </ToggleButtonGroup>
        <Typography variant="caption" sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>{frameWidth} × {frameHeight} px</Typography>
        <TextField select size="small" label="Paleta" value={colorPalette} onChange={event => setColorPalette(event.target.value as ColorPalette)} sx={{ minWidth: 110 }}>
          <MenuItem value="obsidian">Obsidian</MenuItem><MenuItem value="paper">Paper</MenuItem><MenuItem value="pulse">Pulse</MenuItem><MenuItem value="blush">Blush</MenuItem>
        </TextField>
        <Tooltip title="Alternar modo claro/escuro"><IconButton onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} sx={{ border: 1, borderColor: 'divider', borderRadius: 2 }}><AppIcon name={theme === 'dark' ? 'sun' : 'moon'}/></IconButton></Tooltip>
        <Button size="small" color="inherit" onClick={() => setReferencesOpen(true)}>Referências</Button>
      </Stack>
    </Stack>
  )

  const listPage = (
    <Stack spacing={2.2} sx={{ p: mobile ? 1.5 : 3, pb: viewport === 'desktop' ? 3 : 'calc(112px + env(safe-area-inset-bottom))', minWidth: 0 }}>
      <Stack direction="row" spacing={1} sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Box sx={{ minWidth: 0 }}><Typography variant="h4" sx={{ fontWeight: 850, letterSpacing: '-.04em' }}>Movimentos</Typography><Typography variant="body2" sx={{ color: 'text.secondary' }}>Registo e gestão das operações financeiras</Typography></Box>
        <Stack direction="row" spacing={0.3} sx={{ alignItems: 'center' }}>
          <IconButton size="small" onClick={() => { setMonth(shiftMonth(month, -1)); setCurrentPage(1) }} aria-label="Mês anterior"><AppIcon name="chevronLeft"/></IconButton>
          <Button size="small" color="inherit" onClick={() => { setMonth('2026-12'); setCurrentPage(1) }}>{monthLabel(month)}</Button>
          <IconButton size="small" onClick={() => { setMonth(shiftMonth(month, 1)); setCurrentPage(1) }} aria-label="Mês seguinte"><AppIcon name="chevronRight"/></IconButton>
        </Stack>
      </Stack>
      <Alert severity="info" icon={false} sx={{ py: 0.1 }}><Typography component="span" variant="caption" sx={{ fontWeight: 800 }}>DEMONSTRAÇÃO — </Typography><Typography component="span" variant="caption">dados fictícios e ações simuladas. Nenhuma informação é enviada à API.</Typography></Alert>
      <TextField size="small" fullWidth placeholder="Pesquisar movimentos" value={search} onChange={event => { setSearch(event.target.value); setCurrentPage(1) }} slotProps={{ input: { startAdornment: <InputAdornment position="start"><AppIcon name="search"/></InputAdornment>, endAdornment: search ? <InputAdornment position="end"><IconButton size="small" onClick={() => setSearch('')}><AppIcon name="close" size={15}/></IconButton></InputAdornment> : null } }}/>
      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75 }}>
        {statusOptions.map(option => <Chip key={option.value} clickable label={option.label} color={statusFilter === option.value ? 'primary' : 'default'} variant={statusFilter === option.value ? 'filled' : 'outlined'} onClick={() => { setStatusFilter(option.value); setCurrentPage(1) }}/>)}
      </Stack>
      <Paper variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden' }}>
        <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', px: 2, py: 1.35, borderBottom: 1, borderColor: 'divider' }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>Movimentos do período</Typography><Typography variant="caption" sx={{ color: 'text.secondary' }}>{filtered.length} registos · cronológico</Typography>
        </Stack>
        {groups.length === 0 ? <Box sx={{ py: 6, textAlign: 'center' }}><Typography sx={{ fontWeight: 750 }}>Nenhum movimento encontrado</Typography><Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>Altera os filtros ou a pesquisa.</Typography></Box> : groups.map(([date, items]) => <Box key={date}>
          <Box sx={{ px: 2, py: 0.8, bgcolor: 'action.hover', borderBottom: 1, borderColor: 'divider' }}><Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 800 }}>{dateLabel(date)}</Typography></Box>
          <List disablePadding>{items.map(item => <Box key={item.id}><MovementRow item={item} compact={mobile} onOpen={() => setSelectedId(item.id)}/><Divider component="li" sx={{ ml: 2 }}/></Box>)}</List>
        </Box>)}
        <Stack direction={mobile ? 'column' : 'row'} sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1, px: 2, py: 1.4 }}>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>Página {currentPage} de {Math.max(1, Math.ceil(filtered.length / pageSize))} · {pageSize} movimentos por página nesta demonstração</Typography>
          <Pagination count={Math.max(1, Math.ceil(filtered.length / pageSize))} page={currentPage} onChange={(_, value) => setCurrentPage(value)} size="small"/>
        </Stack>
      </Paper>
    </Stack>
  )


  return <Box className="movement-prototype-root">
    {renderToolbar}
    <Box className="movement-prototype-frame" ref={setFrameElement} sx={{ width: '100%', maxWidth: frameWidth, height: frameHeight, minHeight: 0, mx: 'auto', overflow: 'hidden' }}>
      <Stack direction="row" sx={{ height: '100%', minHeight: 0, alignItems: 'stretch' }}>
        <Box sx={{ width: 220, flex: '0 0 220px', bgcolor: 'background.paper', borderRight: 1, borderColor: 'divider', p: 2, display: viewport === 'desktop' ? 'flex' : 'none', flexDirection: 'column' }}>
          <Stack direction="row" spacing={1} sx={{ px: 1, mb: 3, alignItems: "center" }}><Box sx={{ width: 32, height: 32, display: 'grid', placeItems: 'center', bgcolor: 'primary.main', color: 'primary.contrastText', borderRadius: 1.5, fontWeight: 900 }}>O</Box><Typography sx={{ fontWeight: 850 }}>ORBE</Typography></Stack>
          <Typography variant="overline" sx={{ color: 'text.secondary', px: 1 }}>PRINCIPAL</Typography>
          <List dense disablePadding>
            <ListItemButton sx={{ borderRadius: 1.5 }}><AppIcon name="route"/><ListItemText sx={{ ml: 1 }} primary="Rota Financeira"/></ListItemButton>
            <ListItemButton sx={{ borderRadius: 1.5 }}><AppIcon name="wallet"/><ListItemText sx={{ ml: 1 }} primary="Contas"/></ListItemButton>
          </List>
          <Box sx={{ mt: 'auto' }}><Divider sx={{ mb: 1.5 }}/><Stack direction="row" spacing={1} sx={{ px: 1, alignItems: "center" }}><Avatar sx={{ width: 30, height: 30 }}>OC</Avatar><Box><Typography variant="caption" sx={{ fontWeight: 800, display: 'block' }}>Conta de demonstração</Typography><Typography variant="caption" sx={{ color: 'text.secondary' }}>Ambiente isolado</Typography></Box></Stack></Box>
        </Box>
        <Box sx={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <Box component="header" sx={{ px: { xs: 1.5, md: 3 }, py: 1.5, borderBottom: 1, borderColor: 'divider', bgcolor: 'background.paper', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}><Box sx={{ width: 28, height: 28, display: viewport === 'desktop' ? 'none' : 'grid', placeItems: 'center', bgcolor: 'primary.main', color: 'primary.contrastText', borderRadius: 1, fontWeight: 900 }}>O</Box><Typography variant="subtitle2" sx={{ fontWeight: 800 }}>Área financeira</Typography></Stack>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}><Chip size="small" label="Demonstração" color="info" variant="outlined"/><Avatar sx={{ width: 30, height: 30 }}>OC</Avatar></Stack>
          </Box>
          <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>{listPage}</Box>
          {viewport !== 'desktop' ? <Box className="movement-prototype-mobile-nav"><Stack direction="row" sx={{ justifyContent: 'space-around', py: 1 }}>
            {([['home', 'Início'], ['activity', 'Movimentos'], ['route', 'Rota'], ['wallet', 'Contas'], ['more', 'Mais']] as Array<[AppIconName, string]>).map(([icon, text]) => <Stack key={text} spacing={0.2} sx={{ alignItems: "center", color: text === 'Movimentos' ? 'primary.main' : 'text.secondary' }}><AppIcon name={icon}/><Typography variant="caption" sx={{ fontWeight: text === 'Movimentos' ? 800 : 500 }}>{text}</Typography></Stack>)}
          </Stack></Box> : null}
        </Box>
      </Stack>
      <Fab color="primary" aria-label="Novo movimento" onClick={event => setFabAnchor(event.currentTarget)} sx={{ position: 'absolute', right: viewport === 'desktop' ? 28 : 18, bottom: viewport === 'desktop' ? 26 : 'calc(72px + env(safe-area-inset-bottom))', zIndex: 5, color: '#fff' }}><Typography component="span" sx={{ color: 'inherit', fontSize: 30, lineHeight: 1, fontWeight: 500 }}>+</Typography></Fab>
    </Box>

    <Menu anchorEl={fabAnchor} open={Boolean(fabAnchor)} onClose={() => setFabAnchor(null)}>
      <MenuItem onClick={() => openForm('expense')}><AppIcon name="expense"/><Box sx={{ ml: 1 }}>Novo gasto</Box></MenuItem>
      <MenuItem onClick={() => openForm('income')}><AppIcon name="income"/><Box sx={{ ml: 1 }}>Novo rendimento</Box></MenuItem>
      <MenuItem onClick={() => openForm('transfer')}><AppIcon name="transfer"/><Box sx={{ ml: 1 }}>Nova transferência</Box></MenuItem>
    </Menu>

    {selected ? <DetailSurface key={selected.id} item={selected} mobile={mobile} container={frameElement} onClose={() => setSelectedId(null)} onAction={action => handleAction(selected, action)}/> : null}
    {formMode ? <FormDialog key={formMode + ':' + (editing?.id ?? '')} mode={formMode} movement={editing} mobile={mobile} container={frameElement} scope={recurrenceScope} onClose={() => setFormMode(null)} onSubmit={submitForm}/> : null}
    {confirmation && confirming ? <ActionConfirmation item={confirming} action={confirmation.action} mobile={mobile} container={frameElement} onClose={() => setConfirmation(null)} onConfirm={confirmAction}/> : null}

    <Dialog open={referencesOpen} container={frameElement ?? undefined} onClose={() => setReferencesOpen(false)} maxWidth="sm" fullWidth sx={{ position: 'absolute', inset: 0, '& .MuiDialog-container': { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' }, '& .MuiDialog-paper': { maxHeight: 'calc(100% - 32px)', m: 2 } }}>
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
