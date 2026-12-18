import { useMemo, useState, type ReactNode } from 'react'
import {
  Alert, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle,
  Box, Divider, MenuItem, Paper, Stack, TextField, Typography,
} from '@mui/material'

type ActionKey =
  | 'edit' | 'settle' | 'cancel' | 'reverse' | 'view-installments'
  | 'refund' | 'cancel-refund' | 'confirm-transfer' | 'edit-occurrence'
  | 'edit-following' | 'cancel-occurrence' | 'cancel-following' | 'adjust-plan'
  | 'view'

type Props = {
  open: boolean
  viewport: 'mobile' | 'tablet' | 'desktop'
  title: string
  amount: string
  status: string
  operationType: string
  date: string
  account?: string
  category?: string
  card?: string
  invoice?: string
  installment?: string
  hasRecurrence?: boolean
  isReconstructed?: boolean
  onClose: () => void
  onPreviewAction: (message: string) => void
}

const actionTitles: Record<ActionKey, string> = {
  edit: 'Editar movimento',
  settle: 'Liquidar movimento',
  cancel: 'Cancelar movimento',
  reverse: 'Reverter movimento',
  'view-installments': 'Prestações da compra',
  refund: 'Devolver compra',
  'cancel-refund': 'Anular devolução',
  'confirm-transfer': 'Confirmar transferência',
  'edit-occurrence': 'Editar esta ocorrência',
  'edit-following': 'Editar esta e as seguintes',
  'cancel-occurrence': 'Cancelar esta ocorrência',
  'cancel-following': 'Cancelar esta e as seguintes',
  'adjust-plan': 'Ajustar plano de prestações',
  view: 'Detalhes do movimento',
}

function actionSet(type: string, status: string, recurring: boolean, reconstructed: boolean): ActionKey[] {
  if (reconstructed || type.includes('OPENING_BALANCE')) return ['view']
  if (type === 'PURCHASE') return status === 'Realizado'
    ? ['view-installments', 'refund', 'cancel', ...(recurring ? ['edit-occurrence' as const, 'edit-following' as const, 'cancel-occurrence' as const, 'cancel-following' as const] : [])]
    : ['view-installments', 'edit', 'cancel', ...(recurring ? ['edit-occurrence' as const, 'edit-following' as const, 'cancel-occurrence' as const, 'cancel-following' as const] : [])]
  if (type === 'PURCHASE_REFUND') return ['view', ...(status === 'Realizado' ? ['cancel-refund' as const] : [])]
  if (type === 'PURCHASE_REVERSAL') return ['view']
  if (type === 'TRANSFER') return status === 'Pendente'
    ? ['edit', 'confirm-transfer', 'cancel']
    : ['view', 'reverse']
  if (type === 'INSTALLMENT' || type === 'CARD_INSTALLMENT') return status === 'Realizado'
    ? ['view', 'reverse', 'adjust-plan']
    : ['view', 'settle', 'adjust-plan']
  const actions: ActionKey[] = ['view']
  if (status === 'Pendente') actions.unshift('edit', 'settle', 'cancel')
  else if (status === 'Realizado') actions.push('edit', 'reverse')
  else if (status === 'Parcial') actions.push('settle', 'adjust-plan')
  if (recurring) actions.push('edit-occurrence', 'edit-following', 'cancel-occurrence', 'cancel-following')
  return [...new Set(actions)]
}

