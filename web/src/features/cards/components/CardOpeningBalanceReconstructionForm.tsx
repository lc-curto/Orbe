import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { createCardOpeningBalanceReconstruction } from '../../../api/finance'
import type { Card, CardInvoice } from '../../../api/types'

export type CardReconstructionScheduleItem = { number: number; amount: string }

export type CardReconstructionDraft = {
  description: string
  purchase_amount: string
  installments_count: number
  current_installment_number: number
  current_amount: string
  schedule: CardReconstructionScheduleItem[]
}

export type CardReconstructionDraftItem = CardReconstructionDraft & {
  source_invoice_month?: string
  source_item_index?: number
}

type Props = {
  card?: Card
  invoice?: CardInvoice
  remainingAmount: string
  draftMode?: boolean
  draftItems?: CardReconstructionDraftItem[]
  onDraftAdd?: (item: CardReconstructionDraft) => void
  onDraftRemove?: (sourceInvoiceMonth: string, sourceItemIndex: number) => void
  validateDraft?: (item: CardReconstructionDraft) => string | null
  onClose: () => void
  onCreated?: () => void
}

type ScheduleItem = CardReconstructionScheduleItem

function cents(value: string): bigint | null {
  const normalized = value.trim().replace(',', '.')
  const match = /^(\d{1,15})(?:\.(\d{1,4}))?$/.exec(normalized)
  if (!match || /[1-9]/.test((match[2] ?? '').slice(2))) return null
  const whole = match[1]
  const fraction = (match[2] ?? '').slice(0, 2)
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))
}

function amountFromCents(value: bigint): string {
  return (value / 100n).toString() + '.' + (value % 100n).toString().padStart(2, '0')
}

function inputAmountFromCents(value: bigint): string {
  return amountFromCents(value).replace('.', ',')
}

function money(value: bigint): string {
  return new Intl.NumberFormat('pt-PT').format(value / 100n) + ',' + (value % 100n).toString().padStart(2, '0') + ' €'
}

function addMonths(period: string, offset: number): string {
  const [year, month] = period.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1 + offset, 1))
  return date.getUTCFullYear() + '-' + String(date.getUTCMonth() + 1).padStart(2, '0')
}

function buildSchedule(totalAmount: string, count: number, currentNumber: number, currentAmount: string): ScheduleItem[] {
  const total = cents(totalAmount)
  const current = cents(currentAmount)
  if (total === null || current === null || count < 1 || currentNumber < 1 || currentNumber > count) return []
  if (count === 1) return total === current ? [{ number: 1, amount: amountFromCents(current) }] : []
  const remaining = total - current
  const remainingCount = BigInt(count - 1)
  if (remaining < remainingCount) return []
  const base = remaining / remainingCount
  const remainder = remaining % remainingCount
  let offset = 0n

  return Array.from({ length: count }, (_, index) => {
    const number = index + 1
    if (number === currentNumber) return { number, amount: amountFromCents(current) }
    const amount = base + (offset < remainder ? 1n : 0n)
    offset += 1n
    return { number, amount: amountFromCents(amount) }
  })
}

