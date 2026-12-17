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
    <Dialog open={open} onClose={onClose} disablePortal fullWidth maxWidth={isMobile ? false : "sm"} aria-labelledby="movement-preview-title" sx={isMobile ? { position: "absolute", inset: 0, alignItems: "flex-end", "& .MuiDialog-container": { alignItems: "flex-end" }, "& .MuiDialog-paper": { width: "100%", maxWidth: "none", maxHeight: "88%", m: 0, borderRadius: "20px 20px 0 0" } } : isTablet ? { position: "absolute", inset: 0, "& .MuiDialog-paper": { width: "min(640px, calc(100% - 48px))", maxHeight: "calc(100% - 48px)", m: 3 } } : { "& .MuiDialog-paper": { maxHeight: "min(760px, calc(100dvh - 64px))" } }} slotProps={{ paper: { sx: { borderRadius: isMobile ? "20px 20px 0 0" : 3 } } }}>
      <DialogTitle id="movement-preview-title" sx={{ px: { xs: 2, sm: 3 }, pt: { xs: 2, sm: 2.5 }, pb: 1 }}>
        <Typography variant="h6" sx={{ fontWeight: 750 }}>{title}</Typography>
        <Typography variant="caption" color="text.secondary">DETALHES DO MOVIMENTO · {operationType.replaceAll('_', ' ')}</Typography>
      </DialogTitle>
      <DialogContent dividers sx={{ px: { xs: 2, sm: 3 }, py: 2 }}>
        <Stack spacing={2}>
          <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ alignItems: { xs: 'stretch', sm: 'center' }, justifyContent: 'space-between', gap: 1, p: { xs: 1.5, sm: 2 }, borderRadius: 2, bgcolor: 'action.hover' }}>
            <Typography variant="h5" sx={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{amount}</Typography>
            <Chip label={status} color={status === 'Pendente' ? 'warning' : status === 'Cancelado' ? 'default' : 'success'} variant="outlined"/>
          </Stack>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} divider={<Divider flexItem orientation={isMobile ? "horizontal" : "vertical"}/>}>
            <BoxLike label="Data" value={displayDate}/>
            <BoxLike label="Conta" value={account ?? 'Não identificada'}/>
            <BoxLike label="Categoria" value={category ?? operationType}/>
          </Stack>
          {(card || invoice || installment) && <Stack spacing={0.5}>
            {card && <Typography variant="body2">Cartão: <strong>{card}</strong></Typography>}
            {invoice && <Typography variant="body2">Fatura: <strong>{invoice}</strong></Typography>}
            {installment && <Typography variant="body2">Prestação: <strong>{installment}</strong></Typography>}
          </Stack>}
          {hasRecurrence && <Alert severity="info">Este movimento pertence a uma recorrência. As opções permitem atuar apenas nesta ocorrência ou nesta e nas seguintes.</Alert>}
          {isReconstructed && <Alert severity="info">Movimento reconstruído a partir de uma prestação/fatura. As ações de origem são geridas no respetivo cartão.</Alert>}
          <Divider/>
          <Typography variant="subtitle2" sx={{ fontWeight: 750 }}>Ações disponíveis</Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(auto-fit, minmax(150px, 1fr))' }, gap: 1 }}>
            {actions.filter((action) => action !== 'view').map((action) => <Button key={action} size="small" fullWidth={isMobile} sx={{ justifyContent: { xs: 'flex-start', sm: 'center' }, minHeight: 44 }} variant={['settle', 'confirm-transfer', 'refund'].includes(action) ? 'contained' : 'outlined'} color={['cancel', 'reverse', 'cancel-refund', 'cancel-occurrence', 'cancel-following'].includes(action) ? 'error' : 'primary'} onClick={() => setActiveAction(action)}>{actionTitles[action]}</Button>)}
          </Box>
          {actions.length === 1 && actions[0] === 'view' && <Alert severity="info">Este registo é apenas consultivo. Não existem ações de alteração disponíveis para este tipo de movimento.</Alert>}
          {activeAction && <PaperLike>
            <Stack spacing={1.5}>
              <Typography variant="subtitle1" sx={{ fontWeight: 750 }}>{actionMessage}</Typography>
              {activeAction === 'view-installments' ? <>
                <Alert severity="info">Pré-visualização do plano de prestações. Os valores abaixo são demonstrativos.</Alert>
                <Typography variant="body2">Plano: {installment ?? 'Plano da compra'} · Cartão: {card ?? 'Cartão associado'} · Fatura: {invoice ?? 'Fatura associada'}</Typography>
                {Array.from({ length: 4 }, (_, index) => <Stack key={index} direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', py: 1, borderBottom: 1, borderColor: 'divider' }}><Typography variant="body2">Prestação {index + 1}/4</Typography><Stack sx={{ alignItems: 'flex-end' }}><Typography variant="body2" sx={{ fontWeight: 650 }}>{amount}</Typography><Typography variant="caption" color="text.secondary">{index === 0 ? 'Realizada' : 'Pendente'}</Typography></Stack></Stack>)}
                <Button variant="outlined" onClick={() => setActiveAction('adjust-plan')}>Ajustar plano de prestações</Button>
              </> : isFormAction ? <>
                {['edit', 'edit-occurrence', 'edit-following'].includes(activeAction) && <>
                  <TextField label="Descrição" value={description} onChange={(event) => setDescription(event.target.value)} fullWidth size="small"/>
                  <TextField label="Valor" value={value} onChange={(event) => setValue(event.target.value)} fullWidth size="small"/>
                  <TextField label="Categoria" value={categoryValue} onChange={(event) => setCategoryValue(event.target.value)} fullWidth size="small"/>
                  <TextField label="Conta associada" value={destination} onChange={(event) => setDestination(event.target.value)} fullWidth size="small"/>
                  <TextField label="Data prevista" type="date" value={actionDate} onChange={(event) => setActionDate(event.target.value)} fullWidth size="small" slotProps={{ inputLabel: { shrink: true } }}/>
                </>}
                {needsAmount && <TextField label={activeAction === 'refund' ? 'Valor a devolver' : activeAction === 'adjust-plan' ? 'Valor restante' : 'Valor'} value={value} onChange={(event) => setValue(event.target.value)} fullWidth size="small" error={showValidation} helperText={showValidation ? 'Introduza um valor superior a zero.' : ' '} />}
                {['settle', 'confirm-transfer', 'refund'].includes(activeAction) && <TextField label={activeAction === 'refund' ? 'Destino da devolução (conta ou fatura)' : activeAction === 'confirm-transfer' ? 'Conta de origem → conta de destino' : 'Conta de liquidação'} value={destination} onChange={(event) => setDestination(event.target.value)} fullWidth size="small"/>}
                {['settle', 'confirm-transfer', 'refund'].includes(activeAction) && <TextField label="Data" type="date" value={actionDate} onChange={(event) => setActionDate(event.target.value)} fullWidth size="small" slotProps={{ inputLabel: { shrink: true } }}/>}
                {activeAction === 'refund' && <TextField select label="Tratamento do plano de prestações" value={installmentPlan} onChange={(event) => setInstallmentPlan(event.target.value)} fullWidth size="small"><MenuItem value="KEEP">Manter prestações</MenuItem><MenuItem value="REDUCED">Reduzir prestações restantes</MenuItem><MenuItem value="CANCELLED">Cancelar prestações restantes</MenuItem></TextField>}
                {activeAction === 'adjust-plan' && <TextField label="Próximo vencimento" type="date" value={actionDate} onChange={(event) => setActionDate(event.target.value)} fullWidth size="small" slotProps={{ inputLabel: { shrink: true } }}/>}
                {activeAction === 'edit-occurrence' && <Alert severity="info">A alteração será aplicada apenas a esta ocorrência.</Alert>}{activeAction === 'edit-following' && <Alert severity="info">A alteração será aplicada a esta ocorrência e às seguintes da mesma recorrência.</Alert>}
                {['cancel', 'reverse', 'cancel-refund', 'cancel-occurrence', 'cancel-following'].includes(activeAction) && <Alert severity="warning">Esta ação altera o estado financeiro no sistema real. Nesta fase, apenas demonstramos o fluxo e a confirmação.</Alert>}
                <TextField label="Observações" value={notes} onChange={(event) => setNotes(event.target.value)} fullWidth size="small" multiline minRows={2}/>
              </> : null}
            </Stack>
          </PaperLike>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 1.5, flexDirection: isMobile ? 'column-reverse' : 'row', alignItems: 'stretch', gap: 1, '& > :not(style) ~ :not(style)': { ml: { xs: 0, sm: 1 } } }}>
        {activeAction ? <><Button color="inherit" fullWidth={isMobile} onClick={closeAction}>Voltar</Button>{isFormAction && <Button fullWidth={isMobile} variant="contained" color={isDanger ? 'error' : 'primary'} onClick={submitPreview}>Pré-visualizar ação</Button>}</> : <Button fullWidth={isMobile} onClick={onClose}>Fechar</Button>}
      </DialogActions>
    </Dialog>
  </>
}

function BoxLike({ label, value }: { label: string; value: string }) {
  return <Stack spacing={0.35} sx={{ flex: 1, minWidth: 0 }}>
    <Typography variant="caption" color="text.secondary">{label}</Typography>
    <Typography variant="body2" sx={{ fontWeight: 650 }}>{value}</Typography>
  </Stack>
}

function PaperLike({ children }: { children: ReactNode }) {
  return <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2 }, borderRadius: 2, bgcolor: 'background.default' }}><Stack spacing={1.5}>{children}</Stack></Paper>
}
