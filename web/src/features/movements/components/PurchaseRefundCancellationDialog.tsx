import { useState } from 'react'
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography } from '@mui/material'
import { ApiError } from '../../../api/client'

function cancellationErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 422) return error.message || 'Esta devolução já foi utilizada ou não pode ser anulada neste estado.'
  if (error instanceof ApiError && error.status === 403) return 'Não tem autorização para anular esta devolução.'
  if (error instanceof ApiError && error.status === 404) return 'A devolução não foi encontrada. Atualize os dados e tente novamente.'
  return error instanceof Error ? error.message : 'Não foi possível anular esta devolução. Tente novamente.'
}

export function PurchaseRefundCancellationDialog({ open, onClose, onConfirm }: {
  open: boolean
  onClose: () => void
  onConfirm: () => Promise<void>
}) {
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  async function confirmCancellation() {
    if (submitting) return
    setSubmitting(true)
    setErrorMessage(null)
    try {
      await onConfirm()
      onClose()
    } catch (error) {
      setErrorMessage(cancellationErrorMessage(error))
    } finally {
      setSubmitting(false)
    }
  }

  return <Dialog open={open} onClose={() => { if (!submitting) onClose() }} fullWidth maxWidth="xs">
    <DialogTitle>Anular devolução?</DialogTitle>
    <DialogContent dividers>
      <Stack spacing={2}>
        <Typography>O valor devolvido deixará de abater a fatura ou de aumentar o saldo da conta.</Typography>
        <Alert severity="warning">Esta ação só é permitida enquanto o crédito não tiver sido utilizado e as prestações afetadas não tiverem sido pagas.</Alert>
        {errorMessage ? <Alert severity="error" role="alert">{errorMessage}</Alert> : null}
      </Stack>
    </DialogContent>
    <DialogActions sx={{ px: 3, py: 2 }}>
      <Button color="inherit" variant="outlined" onClick={onClose} disabled={submitting}>Voltar</Button>
      <Button color="error" variant="contained" onClick={() => void confirmCancellation()} disabled={submitting}>
        {submitting ? 'A anular…' : 'Confirmar anulação'}
      </Button>
    </DialogActions>
  </Dialog>
}
