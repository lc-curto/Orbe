import { useRef, useState } from 'react'
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography } from '@mui/material'
import { ApiError } from '../../../api/client'
import type { Operation } from '../../../api/types'
import { movementName } from '../utils'

function createIdempotencyKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function cancellationErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 422) return 'Esta compra não pode ser cancelada. Confirme se as faturas continuam abertas e se não existem pagamentos associados.'
    if (error.status === 403) return 'Não tem autorização para cancelar esta compra.'
    if (error.status === 404) return 'A compra não foi encontrada. Atualize os movimentos e tente novamente.'
    return 'Não foi possível cancelar a compra. Tente novamente.'
  }
  return error instanceof Error ? error.message : 'Não foi possível cancelar a compra. Tente novamente.'
}

export function PurchaseCancellationDialog({ open, purchaseId, purchase, onClose, onConfirm }: {
  open: boolean
  purchaseId: number
  purchase?: Operation
  onClose: () => void
  onConfirm: (purchaseId: number, idempotencyKey: string) => Promise<void>
}) {
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const idempotencyKey = useRef<string | null>(null)

  async function confirmCancellation() {
    if (submitting) return
    setSubmitting(true)
    setErrorMessage(null)
    idempotencyKey.current ??= createIdempotencyKey()
    try {
      await onConfirm(purchaseId, idempotencyKey.current)
      idempotencyKey.current = null
      onClose()
    } catch (error) {
      setErrorMessage(cancellationErrorMessage(error))
    } finally {
      setSubmitting(false)
    }
  }

  return <Dialog open={open} onClose={() => { if (!submitting) onClose() }} fullWidth maxWidth="xs">
    <DialogTitle>Anular compra?</DialogTitle>
    <DialogContent dividers>
      <Stack spacing={2}>
        <Typography color="text.secondary" variant="body2">
          {purchase ? `${movementName(purchase) || 'Compra no cartão'} · ${Number(purchase.amount).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' })}` : 'Compra no cartão'}
        </Typography>
        <Typography>A compra e as prestações elegíveis serão retiradas das faturas. Não será criada uma entrada na conta.</Typography>
        <Alert severity="warning">Só anule se a compra foi cancelada pelo comerciante e ainda não houve pagamento. Se recebeu dinheiro ou crédito, escolha <strong>Devolver compra</strong>.</Alert>
        {errorMessage ? <Alert severity="error" role="alert">{errorMessage}</Alert> : null}
      </Stack>
    </DialogContent>
    <DialogActions sx={{ px: 3, py: 2 }}>
      <Button color="inherit" variant="outlined" onClick={onClose} disabled={submitting}>Voltar</Button>
      <Button color="error" variant="contained" onClick={() => void confirmCancellation()} disabled={submitting}>
        {submitting ? 'A cancelar…' : 'Confirmar anulação'}
      </Button>
    </DialogActions>
  </Dialog>
}
