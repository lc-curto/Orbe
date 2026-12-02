import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../../../api/client'
import { fetchInvoices, type PendingPurchaseRefundInput, type PurchaseRefundInput } from '../../../api/finance'
import type { Account, CardInvoice, Operation } from '../../../api/types'
import { ResponsiveFormContainer } from './MovementForm'

function createIdempotencyKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function localToday(): string {
  const today = new Date()
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
}

function invoiceLabel(invoice: CardInvoice): string {
  const period = new Date(`${invoice.period_end.slice(0, 10)}T00:00:00`)
  const month = Number.isNaN(period.getTime())
    ? invoice.period_end
    : new Intl.DateTimeFormat('pt-PT', { month: 'long', year: 'numeric' }).format(period)
  return `${invoice.card?.name ?? 'Cartão'} · ${month}`
}

function suggestInvoice(invoices: CardInvoice[], date: string): CardInvoice | undefined {
  const ordered = [...invoices].sort((left, right) => left.period_end.localeCompare(right.period_end))
  return ordered.find((invoice) => invoice.period_start.slice(0, 10) <= date && invoice.period_end.slice(0, 10) >= date)
    ?? ordered.find((invoice) => invoice.period_start.slice(0, 10) > date)
    ?? ordered[ordered.length - 1]
}

function refundErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 422) {
    return 'Não foi possível registar a devolução. Confirme o valor ainda devolvível, a data e o destino do crédito.'
  }
  if (error instanceof ApiError && error.status === 403) return 'Não tem autorização para devolver esta compra.'
  if (error instanceof ApiError && error.status === 404) return 'A compra ou o destino não foi encontrado. Atualize os dados e tente novamente.'
  return error instanceof Error ? error.message : 'Não foi possível registar a devolução. Tente novamente.'
}