export function CardOpeningBalanceReconstructionForm({ card, invoice, remainingAmount, draftMode = false, draftItems = [], onDraftAdd, onDraftRemove, validateDraft, onClose, onCreated }: Props) {
  const remainingCents = cents(remainingAmount) ?? 0n
  const initialInstallment = remainingCents / 2n > 0n ? remainingCents / 2n : remainingCents
  const [description, setDescription] = useState('')
  const [kind, setKind] = useState<'SINGLE' | 'INSTALLMENT'>('INSTALLMENT')
  const [purchaseAmount, setPurchaseAmount] = useState(inputAmountFromCents(remainingCents))
  const [currentAmount, setCurrentAmount] = useState(inputAmountFromCents(initialInstallment))
  const [installmentsCount, setInstallmentsCount] = useState('2')
  const [currentInstallmentNumber, setCurrentInstallmentNumber] = useState('1')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !saving) onClose()
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [onClose, saving])

  useEffect(() => {
    if (remainingCents <= 0n) return
    const nextInstallment = remainingCents / 2n > 0n ? remainingCents / 2n : remainingCents
    setPurchaseAmount(inputAmountFromCents(remainingCents))
    setCurrentAmount(inputAmountFromCents(nextInstallment))
    setKind('INSTALLMENT')
    setInstallmentsCount('2')
    setCurrentInstallmentNumber('1')
  }, [remainingCents])

  const count = kind === 'SINGLE' ? 1 : Number(installmentsCount)
  const currentNumber = kind === 'SINGLE' ? 1 : Number(currentInstallmentNumber)
  const effectiveCurrentAmount = kind === 'SINGLE' ? purchaseAmount : currentAmount
  const schedule = useMemo(
    () => kind === 'SINGLE'
      ? buildSchedule(purchaseAmount, 1, 1, purchaseAmount)
      : buildSchedule(purchaseAmount, count, currentNumber, currentAmount),
    [kind, purchaseAmount, count, currentNumber, currentAmount],
  )
  const scheduleTotal = schedule.reduce((total, item) => total + (cents(item.amount) ?? 0n), 0n)
  const currentCents = cents(effectiveCurrentAmount)
  const purchaseCents = cents(purchaseAmount)
  const futureInvoicesValid = !card || !invoice || schedule.every((item) => {
    if (item.number <= currentNumber) return true
    const month = addMonths(invoice.period_end.slice(0, 7), item.number - currentNumber)
    const distribution = card.opening_balance?.distributions.find((entry) => entry.invoice_month === month)
    const targetInvoice = card.invoices?.find((entry) => entry.period_end.slice(0, 7) === month)
    const available = cents(targetInvoice?.opening_balance_summary?.unidentified_amount ?? '0') ?? 0n
    return Boolean(distribution && targetInvoice) && (cents(item.amount) ?? 0n) <= available
  })
  const valid = description.trim().length > 0
    && purchaseCents !== null && purchaseCents > 0n
    && currentCents !== null && currentCents > 0n && currentCents <= remainingCents
    && schedule.length === count
    && schedule.every((item) => (cents(item.amount) ?? 0n) > 0n)
    && scheduleTotal === purchaseCents
    && futureInvoicesValid

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!valid || saving) return
    const draft: CardReconstructionDraft = {
      description: description.trim(),
      purchase_amount: amountFromCents(purchaseCents!),
      installments_count: count,
      current_installment_number: currentNumber,
      current_amount: amountFromCents(currentCents!),
      schedule,
    }
    if (draftMode && onDraftAdd) {
      const validationMessage = validateDraft?.(draft)
      if (validationMessage) { setError(validationMessage); return }
      onDraftAdd(draft)
      const remainingAfter = remainingCents - currentCents!
      const nextInstallment = remainingAfter > 0n ? remainingAfter / 2n : 0n
      const nextTotal = nextInstallment * 2n
      setDescription('')
      setPurchaseAmount(inputAmountFromCents(nextTotal))
      setCurrentAmount(inputAmountFromCents(nextInstallment))
      setInstallmentsCount('2')
      setCurrentInstallmentNumber('1')
      setKind('INSTALLMENT')
      setError('')
      return
    }
    if (!card || !invoice) return
    setSaving(true)
    setError('')
    try {
      await createCardOpeningBalanceReconstruction(card.id, invoice.id, [draft])
      onCreated?.()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível identificar este valor.')
    } finally {
      setSaving(false)
    }
  }

  return createPortal(
    <div className="cards-payment-modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !saving) onClose()
    }}>
      <form className="cards-payment-modal cards-reconstruction-create-modal" role="dialog" aria-modal="true" aria-labelledby="cards-reconstruction-create-title" onSubmit={(event) => void submit(event)}>
        <header>
          <h2 id="cards-reconstruction-create-title">{draftMode ? "Reconstruir fatura" : "Identificar saldo"}</h2>
          <button type="button" aria-label="Fechar" onClick={onClose} disabled={saving}>×</button>
        </header>
        <div className="cards-payment-modal-scroll">
          <div className="cards-reconstruction-create-balance">
            <span>{draftMode ? 'Saldo disponível para reconstrução' : 'Por identificar nesta fatura'}</span>
            <strong>{money(remainingCents)}</strong>
          </div>
          {draftMode ? <section className="cards-reconstruction-items" aria-label="Compras já reconstruídas">
            <strong>Compras identificadas <span>{draftItems.length}</span></strong>
            {draftItems.map((item, index) => <article key={String(item.source_invoice_month ?? 'draft') + '-' + String(item.source_item_index ?? index) + '-' + item.description}>
              <div><strong>{item.description}</strong><span>{item.installments_count > 1 ? item.current_installment_number + '/' + item.installments_count + ' prestações' : 'Compra única'}</span></div>
              <strong>{money(cents(item.current_amount) ?? 0n)}</strong>
              {item.source_invoice_month !== undefined && item.source_item_index !== undefined ? <button type="button" aria-label={'Remover ' + item.description} onClick={() => onDraftRemove?.(item.source_invoice_month!, item.source_item_index!)}>×</button> : null}
            </article>)}
            {draftItems.length === 0 ? <p>Nenhuma compra identificada.</p> : null}
          </section> : null}
          {remainingCents > 0n ? <>
          <div className="cards-reconstruction-kind" role="group" aria-label="Tipo de compra">
            <button type="button" className={kind === 'SINGLE' ? 'is-selected' : ''} aria-pressed={kind === 'SINGLE'} onClick={() => {
              setKind('SINGLE')
              setPurchaseAmount(currentAmount)
              setCurrentAmount(currentAmount)
              setInstallmentsCount('1')
              setCurrentInstallmentNumber('1')
            }}>Compra única</button>
            <button type="button" className={kind === 'INSTALLMENT' ? 'is-selected' : ''} aria-pressed={kind === 'INSTALLMENT'} onClick={() => {
              setKind('INSTALLMENT')
              setInstallmentsCount('2')
              setCurrentInstallmentNumber('1')
              setCurrentAmount(inputAmountFromCents((cents(purchaseAmount) ?? 0n) / 2n))
            }}>Parcelada</button>
          </div>
          <label>Descrição<input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={180} placeholder="Ex.: Telemóvel" required autoFocus /></label>
          {kind === 'INSTALLMENT' ? <>
            <label>Valor total da compra (€)<input type="text" inputMode="decimal" value={purchaseAmount} onChange={(event) => setPurchaseAmount(event.target.value)} required /></label>
            <label>Valor da prestação nesta fatura (€)<input type="text" inputMode="decimal" value={currentAmount} onChange={(event) => setCurrentAmount(event.target.value)} required /></label>
            <div className="cards-registration-days">
              <label>Prestações<input type="number" min="2" step="1" value={installmentsCount} onChange={(event) => {
                const value = event.target.value
                setInstallmentsCount(value)
                if (Number.isInteger(Number(value)) && Number(value) >= 2) {
                  setCurrentInstallmentNumber((current) => String(Math.min(Math.max(1, Number(current) || 1), Number(value))))
                }
              }} required /></label>
              <label>N.º nesta fatura<input type="number" min="1" max={count} step="1" value={currentInstallmentNumber} onChange={(event) => setCurrentInstallmentNumber(event.target.value)} required /></label>
            </div>
            <p className="cards-payment-note">O calendário é distribuído pelas prestações restantes. A soma deve corresponder ao valor total da compra.</p>
          </> : <label>Valor da compra (€)<input type="text" inputMode="decimal" value={purchaseAmount} onChange={(event) => setPurchaseAmount(event.target.value)} required /></label>}
          {kind === 'INSTALLMENT' ? <div className="cards-reconstruction-create-schedule">
            <strong>Distribuição calculada</strong>
            {schedule.map((item) => <div key={item.number}><span>Prestação {item.number}{item.number === currentNumber ? ' · nesta fatura' : ''}</span><strong>{money(cents(item.amount) ?? 0n)}</strong></div>)}
            <div className="is-total"><span>Total da compra</span><strong>{purchaseCents === null ? '—' : money(purchaseCents)}</strong></div>
          </div> : null}
          {!futureInvoicesValid ? <p className="cards-payment-error" role="alert">Uma ou mais prestações futuras não têm saldo distribuído suficiente nas respetivas faturas. Ajusta primeiro a distribuição do saldo inicial.</p> : null}
          {currentCents !== null && currentCents > remainingCents ? <p className="cards-payment-error" role="alert">A prestação atual ultrapassa o saldo por identificar desta fatura.</p> : null}
          {error ? <p className="cards-payment-error" role="alert">{error}</p> : null}
          </> : <p className="cards-reconstruction-complete" role="status">Saldo totalmente reconstruído.</p>}
          <footer>
            <button type="button" onClick={onClose} disabled={saving}>{draftMode ? 'Concluir' : 'Cancelar'}</button>
            {remainingCents > 0n ? <button className="cards-advance-payment" type="submit" disabled={saving || !valid}>{saving ? 'A guardar…' : draftMode ? 'Adicionar compra' : 'Guardar identificação'}</button> : null}
          </footer>
        </div>
      </form>
    </div>,
    document.body,
  )
}
