import { useState } from 'react'
import { Button } from '@mui/material'
import { ApiError } from '../../../api/client'
import { ResponsiveFormContainer } from './MovementForm'
import './purchase-cancellation.css'

function cancellationErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 422) {
    return error.message || 'Esta devolução já foi utilizada ou não pode ser anulada neste estado.'
  }
  if (error instanceof ApiError && error.status === 403) return 'Não tem autorização para anular esta devolução.'
  if (error instanceof ApiError && error.status === 404) return 'A devolução não foi encontrada. Atualize os dados e tente novamente.'
  return error instanceof Error ? error.message : 'Não foi possível anular a devolução. Tente novamente.'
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

  return <ResponsiveFormContainer
    open={open}
    title="Anular devolução?"
    description="O crédito será desfeito e a compra original será mantida."
    onClose={() => { if (!submitting) onClose() }}
    submitting={submitting}
  >
    <div className="purchase-cancellation-dialog-content">
      <p>O valor devolvido deixará de abater a fatura ou de aumentar o saldo da conta.</p>
      <p className="purchase-cancellation-note">Esta ação só é permitida enquanto o crédito não tiver sido utilizado e as prestações afetadas não tiverem sido pagas.</p>
      {errorMessage ? <p className="purchase-cancellation-error" role="alert">{errorMessage}</p> : null}
      <div className="orbe-form-actions purchase-cancellation-actions">
        <Button type="button" className="orbe-button orbe-button-secondary" onClick={onClose} disabled={submitting}>Voltar</Button>
        <Button type="button" className="orbe-button orbe-button-danger" onClick={() => void confirmCancellation()} disabled={submitting}>
          {submitting ? 'A anular…' : 'Confirmar anulação'}
        </Button>
      </div>
    </div>
  </ResponsiveFormContainer>
}
