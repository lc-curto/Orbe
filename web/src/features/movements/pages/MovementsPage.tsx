import { useEffect, useMemo, useState } from 'react'
import {
  Alert,
  Avatar,
  Box,
  Button,
  CircularProgress,
  Collapse,
  Divider,
  IconButton,
  InputAdornment,
  List,
  ListItemButton,
  Pagination,
  Paper,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material'
import { fetchOperationsPage } from '../../../api/finance'
import type { Account, Operation, OperationPage } from '../../../api/types'
import type { CurrencySymbol } from '../../currency/types'
import { formatCurrency } from '../../currency/formatCurrency'
import { useCurrency } from '../../currency/useCurrency'
import { AppIcon, type AppIconName } from '../../../shared/components/AppIcon'
import {
  groupOperationsByDate,
  movementDate,
  movementName,
  purchaseAllocationForMonth,
  purchaseInstallmentDateForMonth,
  purchaseInstallmentLabelForMonth,
} from '../utils'

type MovementFilter = 'ALL' | 'PENDING' | 'REALIZED'

type Props = {
  refreshVersion: number
  accounts: Account[]
  month: string
  onMonthChange: (month: string) => void
  onViewOperation: (operation: Operation) => void
  onHelpClick: () => void
}

function shiftMonth(value: string, offset: number) {
  const [year, month] = value.split('-').map(Number)
  const date = new Date(year, month - 1 + offset, 1)
  return String(date.getFullYear()) + '-' + String(date.getMonth() + 1).padStart(2, '0')
}

function monthName(value: string) {
  const [year, month] = value.split('-').map(Number)
  const label = new Intl.DateTimeFormat('pt-PT', { month: 'long' }).format(new Date(year, month - 1, 1))
  return label.charAt(0).toLocaleUpperCase('pt-PT') + label.slice(1)
}

function monthLabel(value: string) {
  const [year] = value.split('-').map(Number)
  return monthName(value) + ' ' + year
}

function formatMovementDate(value?: string | null) {
  if (!value) return null
  const key = value.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null
  const [year, month, day] = key.split('-').map(Number)
  return new Intl.DateTimeFormat('pt-PT', { day: '2-digit', month: 'short' })
    .format(new Date(year, month - 1, day))
    .replace(/ de /g, ' ')
}

function operationDate(operation: Operation, month: string) {
  return purchaseInstallmentDateForMonth(operation, month)
    ?? operation.installment?.due_at
    ?? movementDate(operation)
    ?? operation.purchased_at
    ?? null
}

function operationTitle(operation: Operation) {
  const description = movementName(operation)?.trim()
  if (description) return description

  const labels: Record<string, string> = {
    EXPENSE: 'Despesa',
    INCOME: 'Receita',
    TRANSFER: 'Transferência entre contas',
    PURCHASE: 'Compra no cartão',
    PURCHASE_REFUND: 'Devolução de compra',
    PURCHASE_REVERSAL: 'Compra anulada',
    INVOICE_PAYMENT: 'Pagamento de fatura',
    PAYMENT_REVERSAL: 'Reversão de pagamento de fatura',
    CARD_OPENING_BALANCE: 'Saldo inicial do cartão',
    ACCOUNT_OPENING_BALANCE: 'Saldo inicial da conta',
    OPENING_BALANCE_RECONSTRUCTION: 'Prestação identificada no saldo inicial',
  }
  return labels[operation.operation_type] ?? 'Movimento financeiro'
}

function operationNatureLabel(operation: Operation) {
  if (operation.installment) return 'Prestação'
  const labels: Record<string, string> = {
    EXPENSE: 'Despesa',
    INCOME: 'Receita',
    TRANSFER: 'Transferência',
    PURCHASE: 'Compra no cartão',
    PURCHASE_REFUND: 'Devolução de compra',
    PURCHASE_REVERSAL: 'Anulação de compra',
    INVOICE_PAYMENT: 'Pagamento de fatura',
    PAYMENT_REVERSAL: 'Reversão de pagamento',
    CARD_OPENING_BALANCE: 'Saldo inicial do cartão',
    ACCOUNT_OPENING_BALANCE: 'Saldo inicial da conta',
    OPENING_BALANCE_RECONSTRUCTION: 'Saldo inicial',
  }
  return labels[operation.operation_type] ?? 'Movimento'
}

function operationStatusLabel(operation: Operation) {
  if (operation.operation_type === 'OPENING_BALANCE_RECONSTRUCTION'
    || operation.operation_type === 'CARD_OPENING_BALANCE'
    || operation.operation_type === 'ACCOUNT_OPENING_BALANCE') return 'Inicial'
  if (operation.state === 'CANCELLED') return 'Cancelado'
  if (operation.operation_type === 'INCOME') {
    if (operation.state === 'PENDING') return 'Receber'
    if (operation.state === 'REALIZED') return 'Recebido'
    if (operation.state === 'PARTIAL') return 'Parcial'
  }
  if (operation.operation_type === 'EXPENSE' || operation.installment) {
    if (operation.state === 'PENDING') return 'Pagar'
    if (operation.state === 'REALIZED') return 'Pago'
    if (operation.state === 'PARTIAL') return 'Parcial'
  }
  if (operation.operation_type === 'PURCHASE') return 'Realizada'
  if (operation.operation_type === 'TRANSFER') {
    if (operation.state === 'REALIZED') return 'Feita'
    if (operation.state === 'PENDING') return 'Pendente'
  }
  if (operation.operation_type === 'INVOICE_PAYMENT') return 'Paga'
  if (operation.operation_type === 'PURCHASE_REFUND') return 'Registada'
  if (operation.operation_type === 'PURCHASE_REVERSAL') return 'Anulada'
  if (operation.operation_type === 'PAYMENT_REVERSAL') return 'Revertido'
  if (operation.state === 'PARTIAL') return 'Parcial'
  if (operation.state === 'PENDING') return 'Pendente'
  if (operation.state === 'REALIZED') return 'Registado'
  return '—'
}

function operationStatusColor(operation: Operation) {
  if (operation.state === 'CANCELLED'
    || operation.operation_type === 'PURCHASE_REVERSAL') return 'var(--orbe-danger)'
  if (operation.state === 'PENDING') return 'var(--orbe-warning)'
  if (operation.state === 'REALIZED') return 'var(--orbe-success-text)'
  if (operation.state === 'PARTIAL') return 'var(--orbe-primary)'
  return 'var(--orbe-muted)'
}

function operationIcon(operation: Operation): AppIconName {
  if (operation.installment) return 'activity'
  if (operation.operation_type === 'INCOME'
    || operation.operation_type === 'PURCHASE_REFUND'
    || operation.operation_type === 'PURCHASE_REVERSAL') return 'income'
  if (operation.operation_type === 'TRANSFER') return 'transfer'
  if (operation.operation_type === 'PURCHASE'
    || operation.operation_type === 'INVOICE_PAYMENT'
    || operation.operation_type === 'PAYMENT_REVERSAL'
    || operation.operation_type === 'CARD_OPENING_BALANCE') return 'creditCard'
  if (operation.operation_type === 'ACCOUNT_OPENING_BALANCE'
    || operation.operation_type === 'OPENING_BALANCE_RECONSTRUCTION') return 'wallet'
  return 'expense'
}

function operationIconTone(operation: Operation) {
  const type = operation.operation_type

  if (operation.state === 'CANCELLED' || type === 'PURCHASE_REVERSAL' || type === 'PAYMENT_REVERSAL') {
    return { backgroundColor: 'var(--orbe-danger-soft)', color: 'var(--orbe-danger)' }
  }
  if (type === 'INCOME' || type === 'PURCHASE_REFUND') {
    return { backgroundColor: 'var(--orbe-success-soft)', color: 'var(--orbe-success-text)' }
  }
  if (type === 'EXPENSE' || operation.installment) {
    return { backgroundColor: 'var(--orbe-danger-soft)', color: 'var(--orbe-danger)' }
  }
  if (type === 'TRANSFER') {
    return { backgroundColor: 'var(--orbe-primary-soft)', color: 'var(--orbe-primary)' }
  }
  if (type === 'PURCHASE' || type === 'INVOICE_PAYMENT' || type === 'CARD_OPENING_BALANCE') {
    return {
      backgroundColor: 'color-mix(in srgb, #6941c6 12%, var(--orbe-surface))',
      color: '#6941c6',
    }
  }
  return { backgroundColor: 'var(--orbe-bg)', color: 'var(--orbe-muted)' }
}

function amountPresentation(operation: Operation, month: string, symbol: CurrencySymbol) {
  const amount = operation.operation_type === 'PURCHASE'
    ? purchaseAllocationForMonth(operation, month) ?? operation.amount
    : operation.amount
  const positive = ['INCOME', 'PURCHASE_REFUND', 'PURCHASE_REVERSAL'].includes(operation.operation_type)
  const negative = ['EXPENSE', 'PURCHASE', 'INVOICE_PAYMENT', 'CARD_OPENING_BALANCE', 'OPENING_BALANCE_RECONSTRUCTION'].includes(operation.operation_type)
  const prefix = positive ? '+ ' : negative ? '− ' : ''
  const color = positive ? 'success.main' : negative ? 'error.main' : 'text.primary'
  return { text: prefix + formatCurrency(amount, symbol), color }
}

function accountLabel(operation: Operation, accounts: Account[]) {
  if (operation.operation_type === 'TRANSFER') {
    const outgoing = operation.transfer_legs?.find((leg) => leg.direction === 'OUT')
    const incoming = operation.transfer_legs?.find((leg) => leg.direction === 'IN')
    const from = outgoing?.account?.name ?? accounts.find((item) => item.id === outgoing?.account_id)?.name
    const to = incoming?.account?.name ?? accounts.find((item) => item.id === incoming?.account_id)?.name
    return from && to ? from + ' → ' + to : 'Transferência entre contas'
  }

  return operation.account?.name
    ?? operation.entries?.find((entry) => entry.account)?.account?.name
    ?? operation.planned_account?.name
    ?? accounts.find((item) => item.id === operation.account_id)?.name
    ?? null
}

function operationSecondary(operation: Operation, month: string, accounts: Account[]) {
  const parts: string[] = []

  if (operation.operation_type === 'TRANSFER') {
    parts.push(accountLabel(operation, accounts) ?? 'Transferência entre contas')
  } else if (operation.operation_type === 'PURCHASE') {
    if (operation.card_name) parts.push(operation.card_name)
    else if (operation.category?.name) parts.push(operation.category.name)

    const installment = purchaseInstallmentLabelForMonth(operation, month)
    if (installment) parts.push(installment)
  } else if (operation.operation_type === 'INVOICE_PAYMENT') {
    if (operation.card_name) parts.push(operation.card_name)
    else if (operation.category?.name) parts.push(operation.category.name)
  } else if (operation.operation_type === 'PURCHASE_REFUND' || operation.operation_type === 'PURCHASE_REVERSAL') {
    if (operation.card_name) parts.push(operation.card_name)
    else if (operation.source?.description) parts.push(operation.source.description)
    else if (operation.category?.name) parts.push(operation.category.name)
  } else {
    if (operation.category?.name) parts.push(operation.category.name)
    if (operation.installment) {
      const count = operation.installment.plan?.installments_count
      parts.push('Prestação ' + operation.installment.sequence + (count ? '/' + count : ''))
    }
    if (operation.recurrence_occurrence) parts.push('Recorrente')
  }

  return parts.join(' · ') || operationNatureLabel(operation)
}

function MovementListItem({
  operation,
  month,
  accounts,
  onOpen,
}: {
  operation: Operation
  month: string
  accounts: Account[]
  onOpen: () => void
}) {
  const { symbol } = useCurrency()
  const amount = amountPresentation(operation, month, symbol)
  const icon = operationIcon(operation)
  const iconTone = operationIconTone(operation)

  return (
    <ListItemButton
      onClick={onOpen}
      aria-label={'Ver detalhes: ' + operationTitle(operation) + ', ' + operationNatureLabel(operation)}
      sx={{
        display: 'grid',
        gridTemplateColumns: '38px minmax(0, 1fr) max-content',
        columnGap: 1.2,
        alignItems: 'center',
        width: '100%',
        px: { xs: 1.5, sm: 2 },
        py: 1.35,
        minWidth: 0,
        borderRadius: 1.5,
      }}
    >
      <Avatar
        variant="rounded"
        sx={{
          width: 38,
          height: 38,
          flex: '0 0 auto',
          bgcolor: iconTone.backgroundColor,
          color: iconTone.color,
          borderRadius: '50%',
        }}
      >
        <AppIcon name={icon} size={18} />
      </Avatar>
      <Box sx={{ minWidth: 0, width: '100%', overflow: 'hidden' }}>
        <Typography
          component="div"
          variant="body2"
          sx={{
            display: 'block',
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            fontWeight: 750,
          }}
        >
          {operationTitle(operation)}
        </Typography>
        <Typography
          component="div"
          variant="caption"
          sx={{
            display: 'block',
            minWidth: 0,
            mt: 0.35,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            color: 'text.secondary',
          }}
        >
          {operationSecondary(operation, month, accounts)}
        </Typography>
      </Box>
      <Stack spacing={0.45} sx={{ minWidth: 'max-content', alignItems: 'flex-end', justifySelf: 'end' }}>
        <Typography
          variant="body2"
          sx={{ fontWeight: 700, color: amount.color, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', letterSpacing: '-.035em' }}
        >
          {amount.text}
        </Typography>
        <Box
          component="span"
          className="movement-status-indicator"
          sx={{
            display: 'inline-flex',
            minWidth: 0,
            maxWidth: '100%',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 0.65,
          }}
        >
          <Box
            component="span"
            aria-hidden="true"
            sx={{
              width: 6,
              height: 6,
              flex: '0 0 6px',
              borderRadius: '50%',
              bgcolor: operationStatusColor(operation),
            }}
          />
          <Typography
            component="span"
            variant="caption"
            sx={{
              color: operationStatusColor(operation),
              fontSize: 11,
              fontWeight: 600,
              lineHeight: 1.2,
              whiteSpace: 'nowrap',
            }}
          >
            {operationStatusLabel(operation)}
          </Typography>
        </Box>
      </Stack>
    </ListItemButton>
  )
}

export function MovementsPage({
  refreshVersion,
  accounts,
  month,
  onMonthChange,
  onViewOperation,
  onHelpClick,
}: Props) {
  const [filter, setFilter] = useState<MovementFilter>('ALL')
  const [filterCounts, setFilterCounts] = useState<Record<MovementFilter, number> | null>(null)
  const [search, setSearch] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [pageSelection, setPageSelection] = useState<{ key: string; page: number }>({ key: '', page: 1 })
  const [reloadVersion, setReloadVersion] = useState(0)
  const [responseState, setResponseState] = useState<{ key: string; data?: OperationPage; error?: string } | null>(null)
  const queryKey = JSON.stringify([month, filter, debouncedSearch])
  const page = pageSelection.key === queryKey ? pageSelection.page : 1
  const requestKey = JSON.stringify([month, page, filter, debouncedSearch, refreshVersion, reloadVersion])
  const pageResult = responseState?.key === requestKey ? responseState.data ?? null : null
  const error = responseState?.key === requestKey ? responseState.error ?? null : null
  const loading = responseState?.key !== requestKey

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => window.clearTimeout(timeout)
  }, [search])

  useEffect(() => {
    const controller = new AbortController()

    void fetchOperationsPage({
      month,
      page,
      perPage: 25,
      state: filter === 'ALL' ? undefined : filter,
      search: debouncedSearch || undefined,
    }, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setResponseState({ key: requestKey, data: result })
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setResponseState({
            key: requestKey,
            error: cause instanceof Error ? cause.message : 'Não foi possível carregar os movimentos.',
          })
        }
      })

    return () => controller.abort()
  }, [month, page, filter, debouncedSearch, refreshVersion, reloadVersion, requestKey])

  useEffect(() => {
    const controller = new AbortController()
    const baseQuery = { month, page: 1, perPage: 1, search: debouncedSearch || undefined }

    void Promise.all([
      fetchOperationsPage(baseQuery, controller.signal),
      fetchOperationsPage({ ...baseQuery, state: 'REALIZED' }, controller.signal),
      fetchOperationsPage({ ...baseQuery, state: 'PENDING' }, controller.signal),
    ])
      .then(([all, realized, pending]) => {
        if (controller.signal.aborted) return
        setFilterCounts({
          ALL: all.meta.total + (all.reconstructed_items?.length ?? 0),
          REALIZED: realized.meta.total,
          PENDING: pending.meta.total,
        })
      })
      .catch(() => {
        if (!controller.signal.aborted) setFilterCounts(null)
      })

    return () => controller.abort()
  }, [month, debouncedSearch, refreshVersion, reloadVersion])

  const operations = useMemo(() => {
    if (!pageResult) return []
    const reconstructed = (page === 1 ? pageResult.reconstructed_items ?? [] : []).map((item) => ({
      ...item,
      operation_type: 'OPENING_BALANCE_RECONSTRUCTION',
    } as unknown as Operation))
    return [...pageResult.items, ...reconstructed].sort((left, right) => {
      const leftDate = (operationDate(left, month) ?? '').slice(0, 10)
      const rightDate = (operationDate(right, month) ?? '').slice(0, 10)
      return rightDate.localeCompare(leftDate) || right.id - left.id
    })
  }, [pageResult, month, page])

  const dayGroups = useMemo(() => groupOperationsByDate(operations, month), [operations, month])

  function toggleSearch() {
    if (searchOpen) {
      setSearch('')
      setDebouncedSearch('')
      setSearchOpen(false)
      return
    }
    setSearchOpen(true)
  }

  const totalPages = Math.max(1, pageResult?.meta.last_page ?? 1)
  const totalItems = (pageResult?.meta.total ?? 0) + (pageResult?.reconstructed_items?.length ?? 0)

  return (
    <Box sx={{ width: '100%', minWidth: 0 }}>
      <Stack
        spacing={2.1}
        sx={{
          width: '100%',
          maxWidth: 1480,
          mx: 'auto',
          px: { xs: 1.5, sm: 2.5, lg: 3 },
          pt: { xs: 2, md: 3 },
          pb: { xs: 'calc(112px + env(safe-area-inset-bottom))', md: 3 },
          minWidth: 0,
        }}
      >
        <Stack spacing={1.5} sx={{ minWidth: 0 }}>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', justifyContent: 'space-between', minWidth: 0 }}>
            <Box sx={{ minWidth: 0 }}>
              <Typography
                component="h1"
                sx={{
                  fontSize: { xs: 30, sm: 32 },
                  fontWeight: 650,
                  letterSpacing: '-.045em',
                  lineHeight: 1.12,
                  color: 'text.primary',
                }}
              >
                Movimentos
              </Typography>
              <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.35, fontSize: 13 }}>
                Receitas e despesas do mês
              </Typography>
            </Box>
            <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', flex: '0 0 auto' }}>
              <IconButton
                aria-label={searchOpen ? 'Fechar pesquisa' : 'Pesquisar movimentos'}
                aria-expanded={searchOpen}
                aria-controls="movements-search-field"
                onClick={toggleSearch}
                sx={{
                  width: 40,
                  height: 40,
                  border: 1,
                  borderColor: searchOpen ? 'primary.main' : 'divider',
                  borderRadius: 2,
                  color: searchOpen ? 'primary.main' : 'text.secondary',
                  bgcolor: searchOpen ? 'action.selected' : 'transparent',
                }}
              >
                <AppIcon name="search" size={19} />
              </IconButton>
              <IconButton
                aria-label="Ajuda sobre Movimentos"
                onClick={onHelpClick}
                sx={{
                  width: 40,
                  height: 40,
                  flex: '0 0 auto',
                  border: 1,
                  borderColor: 'divider',
                  borderRadius: 2,
                  color: 'text.secondary',
                }}
              >
                <AppIcon name="info" size={17} />
              </IconButton>
            </Stack>
          </Stack>

          <Paper
            variant="outlined"
            sx={{
              display: 'grid',
              gridTemplateColumns: '44px minmax(0, 1fr) 44px',
              alignItems: 'center',
              gap: 1,
              width: '100%',
              minWidth: 0,
              p: 0.5,
              borderRadius: 3,
              borderColor: 'divider',
              bgcolor: 'background.paper',
              boxShadow: 'none',
            }}
          >
            <IconButton
              aria-label="Mês anterior"
              onClick={() => onMonthChange(shiftMonth(month, -1))}
              sx={{
                width: 40,
                height: 40,
                border: 1,
                borderColor: 'divider',
                borderRadius: 2,
                color: 'text.primary',
              }}
            >
              <AppIcon name="chevronLeft" />
            </IconButton>
            <Typography
              variant="subtitle1"
              sx={{ minWidth: 0, textAlign: 'center', fontWeight: 650, textTransform: 'capitalize' }}
              aria-live="polite"
            >
              {monthLabel(month)}
            </Typography>
            <IconButton
              aria-label="Mês seguinte"
              onClick={() => onMonthChange(shiftMonth(month, 1))}
              sx={{
                width: 40,
                height: 40,
                border: 1,
                borderColor: 'divider',
                borderRadius: 2,
                color: 'text.primary',
              }}
            >
              <AppIcon name="chevronRight" />
            </IconButton>
          </Paper>

          <Collapse in={searchOpen} timeout={180} unmountOnExit>
            <TextField
              id="movements-search-field"
              size="medium"
              fullWidth
              autoFocus
              placeholder="Pesquisar movimentos"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              slotProps={{
                htmlInput: { 'aria-label': 'Pesquisar movimentos' },
                input: {
                  endAdornment: search ? (
                    <InputAdornment position="end">
                      <Button size="small" onClick={() => { setSearch(''); setDebouncedSearch('') }} aria-label="Limpar pesquisa">
                        Limpar
                      </Button>
                    </InputAdornment>
                  ) : undefined,
                },
              }}
              sx={{
                '& .MuiOutlinedInput-root': {
                  minHeight: 52,
                  borderRadius: 3,
                  bgcolor: 'background.paper',
                  fontSize: 14,
                },
                '& .MuiOutlinedInput-notchedOutline': { borderColor: 'divider' },
              }}
            />
          </Collapse>

          <ToggleButtonGroup
            exclusive
            fullWidth
            value={filter}
            aria-label="Filtrar movimentos"
            onChange={(_, value: MovementFilter | null) => {
              if (value) setFilter(value)
            }}
            sx={{
              display: 'flex',
              width: '100%',
              minWidth: 0,
              p: 0.5,
              gap: 0.5,
              border: 1,
              borderColor: 'divider',
              borderRadius: 3,
              bgcolor: 'action.hover',
              '& .MuiToggleButtonGroup-grouped': {
                flex: '1 1 0',
                minWidth: 0,
                minHeight: 44,
                px: 0.75,
                py: 0.75,
                border: '1px solid transparent !important',
                borderRadius: '10px !important',
                color: 'text.secondary',
                textTransform: 'none',
                '&:not(:first-of-type)': { borderLeft: '1px solid transparent !important' },
                '&:hover': { bgcolor: 'transparent' },
                '&.Mui-selected': {
                  bgcolor: 'background.paper',
                  color: 'text.primary',
                  borderColor: 'divider !important',
                  boxShadow: '0 1px 3px rgba(16, 24, 40, 0.08)',
                  '&:hover': { bgcolor: 'background.paper' },
                },
              },
            }}
          >
            {([
              ['ALL', 'Todos'],
              ['REALIZED', 'Realizados'],
              ['PENDING', 'Pendentes'],
            ] as Array<[MovementFilter, string]>).map(([value, label]) => (
              <ToggleButton key={value} value={value} aria-label={label}>
                <Stack direction="row" spacing={0.7} sx={{ alignItems: 'center', justifyContent: 'center', minWidth: 0 }}>
                  <Typography variant="body2" sx={{ fontSize: { xs: 12, sm: 13 }, fontWeight: filter === value ? 650 : 500, whiteSpace: 'nowrap' }}>
                    {label}
                  </Typography>
                  {filterCounts ? (
                    <Typography component="span" variant="caption" sx={{ color: 'text.secondary', fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                      {filterCounts[value]}
                    </Typography>
                  ) : null}
                </Stack>
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Stack>

        <Paper variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden', minWidth: 0 }}>
          <Stack
            direction="row"
            sx={{
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 1,
              px: { xs: 1.5, sm: 2 },
              py: 1.35,
              borderBottom: 1,
              borderColor: 'divider',
            }}
          >
            <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>Movimentos do período</Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>
              {totalItems} {totalItems === 1 ? 'registo' : 'registos'}
            </Typography>
          </Stack>

          {loading ? (
            <Stack direction="row" spacing={1.2} sx={{ justifyContent: 'center', alignItems: 'center', py: 5 }}>
              <CircularProgress size={20} />
              <Typography variant="body2" color="text.secondary">A carregar movimentos…</Typography>
            </Stack>
          ) : error ? (
            <Alert
              severity="error"
              action={<Button color="inherit" size="small" onClick={() => setReloadVersion((value) => value + 1)}>Tentar novamente</Button>}
              sx={{ m: 2 }}
            >
              Não foi possível carregar os movimentos. {error}
            </Alert>
          ) : operations.length === 0 ? (
            <Box sx={{ py: 6, px: 2, textAlign: 'center' }}>
              <Typography sx={{ fontWeight: 750 }}>Nenhum movimento encontrado</Typography>
              <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>
                Não existem movimentos para este mês e estes critérios.
              </Typography>
            </Box>
          ) : (
            <Box role="list" aria-label="Lista de movimentos">
              {dayGroups.map((group) => (
                <Box component="section" key={group.key} aria-label={group.label}>
                  <Stack
                    direction="row"
                    sx={{
                      px: { xs: 2, sm: 2.5 },
                      py: 0.9,
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      bgcolor: 'action.hover',
                      borderBottom: 1,
                      borderColor: 'divider',
                    }}
                  >
                    <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 750 }}>
                      {group.label}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>
                      {group.operations.length}
                    </Typography>
                  </Stack>
                  <List disablePadding aria-label={`Movimentos de ${group.label}`}>
                    {group.operations.map((operation, index) => (
                      <Box key={(operation.is_opening_balance_reconstruction ? 'reconstruction-' : 'operation-') + operation.id}>
                        <MovementListItem
                          operation={operation}
                          month={month}
                          accounts={accounts}
                          onOpen={() => onViewOperation(operation)}
                        />
                        {index < group.operations.length - 1 ? <Divider sx={{ ml: { xs: 1.5, sm: 2 } }} /> : null}
                      </Box>
                    ))}
                  </List>
                </Box>
              ))}
            </Box>
          )}

          {!loading && !error && totalItems > 0 ? (
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1, px: 2, py: 1.4, borderTop: 1, borderColor: 'divider' }}
            >
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                Página {pageResult?.meta.current_page ?? page} de {totalPages} · 25 movimentos por página
              </Typography>
              <Pagination
                count={totalPages}
                page={page}
                onChange={(_, nextPage) => setPageSelection({ key: queryKey, page: nextPage })}
                size="small"
                color="primary"
                disabled={loading}
                siblingCount={0}
              />
            </Stack>
          ) : null}
        </Paper>
      </Stack>
    </Box>
  )
}