export function PurchaseRefundDialog({
  open,
  purchase,
  cardId,
  accounts,
  onClose,
  onConfirm,
  onCreatePending,
}: {
  open: boolean
  purchase: Operation
  cardId: number | null
  accounts: Account[]
  onClose: () => void
  onConfirm: (purchaseId: number, input: PurchaseRefundInput) => Promise<void>
  onCreatePending: (purchaseId: number, input: PendingPurchaseRefundInput) => Promise<void>
}) {
  const pendingAmount = Number(purchase.pending_refund_amount ?? 0)
  const remaining = Math.max(0, Number(purchase.amount) - Number(purchase.refunded_amount ?? 0) - pendingAmount)
  const [amount, setAmount] = useState(remaining.toFixed(2))
  const [refundStatus, setRefundStatus] = useState<'RECEIVED' | 'PENDING'>('RECEIVED')
  const [expectedAt, setExpectedAt] = useState('')
  const [destinationType, setDestinationType] = useState<'INVOICE' | 'ACCOUNT'>('INVOICE')
  const [destinationId, setDestinationId] = useState('')
  const [refundedAt, setRefundedAt] = useState(localToday())
  const [invoices, setInvoices] = useState<CardInvoice[]>([])
  const [loadingInvoices, setLoadingInvoices] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const idempotencyKey = useRef<string | null>(null)
  const suggestedInvoiceId = String(suggestInvoice(invoices, refundedAt)?.id ?? '')
  const activeAccounts = accounts.filter((account) => account.status === 'ACTIVE')
  const resolvedDestinationId = destinationId || (destinationType === 'INVOICE' ? suggestedInvoiceId : activeAccounts.length === 1 ? String(activeAccounts[0].id) : '')

  useEffect(() => {
    let active = true
    void fetchInvoices()
      .then((items) => { if (active) setInvoices(items.filter((invoice) => cardId !== null && invoice.card_id === cardId)) })
      .catch(() => { if (active) setInvoices([]) })
      .finally(() => { if (active) setLoadingInvoices(false) })
    return () => { active = false }
  }, [cardId])

  function resetIdempotency() {
    idempotencyKey.current = null
    setErrorMessage(null)
  }

  async function submitRefund() {
    if (submitting || remaining <= 0) return
    const numericAmount = Number(amount)
    if (!/^\d+(?:\.\d{1,2})?$/.test(amount) || !Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > remaining || (refundStatus === 'RECEIVED' && (!resolvedDestinationId || !refundedAt || refundedAt > localToday())) || (refundStatus === 'PENDING' && expectedAt !== '' && expectedAt < localToday())) {
      setErrorMessage('Introduza um valor válido e confirme os dados do reembolso.')
      return
    }
    setSubmitting(true)
    setErrorMessage(null)
    idempotencyKey.current ??= createIdempotencyKey()
    try {
      if (refundStatus === 'PENDING') {
        const input: PendingPurchaseRefundInput = { amount, expected_at: expectedAt || null, idempotency_key: idempotencyKey.current }
        await onCreatePending(purchase.id, input)
      } else {
        const input: PurchaseRefundInput = { amount, destination_type: destinationType, destination_id: Number(resolvedDestinationId), refunded_at: refundedAt, idempotency_key: idempotencyKey.current }
        await onConfirm(purchase.id, input)
      }
      idempotencyKey.current = null
      onClose()
    } catch (error) {
      setErrorMessage(refundErrorMessage(error))
    } finally {
      setSubmitting(false)
    }
  }

  const destinationOptions = destinationType === 'ACCOUNT'
    ? activeAccounts.map((account) => ({ id: account.id, label: account.name }))
    : invoices.map((invoice) => ({ id: invoice.id, label: invoiceLabel(invoice) }))

  return <ResponsiveFormContainer
    open={open}
    title="Devolver compra"
    description="Indique o valor devolvido e se já o recebeu. Se ainda estiver à espera, registe a devolução como pendente."
    onClose={() => { if (!submitting) onClose() }}
    submitting={submitting}
  >
    <div className="purchase-cancellation-dialog-content">
      <div className="purchase-cancellation-note" role="note">Compra original: {Number(purchase.amount).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' })}. Valor ainda disponível para devolver: {remaining.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' })}.</div>
      <div className="orbe-field"><label htmlFor="purchase-refund-amount">Valor a devolver (€)</label>
        <input id="purchase-refund-amount" className="orbe-input" type="number" min="0.01" max={remaining} step="0.01" value={amount} onChange={(event) => { setAmount(event.target.value); resetIdempotency() }} required />
      </div>
      <div className="orbe-field"><label htmlFor="purchase-refund-status">Já recebeu a devolução?</label>
        <select id="purchase-refund-status" className="orbe-input" value={refundStatus} onChange={(event) => { setRefundStatus(event.target.value as 'RECEIVED' | 'PENDING'); resetIdempotency() }}>
          <option value="RECEIVED">Sim, já recebi</option>
          <option value="PENDING">Ainda estou à espera</option>
        </select>
      </div>
      {refundStatus === 'PENDING' ? <div className="orbe-field"><label htmlFor="purchase-refund-expected-date">Quando espera receber? (opcional)</label>
        <input id="purchase-refund-expected-date" className="orbe-input" type="date" min={localToday()} value={expectedAt} onChange={(event) => { setExpectedAt(event.target.value); resetIdempotency() }} />
      </div> : null}
      {refundStatus === 'RECEIVED' ? <>
      <div className="orbe-field"><label htmlFor="purchase-refund-destination-type">Onde recebeu a devolução?</label>
        <select id="purchase-refund-destination-type" className="orbe-input" value={destinationType} onChange={(event) => { setDestinationType(event.target.value as 'INVOICE' | 'ACCOUNT'); setDestinationId(''); resetIdempotency() }}>
          <option value="INVOICE">Crédito na fatura do cartão</option>
          <option value="ACCOUNT">Dinheiro numa conta</option>
        </select>
      </div>
      <div className="orbe-field"><label htmlFor="purchase-refund-destination">{destinationType === 'INVOICE' ? 'Fatura que recebeu o crédito' : 'Conta que recebeu o dinheiro'}</label>
        <select id="purchase-refund-destination" className="orbe-input" value={resolvedDestinationId} onChange={(event) => { setDestinationId(event.target.value); resetIdempotency() }} required>
          <option value="">{destinationType === 'INVOICE' && loadingInvoices ? 'A carregar faturas…' : 'Selecionar destino'}</option>
          {destinationOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
      </div>
      {destinationType === 'INVOICE' && !loadingInvoices && invoices.length === 0 ? <p className="purchase-cancellation-note">Não foi encontrada uma fatura deste cartão. Atualize os dados ou registe o crédito na conta, caso o dinheiro já tenha sido recebido.</p> : null}
      <div className="orbe-field"><label htmlFor="purchase-refund-date">Data em que recebeu</label>
        <input id="purchase-refund-date" className="orbe-input" type="date" max={localToday()} value={refundedAt} onChange={(event) => { setRefundedAt(event.target.value); setDestinationId(''); resetIdempotency() }} required />
      </div>
      </> : null}
      <p className="purchase-cancellation-note">{pendingAmount > 0 ? `Já existem ${pendingAmount.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' })} pendentes de confirmação. ` : ''}Se ainda não recebeu, registe como pendente. Os saldos só mudam quando confirmar a devolução recebida.</p>
      {errorMessage ? <p className="purchase-cancellation-error" role="alert">{errorMessage}</p> : null}
      <div className="orbe-form-actions purchase-cancellation-actions">
        <button type="button" className="orbe-button orbe-button-secondary" onClick={onClose} disabled={submitting}>Voltar</button>
        <button type="button" className="orbe-button orbe-button-primary" onClick={() => void submitRefund()} disabled={submitting || remaining <= 0 || (refundStatus === 'RECEIVED' && destinationType === 'INVOICE' && loadingInvoices)}>
          {submitting ? 'A registar…' : refundStatus === 'PENDING' ? 'Registar devolução pendente' : 'Registar devolução'}
        </button>
      </div>
    </div>
  </ResponsiveFormContainer>
}
