import { useEffect, useState } from 'react'
import { ApiError } from '../../../api/client'
import { fetchInvoices, type PurchaseRefundConfirmationInput } from '../../../api/finance'
import type { Account, CardInvoice, Operation } from '../../../api/types'
import { ResponsiveFormContainer } from './MovementForm'

function todayLocal(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function suggestInvoice(invoices: CardInvoice[], date: string): CardInvoice | undefined {
  const ordered = [...invoices].sort((left, right) => left.period_end.localeCompare(right.period_end))
  return ordered.find((invoice) => invoice.period_start.slice(0, 10) <= date && invoice.period_end.slice(0, 10) >= date)
    ?? ordered.find((invoice) => invoice.period_start.slice(0, 10) > date)
    ?? ordered[ordered.length - 1]
}

function invoiceLabel(invoice: CardInvoice): string {
  const date = new Date(`${invoice.period_end.slice(0, 10)}T00:00:00`)
  const period = Number.isNaN(date.getTime()) ? invoice.period_end : new Intl.DateTimeFormat('pt-PT', { month: 'long', year: 'numeric' }).format(date)
  return `${invoice.card?.name ?? 'Cartão'} · ${period}`
}

export function PendingPurchaseRefundDialog({
  open,
  refund,
  cardId,
  accounts,
  onClose,
  onConfirm,
  onCancel,
}: {
  open: boolean
  refund: Operation
  cardId: number | null
  accounts: Account[]
  onClose: () => void
  onConfirm: (refundId: number, input: PurchaseRefundConfirmationInput) => Promise<void>
  onCancel: (refundId: number) => Promise<void>
}) {
  const [destinationType, setDestinationType] = useState<'INVOICE' | 'ACCOUNT'>('INVOICE')
  const [destinationId, setDestinationId] = useState('')
  const [refundedAt, setRefundedAt] = useState(todayLocal())
  const [invoices, setInvoices] = useState<CardInvoice[]>([])
  const [loadingInvoices, setLoadingInvoices] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [cancelConfirm, setCancelConfirm] = useState(false)
  const activeAccounts = accounts.filter((account) => account.status === 'ACTIVE')
  const matchingInvoices = invoices.filter((invoice) => cardId !== null && invoice.card_id === cardId)
  const suggestedInvoiceId = String(suggestInvoice(matchingInvoices, refundedAt)?.id ?? '')
  const resolvedDestinationId = destinationId || (destinationType === 'INVOICE' ? suggestedInvoiceId : activeAccounts.length === 1 ? String(activeAccounts[0].id) : '')

  useEffect(() => {
    let active = true
    void fetchInvoices()
      .then((items) => { if (active) setInvoices(items) })
      .catch(() => { if (active) setInvoices([]) })
      .finally(() => { if (active) setLoadingInvoices(false) })
    return () => { active = false }
  }, [])

  async function confirmReceived() {
    if (submitting || !resolvedDestinationId || !refundedAt || refundedAt > todayLocal()) {
      setErrorMessage('Selecione o destino real e a data em que recebeu o reembolso.')
      return
    }
    setSubmitting(true)
    setErrorMessage(null)
    try {
      await onConfirm(refund.id, { destination_type: destinationType, destination_id: Number(resolvedDestinationId), refunded_at: refundedAt })
      onClose()
    } catch (error) {
      setErrorMessage(error instanceof ApiError && error.status === 422
        ? 'Não foi possível confirmar. Verifique o destino e o estado atual do reembolso.'
        : error instanceof Error ? error.message : 'Não foi possível confirmar o reembolso.')
    } finally {
      setSubmitting(false)
    }
  }

  async function cancelPending() {
    if (submitting || !cancelConfirm) { setCancelConfirm(true); return }
    setSubmitting(true)
    setErrorMessage(null)
    try {
      await onCancel(refund.id)
      onClose()
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Não foi possível cancelar a pendência.')
    } finally {
      setSubmitting(false)
    }
  }

  const options = destinationType === 'ACCOUNT'
    ? activeAccounts.map((account) => ({ id: account.id, label: account.name }))
    : matchingInvoices.map((invoice) => ({ id: invoice.id, label: invoiceLabel(invoice) }))

  return <ResponsiveFormContainer open={open} title="Confirmar devolução" description="Só confirme depois de receber o dinheiro ou o crédito. Até confirmar, os saldos não mudam." onClose={() => { if (!submitting) onClose() }} submitting={submitting}>
    <div className="purchase-cancellation-dialog-content">
      <p className="purchase-cancellation-note">Ainda por receber: {Number(refund.amount).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' })}</p>
      <div className="orbe-field"><label htmlFor="pending-refund-destination-type">Como recebeu a devolução?</label>
        <select id="pending-refund-destination-type" className="orbe-input" value={destinationType} onChange={(event) => { setDestinationType(event.target.value as 'INVOICE' | 'ACCOUNT'); setDestinationId('') }}>
          <option value="INVOICE">Crédito na fatura do cartão</option>
          <option value="ACCOUNT">Dinheiro numa conta</option>
        </select>
      </div>
      <div className="orbe-field"><label htmlFor="pending-refund-destination">{destinationType === 'INVOICE' ? 'Fatura que recebeu o crédito' : 'Conta que recebeu o dinheiro'}</label>
        <select id="pending-refund-destination" className="orbe-input" value={resolvedDestinationId} onChange={(event) => setDestinationId(event.target.value)} required>
          <option value="">{destinationType === 'INVOICE' && loadingInvoices ? 'A carregar faturas…' : 'Selecionar destino'}</option>
          {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
      </div>
      <div className="orbe-field"><label htmlFor="pending-refund-effective-date">Quando recebeu</label>
        <input id="pending-refund-effective-date" className="orbe-input" type="date" max={todayLocal()} value={refundedAt} onChange={(event) => { setRefundedAt(event.target.value); setDestinationId('') }} required />
      </div>
      {destinationType === 'INVOICE' && !loadingInvoices && matchingInvoices.length === 0 ? <p className="purchase-cancellation-note">Não há fatura disponível deste cartão. Se o crédito foi recebido na conta, selecione essa opção.</p> : null}
      {cancelConfirm ? <p className="purchase-cancellation-note" role="status">A devolução pendente será anulada e o valor ficará novamente disponível para registar outra devolução. Os saldos não serão alterados.</p> : null}
      {errorMessage ? <p className="purchase-cancellation-error" role="alert">{errorMessage}</p> : null}
      <div className="orbe-form-actions purchase-cancellation-actions">
        <button type="button" className="orbe-button orbe-button-secondary" onClick={onClose} disabled={submitting}>Voltar</button>
        <button type="button" className="orbe-button orbe-button-secondary" onClick={() => void cancelPending()} disabled={submitting}>{cancelConfirm ? 'Sim, anular devolução' : 'Anular devolução pendente'}</button>
        <button type="button" className="orbe-button orbe-button-primary" onClick={() => void confirmReceived()} disabled={submitting || (destinationType === 'INVOICE' && loadingInvoices)}>{submitting ? 'A confirmar…' : 'Confirmar devolução recebida'}</button>
      </div>
    </div>
  </ResponsiveFormContainer>
}
