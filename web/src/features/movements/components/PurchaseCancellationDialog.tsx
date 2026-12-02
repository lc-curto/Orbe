import { useRef, useState } from 'react'
import { ApiError } from '../../../api/client'
import { ResponsiveFormContainer } from './MovementForm'
import './purchase-cancellation.css'

function createIdempotencyKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function cancellationErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 422) {
      return 'Esta compra não pode ser cancelada. Confirme se as faturas continuam abertas e se não existem pagamentos associados.'
    }
    if (error.status === 403) return 'Não tem autorização para cancelar esta compra.'
    if (error.status === 404) return 'A compra não foi encontrada. Atualize os movimentos e tente novamente.'
    return 'Não foi possível cancelar a compra. Tente novamente.'
  }
  return error instanceof Error ? error.message : 'Não foi possível cancelar a compra. Tente novamente.'
}

export function PurchaseCancellationDialog({
  open,
  purchaseId,
  onClose,
  onConfirm,
}: {
  open: boolean
  purchaseId: number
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

  return <ResponsiveFormContainer
    open={open}
    title="Cancelar compra?"
    description="Confirme o cancelamento integral desta compra."
    onClose={() => { if (!submitting) onClose() }}
    submitting={submitting}
  >
    <div className="purchase-cancellation-dialog-content">
      <p>Esta ação cancela a compra integralmente e aplica créditos às faturas correspondentes.</p>
      <p>A compra original permanece no histórico. Não será realizado reembolso para a conta bancária.</p>
      <p className="purchase-cancellation-note">O Orbe valida se as faturas ainda estão abertas e se não existem pagamentos associados.</p>
      {errorMessage ? <p className="purchase-cancellation-error" role="alert">{errorMessage}</p> : null}
      <div className="orbe-form-actions purchase-cancellation-actions">
        <button type="button" className="orbe-button orbe-button-secondary" onClick={onClose} disabled={submitting}>Voltar</button>
        <button type="button" className="orbe-button orbe-button-danger" onClick={() => void confirmCancellation()} disabled={submitting}>
          {submitting ? 'A cancelar…' : 'Confirmar cancelamento'}
        </button>
      </div>
    </div>
  </ResponsiveFormContainer>
}
