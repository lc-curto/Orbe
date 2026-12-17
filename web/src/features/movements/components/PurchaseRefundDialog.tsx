import { useEffect, useRef, useState } from 'react'
import { Button, MenuItem, TextField } from '@mui/material'
import { ApiError } from '../../../api/client'
import { fetchInvoices, type PurchaseRefundInput } from '../../../api/finance'
import type { Account, CardInvoice, Operation } from '../../../api/types'
import { ResponsiveFormContainer } from './MovementForm'
import { useCurrency } from '../../currency/useCurrency'
import { formatCurrency } from '../../currency/formatCurrency'
import type { CurrencySymbol } from '../../currency/types'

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

function toCents(value: string | number): number {
  const normalized = String(value).trim().replace(',', '.')
  if (!/^\d+(?:\.\d{1,4})?$/.test(normalized)) return 0
  const [whole, fraction = ''] = normalized.split('.')
  const tenThousandths = Number(whole) * 10000 + Number(fraction.padEnd(4, '0'))
  return Math.floor((tenThousandths + 50) / 100)
}

function toSignedCents(value: string | number): number {
  const normalized = String(value).trim().replace(',', '.')
  const negative = normalized.startsWith('-')
  const absolute = negative ? normalized.slice(1) : normalized
  return (negative ? -1 : 1) * toCents(absolute)
}

type InstallmentReduction = {
  allocationId: number
  purchaseOriginalCents: number
  originalCents: number
  previousDiscountCents: number
  discountCents: number
  newCents: number
}

function activeAllocationAdjustment(allocation: NonNullable<Operation['purchase_allocations']>[number]) {
  const activeItems = (allocation.plan_adjustment_items ?? []).filter((item) => item.adjustment?.refund?.state === 'REALIZED')
  return {
    previousDiscountCents: activeItems.reduce((total, item) => total + toCents(item.difference_amount), 0),
    cancelled: activeItems.some((item) => item.cancelled),
  }
}

function distributeRefundAcrossInstallments(
  allocations: Operation['purchase_allocations'],
  refundCents: number,
): InstallmentReduction[] {
  const items = (allocations ?? []).map((allocation) => ({
    allocationId: allocation.id,
    purchaseOriginalCents: toCents(allocation.amount),
    originalCents: Math.max(0, toCents(allocation.amount) - activeAllocationAdjustment(allocation).previousDiscountCents),
    previousDiscountCents: activeAllocationAdjustment(allocation).previousDiscountCents,
    discountCents: 0,
  }))
  if (refundCents <= 0 || items.length === 0 || refundCents > items.reduce((sum, item) => sum + item.originalCents, 0)) return []

  let remaining = refundCents
  let active = items.map((_, index) => index)
  while (remaining > 0 && active.length > 0) {
    const base = Math.floor(remaining / active.length)
    const extra = remaining % active.length
    let distributed = 0
    const nextActive: number[] = []
    active.forEach((index, position) => {
      const item = items[index]
      const requested = base + (position < extra ? 1 : 0)
      const available = item.originalCents - item.discountCents
      const applied = Math.min(requested, available)
      item.discountCents += applied
      distributed += applied
      if (item.discountCents < item.originalCents) nextActive.push(index)
    })
    if (distributed === 0) break
    remaining -= distributed
    active = nextActive
  }

  if (remaining > 0) return []
  return items.map((item) => ({ ...item, newCents: item.originalCents - item.discountCents }))
}

