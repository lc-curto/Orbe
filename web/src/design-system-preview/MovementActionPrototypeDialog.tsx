import { useMemo, useState, type ReactNode } from 'react'
import {
  Alert, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle,
  Box, Divider, IconButton, Menu, MenuItem, Paper, Stack, TextField, Typography,
} from '@mui/material'
import { MovementDetailsContent } from '../design-system'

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
    ? ['view-installments', 'refund', 'cancel']
    : ['view-installments', 'view']
  if (type === 'PURCHASE_REFUND') return ['view']
  if (type === 'PURCHASE_REVERSAL') return ['view']
  if (type === 'TRANSFER') return status === 'Realizado'
    ? ['view', 'cancel']
    : ['view']
  if (type === 'INSTALLMENT' || type === 'CARD_INSTALLMENT') return status === 'Realizado'
    ? ['view', 'reverse', 'adjust-plan']
    : ['view', 'settle', 'adjust-plan']

  if (type !== 'INCOME' && type !== 'EXPENSE') return ['view']

  const actions: ActionKey[] = status === 'Pendente'
    ? ['view', 'edit', 'settle']
    : status === 'Realizado'
      ? ['view', 'edit']
      : status === 'Parcial'
        ? ['view', 'settle', 'adjust-plan']
        : ['view']

  if (recurring && status === 'Pendente') {
    actions.push('edit-occurrence', 'edit-following', 'cancel-occurrence', 'cancel-following')
  }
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
  const [moreActionsAnchor, setMoreActionsAnchor] = useState<HTMLElement | null>(null)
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
    setMoreActionsAnchor(null)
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
      fullScreen={isMobile}
      maxWidth={false}
      aria-labelledby="movement-preview-title"
      sx={{
        position: 'absolute',
        inset: 0,
        '& .MuiDialog-container': {
          alignItems: 'center',
          justifyContent: 'center',
          p: isMobile ? 0 : isTablet ? 3 : 4,
        },
        '& .MuiDialog-paper': {
          width: isMobile ? '100%' : isTablet ? 'min(680px, 100%)' : 'min(720px, 100%)',
          maxWidth: 'none',
          height: isMobile ? '100%' : 'auto',
          maxHeight: isMobile ? '100%' : 'min(760px, 100%)',
          minHeight: 0,
          m: 0,
          borderRadius: isMobile ? 0 : 3,
          overflow: 'hidden',
          boxShadow: '0 24px 72px rgba(15, 23, 42, .24)',
        },
      }}
    >
      <DialogTitle
        id="movement-preview-title"
        sx={{ px: { xs: 2.5, sm: 3.5 }, pt: { xs: 2.5, sm: 3 }, pb: 2.25, borderBottom: 1, borderColor: 'divider', bgcolor: 'background.paper' }}
      >
        <Stack spacing={1.25}>
          <Typography variant="overline" color="text.secondary" sx={{ fontWeight: 800, letterSpacing: '.12em', lineHeight: 1 }}>DETALHES DO MOVIMENTO</Typography>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
            <Chip size="small" label={operationType === 'INCOME' ? 'Receita' : operationType === 'EXPENSE' ? 'Despesa' : operationType === 'TRANSFER' ? 'Transferência' : operationType === 'PURCHASE' ? 'Compra no cartão' : operationType.replaceAll('_', ' ').toLowerCase()} sx={{ maxWidth: '100%', fontWeight: 750 }} />
            {hasRecurrence && <Chip size="small" variant="outlined" color="info" label="Recorrente" />}
          </Stack>
          <Typography variant={isMobile ? 'h6' : 'h5'} sx={{ fontWeight: 780, lineHeight: 1.18, letterSpacing: '-.025em', overflowWrap: 'anywhere' }}>{title}</Typography>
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
          <MovementDetailsContent
            amount={amount}
            status={status}
            date={displayDate}
            statusColor={status === 'Pendente' ? 'warning' : status === 'Cancelado' ? 'default' : status === 'Parcial' ? 'info' : 'success'}
            compact={isMobile || isTablet}
            details={[
              { label: 'Conta', value: account ?? 'Não identificada' },
              { label: 'Categoria', value: category ?? operationType.replaceAll('_', ' ') },
              ...(card ? [{ label: 'Cartão', value: card }] : []),
              ...(invoice ? [{ label: 'Fatura', value: invoice }] : []),
              ...(installment ? [{ label: 'Prestação', value: installment }] : []),
            ]}
          />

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

          {(() => {
            const primary = actions.find((action) => ['settle', 'confirm-transfer', 'refund'].includes(action))
            const edit = actions.find((action) => action === 'edit')
            const more = actions.filter((action) => action !== 'view' && action !== primary && action !== edit)
            return <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 }, borderRadius: 3, borderColor: 'divider', bgcolor: 'background.paper' }}>
              <Stack spacing={1.5}>
                <Box>
                  <Typography variant="overline" color="text.secondary" sx={{ fontWeight: 800, letterSpacing: '.1em', lineHeight: 1 }}>PRÓXIMA AÇÃO</Typography>
                  <Typography variant="subtitle1" sx={{ fontWeight: 760, mt: .5 }}>{primary ? actionTitles[primary] : 'Gerir movimento'}</Typography>
                  <Typography variant="body2" color="text.secondary">{primary ? 'A operação está disponível para este movimento.' : 'Consulta ou altera os dados disponíveis.'}</Typography>
                </Box>
                {primary && <Button fullWidth variant="contained" onClick={() => setActiveAction(primary)} sx={{ minHeight: 48, borderRadius: 2, fontWeight: 750, textTransform: 'none', boxShadow: 'none', '&:hover': { boxShadow: 'none' } }}>{actionTitles[primary]}</Button>}
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                  {edit && <Button fullWidth variant="outlined" onClick={() => setActiveAction(edit)} sx={{ minHeight: 44, borderRadius: 2, fontWeight: 700, textTransform: 'none' }}>Editar movimento</Button>}
                  {more.length > 0 && <IconButton aria-label="Mais ações do movimento" aria-haspopup="menu" aria-expanded={Boolean(moreActionsAnchor)} onClick={(event) => setMoreActionsAnchor(event.currentTarget)} sx={{ width: 44, height: 44, border: 1, borderColor: 'divider', borderRadius: 2, flexShrink: 0 }}><Typography component="span" sx={{ fontSize: 24, lineHeight: 1 }}>⋯</Typography></IconButton>}
                  <Menu anchorEl={moreActionsAnchor} open={Boolean(moreActionsAnchor)} onClose={() => setMoreActionsAnchor(null)} anchorOrigin={{ vertical: 'top', horizontal: 'right' }} transformOrigin={{ vertical: 'bottom', horizontal: 'right' }} slotProps={{ paper: { sx: { minWidth: 230, borderRadius: 2 } } }}>
                    {more.map((action) => { const danger = ['cancel', 'reverse', 'cancel-refund', 'cancel-occurrence', 'cancel-following'].includes(action); return <MenuItem key={action} onClick={() => { setMoreActionsAnchor(null); setActiveAction(action) }} sx={{ minHeight: 44, color: danger ? 'error.main' : 'text.primary', fontWeight: 600 }}>{actionTitles[action]}</MenuItem> })}
                  </Menu>
                </Stack>
                {actions.length === 1 && actions[0] === 'view' && <Alert severity="info" variant="outlined">Este registo é apenas consultivo. Não existem ações de alteração disponíveis para este tipo de movimento.</Alert>}
              </Stack>
            </Paper>
          })()}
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


function PaperLike({ children }: { children: ReactNode }) {
  return <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2 }, borderRadius: 2, bgcolor: 'background.default' }}><Stack spacing={1.5}>{children}</Stack></Paper>
}
