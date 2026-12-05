import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../../../api/client'
import { fetchInvoices, type PurchaseRefundInput } from '../../../api/finance'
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
}: {
  open: boolean
  purchase: Operation
  cardId: number | null
  accounts: Account[]
  onClose: () => void
  onConfirm: (purchaseId: number, input: PurchaseRefundInput) => Promise<void>
}) {
  const remaining = Math.max(0, Number(purchase.amount) - Number(purchase.refunded_amount ?? 0))
  const [amount, setAmount] = useState(remaining.toFixed(2))
  const [destinationType, setDestinationType] = useState<'INVOICE' | 'ACCOUNT'>('INVOICE')
  const [destinationId, setDestinationId] = useState('')
  const [refundedAt, setRefundedAt] = useState(localToday())
  const [installmentPlanAction, setInstallmentPlanAction] = useState<'KEEP' | 'REDUCED' | 'CANCELLED'>('KEEP')
  const [newInstallmentAmount, setNewInstallmentAmount] = useState('')
  const [cancelledInstallmentsCount, setCancelledInstallmentsCount] = useState('1')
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
    const validPlanAmount = installmentPlanAction !== 'REDUCED' || (/^\d+(?:\.\d{1,2})?$/.test(newInstallmentAmount) && Number(newInstallmentAmount) > 0)
    const validCancelledCount = installmentPlanAction !== 'CANCELLED' || (Number.isInteger(Number(cancelledInstallmentsCount)) && Number(cancelledInstallmentsCount) > 0)
    if (!/^\d+(?:\.\d{1,2})?$/.test(amount) || !Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > remaining || !resolvedDestinationId || !refundedAt || refundedAt > localToday() || !validPlanAmount || !validCancelledCount) {
      setErrorMessage('Introduza um valor válido e confirme os dados do devolução.')
      return
    }
    setSubmitting(true)
    setErrorMessage(null)
    idempotencyKey.current ??= createIdempotencyKey()
    try {
      const input: PurchaseRefundInput = { amount, destination_type: destinationType, destination_id: Number(resolvedDestinationId), refunded_at: refundedAt, idempotency_key: idempotencyKey.current, installment_plan_action: installmentPlanAction, ...(installmentPlanAction === 'REDUCED' ? { new_installment_amount: newInstallmentAmount } : {}), ...(installmentPlanAction === 'CANCELLED' ? { cancelled_installments_count: Number(cancelledInstallmentsCount) } : {}) }
      await onConfirm(purchase.id, input)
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
    description="Registe apenas o valor que já recebeu do comerciante."
    onClose={() => { if (!submitting) onClose() }}
    submitting={submitting}
  >
    <div className="purchase-cancellation-dialog-content">
      <div className="purchase-cancellation-note" role="note">Compra original: {Number(purchase.amount).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' })}. Valor ainda disponível para devolver: {remaining.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' })}.</div>
      <div className="orbe-field"><label htmlFor="purchase-refund-amount">Valor a devolver (€)</label>
        <input id="purchase-refund-amount" className="orbe-input" type="number" min="0.01" max={remaining} step="0.01" value={amount} onChange={(event) => { setAmount(event.target.value); resetIdempotency() }} required />
      </div>
      <div className="orbe-field"><label htmlFor="purchase-refund-destination-type">Onde recebeu a devolução?</label>
        <select id="purchase-refund-destination-type" className="orbe-input" value={destinationType} onChange={(event) => { setDestinationType(event.target.value as 'INVOICE' | 'ACCOUNT'); setDestinationId(''); resetIdempotency() }}>
          <option value="INVOICE">Crédito na fatura do cartão</option>
          <option value="ACCOUNT">Dinheiro numa conta</option>
        </select>
      </div>
      <div className="orbe-field"><label htmlFor="purchase-refund-destination">{destinationType === 'INVOICE' ? (installmentPlanAction === 'KEEP' ? 'Fatura que recebeu o crédito' : 'Fatura de referência do cartão') : 'Conta que recebeu o dinheiro'}</label>
        <select id="purchase-refund-destination" className="orbe-input" value={resolvedDestinationId} onChange={(event) => { setDestinationId(event.target.value); resetIdempotency() }} required>
          <option value="">{destinationType === 'INVOICE' && loadingInvoices ? 'A carregar faturas…' : 'Selecionar destino'}</option>
          {destinationOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
      </div>
      {destinationType === 'INVOICE' && !loadingInvoices && invoices.length === 0 ? <p className="purchase-cancellation-note">Não foi encontrada uma fatura deste cartão. Atualize os dados ou registe o crédito na conta, caso o dinheiro já tenha sido recebido.</p> : null}
      <div className="orbe-field"><label htmlFor="purchase-refund-date">Data em que recebeu</label>
        <input id="purchase-refund-date" className="orbe-input" type="date" max={localToday()} value={refundedAt} onChange={(event) => { setRefundedAt(event.target.value); setDestinationId(''); resetIdempotency() }} required />
      </div>
      <div className="orbe-field"><label htmlFor="purchase-refund-plan">O que aconteceu às prestações futuras?</label>
        <select id="purchase-refund-plan" className="orbe-input" value={installmentPlanAction} onChange={(event) => { setInstallmentPlanAction(event.target.value as 'KEEP' | 'REDUCED' | 'CANCELLED'); resetIdempotency() }}>
          <option value="KEEP">Continuaram iguais</option>
          <option value="REDUCED">Foram reduzidas</option>
          <option value="CANCELLED">Foram canceladas</option>
        </select>
      </div>
      {installmentPlanAction === 'REDUCED' ? <div className="orbe-field"><label htmlFor="purchase-refund-new-installment">Novo valor de cada prestação (€)</label><input id="purchase-refund-new-installment" className="orbe-input" type="number" min="0.01" step="0.01" value={newInstallmentAmount} onChange={(event) => { setNewInstallmentAmount(event.target.value); resetIdempotency() }} required /></div> : null}
      {installmentPlanAction === 'CANCELLED' ? <div className="orbe-field"><label htmlFor="purchase-refund-cancel-count">Quantidade de prestações canceladas</label><input id="purchase-refund-cancel-count" className="orbe-input" type="number" min="1" step="1" value={cancelledInstallmentsCount} onChange={(event) => { setCancelledInstallmentsCount(event.target.value); resetIdempotency() }} required /></div> : null}
      <div className="purchase-cancellation-note" role="status">Devolução de {Number(amount || 0).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' })} para {destinationOptions.find((option) => String(option.id) === resolvedDestinationId)?.label ?? 'o destino selecionado'}. {destinationType === 'INVOICE' ? (installmentPlanAction === 'KEEP' ? 'O crédito será aplicado à fatura selecionada.' : 'A redução será refletida nas faturas das prestações afetadas.') : 'O saldo da conta aumentará.'}</div>
      {errorMessage ? <p className="purchase-cancellation-error" role="alert">{errorMessage}</p> : null}
      <div className="orbe-form-actions purchase-cancellation-actions">
        <button type="button" className="orbe-button orbe-button-secondary" onClick={onClose} disabled={submitting}>Voltar</button>
        <button type="button" className="orbe-button orbe-button-primary" onClick={() => void submitRefund()} disabled={submitting || remaining <= 0 || (destinationType === 'INVOICE' && loadingInvoices)}>
          {submitting ? 'A registar…' : 'Confirmar devolução'}
        </button>
      </div>
    </div>
  </ResponsiveFormContainer>
}