function euro(valueInCents: number, symbol: CurrencySymbol): string {
  return formatCurrency((valueInCents / 100).toFixed(2), symbol)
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
  const { symbol } = useCurrency()
  const alreadyRefundedCents = toCents(purchase.refunded_amount ?? 0)
  const purchaseCents = toCents(purchase.amount)
  const remainingCents = Math.max(0, purchaseCents - alreadyRefundedCents)
  const [amount, setAmount] = useState((remainingCents / 100).toFixed(2))
  const [destinationType, setDestinationType] = useState<'INVOICE' | 'ACCOUNT'>('INVOICE')
  const [destinationId, setDestinationId] = useState('')
  const [refundedAt, setRefundedAt] = useState(localToday())
  const [installmentPlanAction, setInstallmentPlanAction] = useState<'KEEP' | 'REDUCED' | 'CANCELLED'>('KEEP')
  const [step, setStep] = useState<'FORM' | 'REVIEW'>('FORM')
  const [showDistributionDetails, setShowDistributionDetails] = useState(false)
  const [invoices, setInvoices] = useState<CardInvoice[]>([])
  const [loadingInvoices, setLoadingInvoices] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const idempotencyKey = useRef<string | null>(null)
  const suggestedInvoiceId = String(suggestInvoice(invoices, refundedAt)?.id ?? '')
  const activeAccounts = accounts.filter((account) => account.status === 'ACTIVE')
  const resolvedDestinationId = destinationId || (destinationType === 'INVOICE' ? suggestedInvoiceId : activeAccounts.length === 1 ? String(activeAccounts[0].id) : '')
  const destinationOptions = destinationType === 'ACCOUNT'
    ? activeAccounts.map((account) => ({ id: account.id, label: account.name }))
    : invoices.map((invoice) => ({ id: invoice.id, label: invoiceLabel(invoice) }))
  const selectedDestination = destinationOptions.find((option) => String(option.id) === resolvedDestinationId)
  const selectedInvoice = destinationType === 'INVOICE' ? invoices.find((invoice) => String(invoice.id) === resolvedDestinationId) : undefined
  const invoiceOpenBeforeCents = selectedInvoice ? toSignedCents(selectedInvoice.summary.open_amount) : 0
  const invoiceOpenAfterCents = invoiceOpenBeforeCents - (installmentPlanAction === 'KEEP' ? toCents(amount) : 0)
  const refundCents = toCents(amount)
  const refundedAfterThisCents = alreadyRefundedCents + refundCents
  const netPurchaseCostCents = Math.max(0, purchaseCents - refundedAfterThisCents)
  const hasMultipleInstallments = Number(purchase.installments_count ?? purchase.purchase_allocations?.length ?? 1) > 1
  const allFutureAllocations = [...(purchase.purchase_allocations ?? [])]
    .filter((allocation) => allocation.invoice && allocation.invoice.period_end.slice(0, 10) >= refundedAt)
    .sort((left, right) => (left.invoice?.period_end ?? '').localeCompare(right.invoice?.period_end ?? ''))
  const futureAllocations = allFutureAllocations.filter((allocation) => {
    const adjustment = activeAllocationAdjustment(allocation)
    return allocation.refund_adjustable !== false
      && !adjustment.cancelled
      && toCents(allocation.amount) > adjustment.previousDiscountCents
  })
  const reducedAllocations = distributeRefundAcrossInstallments(futureAllocations, refundCents)
  let cancellationRemainder = refundCents
  const cancelledAllocations: Array<InstallmentReduction & { cancelled: boolean; invoiceLabel: string }> = []
  for (const allocation of futureAllocations) {
    if (cancellationRemainder <= 0) break
    const availableCents = Math.max(0, toCents(allocation.amount) - activeAllocationAdjustment(allocation).previousDiscountCents)
    const discountCents = Math.min(cancellationRemainder, availableCents)
    if (discountCents <= 0) continue
    const newCents = availableCents - discountCents
    cancelledAllocations.push({
      allocationId: allocation.id,
      purchaseOriginalCents: toCents(allocation.amount),
      originalCents: availableCents,
      previousDiscountCents: activeAllocationAdjustment(allocation).previousDiscountCents,
      discountCents,
      newCents,
      cancelled: newCents === 0,
      invoiceLabel: allocation.invoice ? invoiceLabel(allocation.invoice) : 'Prestação futura',
    })
    cancellationRemainder -= discountCents
  }
  const distributionItems = installmentPlanAction === 'CANCELLED' ? cancelledAllocations : reducedAllocations
  const expectedPlanAdjustmentCents = installmentPlanAction === 'REDUCED'
    ? reducedAllocations.reduce((total, allocation) => total + allocation.discountCents, 0)
    : installmentPlanAction === 'CANCELLED'
      ? cancelledAllocations.reduce((total, allocation) => total + allocation.discountCents, 0)
      : 0
  const validPlanAmount = installmentPlanAction === 'KEEP'
    || (distributionItems.length > 0 && expectedPlanAdjustmentCents === refundCents)
  const validAmount = /^\d+(?:\.\d{1,2})?$/.test(amount)
    && refundCents > 0
    && refundCents <= remainingCents
  const validDestination = Boolean(resolvedDestinationId)
  const validDate = Boolean(refundedAt) && refundedAt <= localToday()
  const canContinue = validAmount && validDestination && validDate && validPlanAmount
    && !(destinationType === 'INVOICE' && loadingInvoices)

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

  function continueToReview() {
    if (!canContinue) {
      setErrorMessage('Verifique o valor, o destino e a data. O Orbe calcula automaticamente o ajuste das prestações.')
      return
    }
    setErrorMessage(null)
    setStep('REVIEW')
  }

  async function confirmRefund() {
    if (submitting || !canContinue || step !== 'REVIEW') return
    setSubmitting(true)
    setErrorMessage(null)
    idempotencyKey.current ??= createIdempotencyKey()
    try {
      const input: PurchaseRefundInput = {
        amount,
        destination_type: destinationType,
        destination_id: Number(resolvedDestinationId),
        refunded_at: refundedAt,
        idempotency_key: idempotencyKey.current,
        installment_plan_action: installmentPlanAction,
      }
      await onConfirm(purchase.id, input)
      idempotencyKey.current = null
      onClose()
    } catch (error) {
      setErrorMessage(refundErrorMessage(error))
      setStep('FORM')
    } finally {
      setSubmitting(false)
    }
  }

  const destinationLabel = selectedDestination?.label ?? 'Destino selecionado'
  const refundDateLabel = refundedAt
    ? new Intl.DateTimeFormat('pt-PT', { dateStyle: 'long' }).format(new Date(`${refundedAt}T00:00:00`))
    : '—'

  return <ResponsiveFormContainer
    open={open}
    title={step === 'FORM' ? 'Devolver compra' : 'Rever devolução'}
    description={step === 'FORM'
      ? 'Registe apenas o valor que já recebeu do comerciante.'
      : 'Confirme o destino do dinheiro e o efeito nas prestações antes de concluir.'}
    onClose={() => { if (!submitting) onClose() }}
    submitting={submitting}
  >
    <div className="purchase-cancellation-dialog-content">
      {step === 'FORM' ? <>
        <div className="purchase-cancellation-note" role="note">
          Compra original: {euro(purchaseCents, symbol)}. Valor já devolvido: {euro(alreadyRefundedCents, symbol)}. Ainda disponível: {euro(remainingCents, symbol)}.
        </div>
        <div className="orbe-field"><label htmlFor="purchase-refund-amount">Valor a devolver (€)</label>
          <TextField id="purchase-refund-amount" className="orbe-input" type="number" size="small" fullWidth label="Valor a devolver (€)" slotProps={{ htmlInput: { min: 0.01, max: (remainingCents / 100).toFixed(2), step: 0.01 } }} value={amount} onChange={(event) => { setAmount(event.target.value); resetIdempotency() }} required />
        </div>
        <div className="orbe-field"><label htmlFor="purchase-refund-destination-type">Onde recebeu a devolução?</label>
          <TextField select id="purchase-refund-destination-type" className="orbe-input" size="small" fullWidth label="Onde recebeu a devolução?" value={destinationType} onChange={(event) => { setDestinationType(event.target.value as 'INVOICE' | 'ACCOUNT'); setDestinationId(''); resetIdempotency() }}>
            <MenuItem value="INVOICE">Crédito na fatura do cartão</MenuItem>
            <MenuItem value="ACCOUNT">Dinheiro numa conta</MenuItem>
          </TextField>
        </div>
        <div className="orbe-field"><label htmlFor="purchase-refund-destination">{destinationType === 'INVOICE' ? (installmentPlanAction === 'KEEP' ? 'Fatura que recebeu o crédito' : 'Fatura de referência do cartão') : 'Conta que recebeu o dinheiro'}</label>
          <TextField select id="purchase-refund-destination" className="orbe-input" size="small" fullWidth label={destinationType === 'INVOICE' ? (installmentPlanAction === 'KEEP' ? 'Fatura que recebeu o crédito' : 'Fatura de referência do cartão') : 'Conta que recebeu o dinheiro'} value={resolvedDestinationId} onChange={(event) => { setDestinationId(event.target.value); resetIdempotency() }} required>
            <MenuItem value="">{destinationType === 'INVOICE' && loadingInvoices ? 'A carregar faturas…' : 'Selecionar destino'}</MenuItem>
            {destinationOptions.map((option) => <MenuItem key={option.id} value={option.id}>{option.label}</MenuItem>)}
          </TextField>
        </div>
        {destinationType === 'INVOICE' && !loadingInvoices && invoices.length === 0 ? <p className="purchase-cancellation-note">Não foi encontrada uma fatura deste cartão. Atualize os dados ou registe o crédito na conta, caso o dinheiro já tenha sido recebido.</p> : null}
        <div className="orbe-field"><label htmlFor="purchase-refund-date">Data em que recebeu</label>
          <TextField id="purchase-refund-date" className="orbe-input" type="date" size="small" fullWidth label="Data em que recebeu" slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: localToday() } }} value={refundedAt} onChange={(event) => { setRefundedAt(event.target.value); setDestinationId(''); resetIdempotency() }} required />
        </div>
        {hasMultipleInstallments ? <div className="orbe-field"><label htmlFor="purchase-refund-plan">O que aconteceu às prestações futuras?</label>
          <TextField select id="purchase-refund-plan" className="orbe-input" size="small" fullWidth label="O que aconteceu às prestações futuras?" value={installmentPlanAction} onChange={(event) => { setInstallmentPlanAction(event.target.value as 'KEEP' | 'REDUCED' | 'CANCELLED'); resetIdempotency() }}>
            <MenuItem value="KEEP">Continuaram iguais</MenuItem>
            <MenuItem value="REDUCED">Foram reduzidas</MenuItem>
            <MenuItem value="CANCELLED">Foram canceladas</MenuItem>
          </TextField>
        </div> : null}
        {installmentPlanAction !== 'KEEP' ? <section className="purchase-refund-distribution" aria-label="Ajuste automático das prestações">
          <h3>Impacto nas prestações</h3>
          <div className="purchase-refund-distribution-summary">
            <div><span>Prestações elegíveis</span><strong>{futureAllocations.length}</strong></div>
            <div><span>Esta devolução</span><strong>{euro(expectedPlanAdjustmentCents, symbol)}</strong></div>
          </div>
          {distributionItems.length > 0 && expectedPlanAdjustmentCents === refundCents ? <>
            <div className="purchase-refund-distribution-preview">
              {distributionItems.slice(0, 3).map((allocation) => {
                const source = futureAllocations.find((item) => item.id === allocation.allocationId)
                return <div className="purchase-refund-distribution-row" key={allocation.allocationId}>
                  <span>{source?.invoice ? invoiceLabel(source.invoice) : 'Prestação futura'}</span>
                  <span>{euro(allocation.originalCents, symbol)} → <strong>{euro(allocation.newCents, symbol)}</strong></span>
                </div>
              })}
            </div>
            {distributionItems.length > 3 ? <Button type="button" className="purchase-refund-distribution-toggle" aria-expanded={showDistributionDetails} onClick={() => setShowDistributionDetails((shown) => !shown)}>
              {showDistributionDetails ? 'Ocultar detalhes' : `Ver todas as ${distributionItems.length} prestações`}
            </Button> : null}
            {showDistributionDetails && distributionItems.length > 3 ? <div className="purchase-refund-distribution-details">
              {distributionItems.slice(3).map((allocation) => {
                const source = futureAllocations.find((item) => item.id === allocation.allocationId)
                return <div className="purchase-refund-distribution-row" key={allocation.allocationId}>
                  <span>{source?.invoice ? invoiceLabel(source.invoice) : 'Prestação futura'}</span>
                  <span>{euro(allocation.originalCents, symbol)} → <strong>{euro(allocation.newCents, symbol)}</strong></span>
                </div>
              })}
            </div> : null}
          </> : <p className="purchase-cancellation-error" role="alert">Não existem prestações futuras elegíveis suficientes para aplicar esta devolução.</p>}
        </section> : null}
        {installmentPlanAction !== 'KEEP' && futureAllocations.length === 0 ? <p className="purchase-cancellation-error" role="alert">Não existem prestações futuras no plano para ajustar nesta data.</p> : null}
        {errorMessage ? <p className="purchase-cancellation-error" role="alert">{errorMessage}</p> : null}
        <div className="orbe-form-actions purchase-cancellation-actions">
          <Button type="button" className="orbe-button orbe-button-secondary" onClick={onClose} disabled={submitting}>Cancelar</Button>
          <Button type="button" className="orbe-button orbe-button-primary" onClick={continueToReview} disabled={!canContinue || submitting}>Rever devolução</Button>
        </div>
      </> : <>
        <section className="purchase-refund-review" aria-label="Resumo da devolução">
          <div className="purchase-refund-review-total">
            <span>Valor a devolver</span>
            <strong>{euro(refundCents, symbol)}</strong>
          </div>
          <div className="purchase-refund-review-grid">
            <div><span>Compra original</span><strong>{euro(purchaseCents, symbol)}</strong></div>
            <div><span>Devoluções anteriores</span><strong>{euro(alreadyRefundedCents, symbol)}</strong></div>
            <div><span>Esta devolução</span><strong>{euro(refundCents, symbol)}</strong></div>
          </div>
          <div className="purchase-refund-review-section">
            <h3>Destino do valor</h3>
            <strong>{destinationType === 'INVOICE' ? 'Crédito na fatura do cartão' : 'Dinheiro numa conta'}</strong>
            <span>{destinationLabel} · {refundDateLabel}</span>
            {destinationType === 'INVOICE' && installmentPlanAction === 'KEEP' && selectedInvoice
              ? <div className="purchase-refund-review-invoice-balance"><span>Valor em aberto da fatura</span><strong>{euro(invoiceOpenBeforeCents, symbol)} <span aria-hidden="true">→</span> {euro(invoiceOpenAfterCents, symbol)}</strong></div>
              : null}
          </div>
          <div className="purchase-refund-review-section">
            <h3>Impacto nas prestações</h3>
            {installmentPlanAction === 'KEEP'
              ? <strong>Plano mantido</strong>
              : <>
                <strong>{distributionItems.length} prestação(ões) ajustada(s)</strong>
                <ul>{distributionItems.slice(0, 3).map((allocation) => {
                  const source = futureAllocations.find((item) => item.id === allocation.allocationId)
                  return <li key={allocation.allocationId}>{source?.invoice ? invoiceLabel(source.invoice) : 'Prestação'}: {euro(allocation.originalCents, symbol)} → {euro(allocation.newCents, symbol)}</li>
                })}</ul>
                <div className="purchase-refund-review-adjustment"><span>Redução total</span><strong>{euro(expectedPlanAdjustmentCents, symbol)}</strong></div>
              </>}
          </div>
          <div className="purchase-refund-review-net">
            <span>Custo líquido da compra após a devolução</span>
            <strong>{euro(netPurchaseCostCents, symbol)}</strong>
          </div>
        </section>
        {errorMessage ? <p className="purchase-cancellation-error" role="alert">{errorMessage}</p> : null}
        <div className="orbe-form-actions purchase-cancellation-actions">
          <Button type="button" className="orbe-button orbe-button-secondary" onClick={() => setStep('FORM')} disabled={submitting}>Voltar e corrigir</Button>
          <Button type="button" className="orbe-button orbe-button-primary" onClick={() => void confirmRefund()} disabled={submitting}>{submitting ? 'A registar…' : 'Confirmar devolução'}</Button>
        </div>
      </>}
    </div>
  </ResponsiveFormContainer>
}