export function MovementActionPrototypeDialog(props: Props) {
  const {
    open, viewport, title, amount, status, operationType, date, account, category, card,
    invoice, installment, hasRecurrence = false, isReconstructed = false,
    onClose, onPreviewAction,
  } = props
  const actions = useMemo(() => actionSet(operationType, status, hasRecurrence, isReconstructed), [operationType, status, hasRecurrence, isReconstructed])
  const isMobile = viewport === 'mobile'
  const isTablet = viewport === 'tablet'
  const displayDate = (() => { const raw = date.slice(0, 10); const [year, month, day] = raw.split('-').map(Number); return year && month && day ? new Intl.DateTimeFormat('pt-PT', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(year, month - 1, day)) : date || 'Sem data' })()
  const [activeAction, setActiveAction] = useState<ActionKey | null>(null)
  const [description, setDescription] = useState(title)
  const [value, setValue] = useState(amount.replace(/[^0-9,.-]/g, '').replace(',', '.'))
  const [actionDate, setActionDate] = useState(date)
  const [destination, setDestination] = useState(account ?? '')
  const [categoryValue, setCategoryValue] = useState(category ?? '')
  const [installmentPlan, setInstallmentPlan] = useState('KEEP')
  const [notes, setNotes] = useState('')
  const [showValidation, setShowValidation] = useState(false)

  const actionMessage = activeAction ? actionTitles[activeAction] : ''
  const isFormAction = activeAction !== null && !['view', 'view-installments'].includes(activeAction)
  const needsAmount = ['refund', 'adjust-plan'].includes(activeAction ?? '')
  const requiresPositiveAmount = needsAmount || ['edit', 'edit-occurrence', 'edit-following'].includes(activeAction ?? '')
  const isDanger = ['cancel', 'reverse', 'cancel-refund', 'cancel-occurrence', 'cancel-following'].includes(activeAction ?? '')

  function closeAction() {
    setActiveAction(null)
    setShowValidation(false)
  }

  function submitPreview() {
    if (!activeAction) return
    if (requiresPositiveAmount && (!value.trim() || !Number.isFinite(Number(value)) || Number(value) <= 0)) {
      setShowValidation(true)
      return
    }
    onPreviewAction(`${actionTitles[activeAction]} — protótipo visual. Nenhuma alteração foi persistida.`)
    closeAction()
  }

  return <>
    <Dialog
      open={open}
      onClose={onClose}
      disablePortal
      fullWidth
      maxWidth={false}
      aria-labelledby="movement-preview-title"
      sx={{
        position: 'absolute',
        inset: 0,
        '& .MuiDialog-container': {
          alignItems: isMobile ? 'flex-end' : 'center',
          justifyContent: 'center',
          p: isMobile ? 0 : isTablet ? 3 : 4,
        },
        '& .MuiDialog-paper': {
          width: isMobile ? '100%' : isTablet ? 'min(680px, 100%)' : 'min(720px, 100%)',
          maxWidth: 'none',
          maxHeight: isMobile ? 'min(88%, 760px)' : 'min(760px, 100%)',
          minHeight: 0,
          m: 0,
          borderRadius: isMobile ? '24px 24px 0 0' : 3,
          overflow: 'hidden',
          boxShadow: '0 24px 72px rgba(15, 23, 42, .24)',
        },
      }}
    >
      <DialogTitle
        id="movement-preview-title"
        sx={{
          px: { xs: 2.5, sm: 3.5 },
          pt: { xs: 2.5, sm: 3 },
          pb: 2,
          borderBottom: 1,
          borderColor: 'divider',
        }}
      >
        <Stack spacing={0.75}>
          <Stack direction="row" spacing={1} alignItems="center">
            <Chip
              size="small"
              label={operationType.replaceAll('_', ' ')}
              sx={{ maxWidth: '100%', fontWeight: 700, letterSpacing: '.025em' }}
            />
            {hasRecurrence && <Chip size="small" variant="outlined" color="info" label="Recorrente" />}
          </Stack>
          <Typography
            id="movement-preview-title"
            variant={isMobile ? 'h6' : 'h5'}
            sx={{ fontWeight: 750, lineHeight: 1.25, overflowWrap: 'anywhere' }}
          >
            {title}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Detalhes e ações disponíveis
          </Typography>
        </Stack>
      </DialogTitle>

      <DialogContent
        dividers={false}
        sx={{
          px: { xs: 2.5, sm: 3.5 },
          py: { xs: 2.5, sm: 3 },
          overflowY: 'auto',
          overscrollBehavior: 'contain',
          scrollbarWidth: 'thin',
        }}
      >
        <Stack spacing={{ xs: 2.5, sm: 3 }}>
          <Paper
            variant="outlined"
            sx={{
              p: { xs: 2, sm: 2.5 },
              borderRadius: 2.5,
              bgcolor: 'background.default',
              borderColor: 'divider',
            }}
          >
            <Stack
              direction="row"
              alignItems="center"
              justifyContent="space-between"
              flexWrap="wrap"
              useFlexGap
              gap={1.5}
            >
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="overline" color="text.secondary" sx={{ fontWeight: 700, lineHeight: 1.4 }}>
                  Valor do movimento
                </Typography>
                <Typography
                  variant={isMobile ? 'h4' : 'h3'}
                  sx={{ fontWeight: 800, letterSpacing: '-.04em', lineHeight: 1.15, fontVariantNumeric: 'tabular-nums' }}
                >
                  {amount}
                </Typography>
              </Box>
              <Chip
                label={status}
                color={status === 'Pendente' ? 'warning' : status === 'Cancelado' ? 'default' : 'success'}
                variant="outlined"
                sx={{ fontWeight: 700 }}
              />
            </Stack>
          </Paper>

          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(3, minmax(0, 1fr))',
              gap: { xs: 2, sm: 2.5 },
            }}
          >
            <MetadataItem label="Data" value={displayDate} />
            <MetadataItem label="Conta" value={account ?? 'Não identificada'} />
            <MetadataItem label="Categoria" value={category ?? operationType.replaceAll('_', ' ')} />
            {card && <MetadataItem label="Cartão" value={card} />}
            {invoice && <MetadataItem label="Fatura" value={invoice} />}
            {installment && <MetadataItem label="Prestação" value={installment} />}
          </Box>

          {hasRecurrence && (
            <Alert severity="info" variant="outlined">
              Este movimento pertence a uma recorrência. Podes atuar apenas nesta ocorrência ou nesta e nas seguintes.
            </Alert>
          )}
          {isReconstructed && (
            <Alert severity="info" variant="outlined">
              Este registo foi reconstruído a partir de uma prestação ou fatura. As ações de origem são geridas no respetivo cartão.
            </Alert>
          )}

          <Divider />

          <Stack spacing={1.5}>
            <Box>
              <Typography variant="subtitle1" sx={{ fontWeight: 750 }}>Ações disponíveis</Typography>
              <Typography variant="body2" color="text.secondary">
                Seleciona a operação que pretendes realizar.
              </Typography>
            </Box>

            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(2, minmax(0, 1fr))',
                gap: 1,
              }}
            >
              {actions.filter((action) => action !== 'view' && ['settle', 'confirm-transfer', 'refund'].includes(action)).map((action) => (
                <Button
                  key={action}
                  size="medium"
                  fullWidth
                  variant="contained"
                  color="primary"
                  onClick={() => setActiveAction(action)}
                  sx={{ minHeight: 44, gridColumn: actions.filter((item) => item !== 'view' && ['settle', 'confirm-transfer', 'refund'].includes(item)).length === 1 ? '1 / -1' : 'auto' }}
                >
                  {actionTitles[action]}
                </Button>
              ))}
            </Box>

            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(2, minmax(0, 1fr))',
                gap: 1,
              }}
            >
              {actions.filter((action) => action !== 'view' && !['settle', 'confirm-transfer', 'refund'].includes(action) && !['cancel', 'reverse', 'cancel-refund', 'cancel-occurrence', 'cancel-following'].includes(action)).map((action) => (
                <Button key={action} size="medium" fullWidth variant="outlined" onClick={() => setActiveAction(action)} sx={{ minHeight: 42 }}>
                  {actionTitles[action]}
                </Button>
              ))}
            </Box>

            {actions.some((action) => ['cancel', 'reverse', 'cancel-refund', 'cancel-occurrence', 'cancel-following'].includes(action)) && (
              <Box sx={{ pt: 0.5 }}>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.75, fontWeight: 700 }}>
                  AÇÕES DE RISCO
                </Typography>
                <Box sx={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(2, minmax(0, 1fr))', gap: 1 }}>
                  {actions.filter((action) => ['cancel', 'reverse', 'cancel-refund', 'cancel-occurrence', 'cancel-following'].includes(action)).map((action) => (
                    <Button key={action} size="medium" fullWidth color="error" variant="text" onClick={() => setActiveAction(action)} sx={{ minHeight: 40 }}>
                      {actionTitles[action]}
                    </Button>
                  ))}
                </Box>
              </Box>
            )}

            {actions.length === 1 && actions[0] === 'view' && (
              <Alert severity="info" variant="outlined">
                Este registo é apenas consultivo. Não existem ações de alteração disponíveis para este tipo de movimento.
              </Alert>
            )}
          </Stack>

          {activeAction && (
            <PaperLike>
              <Stack spacing={1.5}>
                <Typography variant="subtitle1" sx={{ fontWeight: 750 }}>{actionMessage}</Typography>
                {activeAction === 'view-installments' ? <>
                  <Alert severity="info" variant="outlined">Pré-visualização do plano de prestações. Os valores abaixo são demonstrativos.</Alert>
                  <Typography variant="body2">Plano: {installment ?? 'Plano da compra'} · Cartão: {card ?? 'Cartão associado'} · Fatura: {invoice ?? 'Fatura associada'}</Typography>
                  {Array.from({ length: 4 }, (_, index) => (
                    <Stack key={index} direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', py: 1, borderBottom: 1, borderColor: 'divider' }}>
                      <Typography variant="body2">Prestação {index + 1}/4</Typography>
                      <Stack sx={{ alignItems: 'flex-end' }}>
                        <Typography variant="body2" sx={{ fontWeight: 650 }}>{amount}</Typography>
                        <Typography variant="caption" color="text.secondary">{index === 0 ? 'Realizada' : 'Pendente'}</Typography>
                      </Stack>
                    </Stack>
                  ))}
                  <Button variant="outlined" onClick={() => setActiveAction('adjust-plan')}>Ajustar plano de prestações</Button>
                </> : isFormAction ? <>
                  {['edit', 'edit-occurrence', 'edit-following'].includes(activeAction) && <>
                    <TextField label="Descrição" value={description} onChange={(event) => setDescription(event.target.value)} fullWidth size="small" />
                    <TextField label="Valor" value={value} onChange={(event) => setValue(event.target.value)} fullWidth size="small" />
                    <TextField label="Categoria" value={categoryValue} onChange={(event) => setCategoryValue(event.target.value)} fullWidth size="small" />
                    <TextField label="Conta associada" value={destination} onChange={(event) => setDestination(event.target.value)} fullWidth size="small" />
                    <TextField label="Data prevista" type="date" value={actionDate} onChange={(event) => setActionDate(event.target.value)} fullWidth size="small" slotProps={{ inputLabel: { shrink: true } }} />
                  </>}
                  {needsAmount && <TextField label={activeAction === 'refund' ? 'Valor a devolver' : 'Valor restante'} value={value} onChange={(event) => setValue(event.target.value)} fullWidth size="small" error={showValidation} helperText={showValidation ? 'Introduza um valor superior a zero.' : ' '} />}
                  {['settle', 'confirm-transfer', 'refund'].includes(activeAction) && <TextField label={activeAction === 'refund' ? 'Destino da devolução (conta ou fatura)' : activeAction === 'confirm-transfer' ? 'Conta de origem → conta de destino' : 'Conta de liquidação'} value={destination} onChange={(event) => setDestination(event.target.value)} fullWidth size="small" />}
                  {['settle', 'confirm-transfer', 'refund'].includes(activeAction) && <TextField label="Data" type="date" value={actionDate} onChange={(event) => setActionDate(event.target.value)} fullWidth size="small" slotProps={{ inputLabel: { shrink: true } }} />}
                  {activeAction === 'refund' && <TextField select label="Tratamento do plano de prestações" value={installmentPlan} onChange={(event) => setInstallmentPlan(event.target.value)} fullWidth size="small"><MenuItem value="KEEP">Manter prestações</MenuItem><MenuItem value="REDUCED">Reduzir prestações restantes</MenuItem><MenuItem value="CANCELLED">Cancelar prestações restantes</MenuItem></TextField>}
                  {activeAction === 'adjust-plan' && <TextField label="Próximo vencimento" type="date" value={actionDate} onChange={(event) => setActionDate(event.target.value)} fullWidth size="small" slotProps={{ inputLabel: { shrink: true } }} />}
                  {activeAction === 'edit-occurrence' && <Alert severity="info" variant="outlined">A alteração será aplicada apenas a esta ocorrência.</Alert>}
                  {activeAction === 'edit-following' && <Alert severity="info" variant="outlined">A alteração será aplicada a esta ocorrência e às seguintes da mesma recorrência.</Alert>}
                  {['cancel', 'reverse', 'cancel-refund', 'cancel-occurrence', 'cancel-following'].includes(activeAction) && <Alert severity="warning" variant="outlined">Esta ação altera o estado financeiro no sistema real. Nesta fase, apenas demonstramos o fluxo e a confirmação.</Alert>}
                  <TextField label="Observações" value={notes} onChange={(event) => setNotes(event.target.value)} fullWidth size="small" multiline minRows={2} />
                </> : null}
              </Stack>
            </PaperLike>
          )}
        </Stack>
      </DialogContent>

      <DialogActions
        sx={{
          px: { xs: 2.5, sm: 3.5 },
          py: 1.5,
          borderTop: 1,
          borderColor: 'divider',
          justifyContent: 'space-between',
          gap: 1,
          '& > :not(style) ~ :not(style)': { ml: 0 },
        }}
      >
        {activeAction ? (
          <>
            <Button color="inherit" onClick={closeAction}>Voltar</Button>
            {isFormAction && <Button variant="contained" color={isDanger ? 'error' : 'primary'} onClick={submitPreview}>Pré-visualizar ação</Button>}
          </>
        ) : (
          <Button color="inherit" onClick={onClose} sx={{ ml: 'auto' }}>Fechar</Button>
        )}
      </DialogActions>
    </Dialog>
  </>
}
}

function MetadataItem({ label, value }: { label: string; value: string }) {
  return <Stack spacing={0.5} sx={{ minWidth: 0 }}>
    <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 650 }}>{label}</Typography>
    <Typography variant="body2" sx={{ fontWeight: 650, lineHeight: 1.4, overflowWrap: 'anywhere' }}>{value}</Typography>
  </Stack>
}

function PaperLike({ children }: { children: ReactNode }) {
  return <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2 }, borderRadius: 2, bgcolor: 'background.default' }}><Stack spacing={1.5}>{children}</Stack></Paper>
}
