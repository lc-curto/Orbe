import { useEffect, useRef, useState } from 'react'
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
  const [cancelledInstallmentsCount, setCancelledInstallmentsCount] = useState('1')
  const [step, setStep] = useState<'FORM' | 'REVIEW'>('FORM')
  const [showDistributionDetails, setShowDistributionDetails] = useState(false)
  const [distributionPage, setDistributionPage] = useState(0)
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
    return !adjustment.cancelled && toCents(allocation.amount) > adjustment.previousDiscountCents
  })
  const previousDiscountTotalCents = allFutureAllocations.reduce(
    (total, allocation) => total + activeAllocationAdjustment(allocation).previousDiscountCents,
    0,
  )
  const cancelledCount = Number(cancelledInstallmentsCount)
  const cancelledAllocations = [...futureAllocations].reverse().slice(0, Number.isInteger(cancelledCount) && cancelledCount > 0 ? cancelledCount : 0)
  const reducedAllocations = distributeRefundAcrossInstallments(futureAllocations, refundCents)
  const distributionPageSize = 20
  const distributionPageCount = Math.ceil(reducedAllocations.length / distributionPageSize)
  const visibleDistributionItems = reducedAllocations.slice(distributionPage * distributionPageSize, (distributionPage + 1) * distributionPageSize)
  const expectedPlanAdjustmentCents = installmentPlanAction === 'REDUCED'
    ? reducedAllocations.reduce((total, allocation) => total + allocation.discountCents, 0)
    : installmentPlanAction === 'CANCELLED'
      ? cancelledAllocations.reduce((total, allocation) => total + toCents(allocation.amount), 0)
      : 0
  const validPlanAmount = installmentPlanAction !== 'REDUCED'
    || (reducedAllocations.length > 0 && expectedPlanAdjustmentCents === refundCents)
  const validCancelledCount = installmentPlanAction !== 'CANCELLED'
    || (Number.isInteger(cancelledCount)
      && cancelledCount > 0
      && cancelledCount <= futureAllocations.length
      && expectedPlanAdjustmentCents === refundCents)
  const validAmount = /^\d+(?:\.\d{1,2})?$/.test(amount)
    && refundCents > 0
    && refundCents <= remainingCents
  const validDestination = Boolean(resolvedDestinationId)
  const validDate = Boolean(refundedAt) && refundedAt <= localToday()
  const canContinue = validAmount && validDestination && validDate && validPlanAmount && validCancelledCount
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
      setErrorMessage('Verifique o valor, o destino, a data e o efeito escolhido para as prestações.')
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
        ...(installmentPlanAction === 'REDUCED' ? { installment_adjustments: reducedAllocations.map((allocation) => ({ allocation_id: allocation.allocationId, new_amount: (allocation.newCents / 100).toFixed(2) })) } : {}),
        ...(installmentPlanAction === 'CANCELLED' ? { cancelled_installments_count: cancelledCount } : {}),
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
  const actionLabel = installmentPlanAction === 'KEEP'
    ? 'Plano mantido'
    : installmentPlanAction === 'REDUCED'
      ? 'Prestações reduzidas'
      : 'Prestações canceladas'
  const adjustmentIsExact = expectedPlanAdjustmentCents === refundCents
  const previewInstallments = cancelledAllocations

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
          <input id="purchase-refund-amount" className="orbe-input" type="number" min="0.01" max={(remainingCents / 100).toFixed(2)} step="0.01" value={amount} onChange={(event) => { setAmount(event.target.value); setDistributionPage(0); resetIdempotency() }} required />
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
          <input id="purchase-refund-date" className="orbe-input" type="date" max={localToday()} value={refundedAt} onChange={(event) => { setRefundedAt(event.target.value); setDestinationId(''); setDistributionPage(0); resetIdempotency() }} required />
        </div>
        {hasMultipleInstallments ? <div className="orbe-field"><label htmlFor="purchase-refund-plan">O que aconteceu às prestações futuras?</label>
          <select id="purchase-refund-plan" className="orbe-input" value={installmentPlanAction} onChange={(event) => { setInstallmentPlanAction(event.target.value as 'KEEP' | 'REDUCED' | 'CANCELLED'); resetIdempotency() }}>
            <option value="KEEP">Continuaram iguais</option>
            <option value="REDUCED">Foram reduzidas</option>
            <option value="CANCELLED">Foram canceladas</option>
          </select>
        </div> : null}
        {installmentPlanAction === 'REDUCED' ? <section className="purchase-refund-distribution" aria-label="Distribuição automática da devolução">
          <h3>Distribuição da devolução</h3>
          <p>O Orbe distribui os {euro(refundCents, symbol)} pelas prestações futuras elegíveis, considerando os descontos anteriores.</p>
          <div className="purchase-refund-distribution-summary">
            <div><span>Prestações elegíveis</span><strong>{futureAllocations.length}</strong></div>
            <div><span>Descontos anteriores</span><strong>{euro(previousDiscountTotalCents, symbol)}</strong></div>
            <div><span>Esta devolução</span><strong>{euro(expectedPlanAdjustmentCents, symbol)}</strong></div>
          </div>
          {reducedAllocations.length > 0 ? <>
            <div className="purchase-refund-distribution-preview" aria-label="Exemplo da distribuição">
              {reducedAllocations.slice(0, 3).map((allocation) => {
                const source = futureAllocations.find((item) => item.id === allocation.allocationId)
                return <div className="purchase-refund-distribution-row" key={allocation.allocationId}>
                  <span>{source?.invoice ? invoiceLabel(source.invoice) : 'Prestação futura'}</span>
                  <span>{euro(allocation.purchaseOriginalCents, symbol)} <span aria-hidden="true">→</span> <strong>{euro(allocation.newCents, symbol)}</strong></span>
                  <small>{allocation.previousDiscountCents > 0 ? `Descontos anteriores: ${euro(allocation.previousDiscountCents, symbol)} · ` : ''}Esta devolução: {euro(allocation.discountCents, symbol)}</small>
                </div>
              })}
            </div>
            {reducedAllocations.length > 3 ? <button type="button" className="purchase-refund-distribution-toggle" aria-expanded={showDistributionDetails} onClick={() => { setShowDistributionDetails((shown) => !shown); setDistributionPage(0) }}>
              {showDistributionDetails ? 'Ocultar distribuição detalhada' : `Ver as ${reducedAllocations.length} prestações`}
            </button> : null}
            {showDistributionDetails && reducedAllocations.length > 3 ? <div className="purchase-refund-distribution-details">
              {visibleDistributionItems.map((allocation) => {
                const source = futureAllocations.find((item) => item.id === allocation.allocationId)
                return <div className="purchase-refund-distribution-row" key={allocation.allocationId}>
                  <span>{source?.invoice ? invoiceLabel(source.invoice) : 'Prestação futura'}</span>
                  <span>{euro(allocation.purchaseOriginalCents, symbol)} <span aria-hidden="true">→</span> <strong>{euro(allocation.newCents, symbol)}</strong></span>
                  <small>{allocation.previousDiscountCents > 0 ? `Descontos anteriores: ${euro(allocation.previousDiscountCents, symbol)} · ` : ''}Esta devolução: {euro(allocation.discountCents, symbol)}</small>
                </div>
              })}
              <div className="purchase-refund-distribution-pagination">
                <span>A mostrar {distributionPage * distributionPageSize + 1}–{Math.min((distributionPage + 1) * distributionPageSize, reducedAllocations.length)} de {reducedAllocations.length}</span>
                <div>
                  <button type="button" onClick={() => setDistributionPage((page) => Math.max(0, page - 1))} disabled={distributionPage === 0}>Anterior</button>
                  <button type="button" onClick={() => setDistributionPage((page) => Math.min(distributionPageCount - 1, page + 1))} disabled={distributionPage >= distributionPageCount - 1}>Seguinte</button>
                </div>
              </div>
            </div> : null}
            <div className="purchase-refund-review-adjustment"><span>Total distribuído nesta devolução</span><strong>{euro(expectedPlanAdjustmentCents, symbol)}</strong></div>
          </> : <p className="purchase-cancellation-error" role="alert">Não existem prestações futuras com saldo disponível suficiente para aplicar esta devolução. Revê o valor ou escolhe outra opção.</p>}
        </section> : null}
        {installmentPlanAction === 'CANCELLED' ? <div className="orbe-field"><label htmlFor="purchase-refund-cancel-count">Quantidade de prestações canceladas</label><input id="purchase-refund-cancel-count" className="orbe-input" type="number" min="1" step="1" value={cancelledInstallmentsCount} onChange={(event) => { setCancelledInstallmentsCount(event.target.value); resetIdempotency() }} required /></div> : null}
        {installmentPlanAction !== 'KEEP' && futureAllocations.length === 0 ? <p className="purchase-cancellation-error" role="alert">Não existem prestações futuras no plano para ajustar nesta data.</p> : null}
        {installmentPlanAction === 'CANCELLED' && !adjustmentIsExact && refundCents > 0 && futureAllocations.length > 0 ? <p className="purchase-cancellation-error" role="alert">O total das prestações selecionadas para cancelamento ({euro(expectedPlanAdjustmentCents, symbol)}) tem de corresponder à devolução ({euro(refundCents, symbol)}). Ajusta a quantidade de prestações.</p> : null}
        {errorMessage ? <p className="purchase-cancellation-error" role="alert">{errorMessage}</p> : null}
        <div className="orbe-form-actions purchase-cancellation-actions">
          <button type="button" className="orbe-button orbe-button-secondary" onClick={onClose} disabled={submitting}>Cancelar</button>
          <button type="button" className="orbe-button orbe-button-primary" onClick={continueToReview} disabled={!canContinue || submitting}>Rever devolução</button>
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
            {destinationType === 'INVOICE' && installmentPlanAction !== 'KEEP'
              ? <small>A fatura selecionada serve de referência. O ajuste será lançado nas faturas das prestações afetadas.</small>
              : null}
            {destinationType === 'ACCOUNT' ? <small>O saldo da conta aumenta. A devolução não será classificada como rendimento.</small> : null}
          </div>
          <div className="purchase-refund-review-section">
            <h3>Efeito nas prestações</h3>
            <strong>{actionLabel}</strong>
            {installmentPlanAction === 'KEEP' ? <>
              <p>O plano original permanece inalterado. A devolução será registada separadamente como crédito no destino selecionado.</p>
              {purchase.purchase_allocations?.length ? <ul>{[...purchase.purchase_allocations].sort((left, right) => (left.invoice?.period_end ?? '').localeCompare(right.invoice?.period_end ?? '')).map((allocation) => <li key={allocation.id}>{allocation.invoice ? invoiceLabel(allocation.invoice) : 'Fatura'}: {euro(toCents(allocation.amount), symbol)}</li>)}</ul> : <p>As prestações originais permanecem iguais.</p>}
            </> : <>
              <p>{installmentPlanAction === 'REDUCED'
                ? 'O valor devolvido será distribuído de forma equilibrada pelas prestações futuras apresentadas.'
                : `${cancelledCount} prestação(ões) futura(s) elegível(is) serão canceladas.`}</p>
              <ul>{installmentPlanAction === 'REDUCED'
                ? reducedAllocations.slice(0, 3).map((allocation) => <li key={allocation.allocationId}>{euro(allocation.purchaseOriginalCents, symbol)} → {euro(allocation.newCents, symbol)} (descontos acumulados {euro(allocation.previousDiscountCents + allocation.discountCents, symbol)})</li>)
                : previewInstallments.map((allocation) => <li key={allocation.id}>{allocation.invoice ? invoiceLabel(allocation.invoice) : 'Fatura'}: {euro(toCents(allocation.amount), symbol)} → {euro(0, symbol)}</li>)}</ul>
              <div className="purchase-refund-review-adjustment"><span>Redução estimada das obrigações</span><strong>{euro(expectedPlanAdjustmentCents, symbol)}</strong></div>
              <small>Estimativa baseada nas prestações futuras. O servidor valida quais ainda não foram liquidadas antes de registar o ajuste.</small>
            </>}
          </div>
          <div className="purchase-refund-review-net">
            <span>Custo líquido da compra após a devolução</span>
            <strong>{euro(netPurchaseCostCents, symbol)}</strong>
          </div>
        </section>
        {errorMessage ? <p className="purchase-cancellation-error" role="alert">{errorMessage}</p> : null}
        <div className="orbe-form-actions purchase-cancellation-actions">
          <button type="button" className="orbe-button orbe-button-secondary" onClick={() => setStep('FORM')} disabled={submitting}>Voltar e corrigir</button>
          <button type="button" className="orbe-button orbe-button-primary" onClick={() => void confirmRefund()} disabled={submitting}>{submitting ? 'A registar…' : 'Confirmar devolução'}</button>
        </div>
      </>}
    </div>
  </ResponsiveFormContainer>
}
