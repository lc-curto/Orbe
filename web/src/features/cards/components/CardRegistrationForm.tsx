import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { cancelOpeningBalanceReconstruction, createCard, createCardOpeningBalance, createCardOpeningBalanceReconstruction, updateCard, updateCardOpeningBalance, type CreateCardInput } from '../../../api/finance'
import type { Card } from '../../../api/types'

type Props = { onClose: () => void; onCreated: () => void; card?: Card }
type Distribution = { period: string; amount: string; invoiceId?: number; minimumAmount?: string; locked?: boolean; closedPaidConfirmed?: boolean }
type ScheduleItem = { number: number; amount: string }
type ReconstructionItem = {
  id: string
  description: string
  purchase_amount: string
  installments_count: number
  current_installment_number: number
  current_amount: string
  schedule: ScheduleItem[]
}
type Reconstruction = { invoice_month: string; items: ReconstructionItem[] }

function protectedMinimum(paid: string, identified: string): string {
  return (Math.max(cents(paid), cents(identified)) / 100).toFixed(2)
}

function initialDistributions(card?: Card): Distribution[] {
  if (card?.opening_balance) {
    return card.opening_balance.distributions.map((item) => ({
      period: item.invoice_month ?? '',
      amount: item.current_amount,
      invoiceId: item.invoice_id,
      minimumAmount: protectedMinimum(item.paid_amount, item.identified_amount),
      locked: Number(item.obligation_amount) > 0 && Number(item.open_amount) <= 0,
      closedPaidConfirmed: true,
    })).sort((left, right) => left.period.localeCompare(right.period))
  }
  if (card) {
    return (card.invoices ?? [])
      .filter((invoice) => invoice.cycle_state.toUpperCase() !== 'CANCELLED'
        && !(Number(invoice.summary.obligation_amount) > 0 && Number(invoice.summary.open_amount) <= 0))
      .sort((left, right) => left.period_end.localeCompare(right.period_end))
      .map((invoice) => ({
        period: invoice.period_end.slice(0, 7), amount: '0.00', invoiceId: invoice.id,
        minimumAmount: '0.00', locked: false, closedPaidConfirmed: true,
      }))
  }
  return [{ period: currentInvoiceMonth(), amount: '' }]
}

function initialReconstructions(card?: Card): Reconstruction[] {
  const byId = new Map<number, { invoice_month: string; item: ReconstructionItem }>()
  for (const invoice of card?.invoices ?? []) {
    for (const item of invoice.opening_balance_reconstructions ?? []) {
      const current = byId.get(item.id)
      if (current && current.item.current_installment_number <= item.current_installment_number) continue
      byId.set(item.id, {
        invoice_month: invoice.period_end.slice(0, 7),
        item: {
          id: `persisted-${item.id}`, description: item.description, purchase_amount: item.purchase_amount,
          installments_count: item.installments_count, current_installment_number: item.current_installment_number,
          current_amount: item.current_amount, schedule: item.installment_schedule,
        },
      })
    }
  }
  const grouped = new Map<string, ReconstructionItem[]>()
  for (const reconstruction of byId.values()) {
    const items = grouped.get(reconstruction.invoice_month) ?? []
    items.push(reconstruction.item)
    grouped.set(reconstruction.invoice_month, items)
  }
  return Array.from(grouped, ([invoice_month, items]) => ({ invoice_month, items }))
}

function reconstructedItemsForPeriod(period: string, reconstructions: Reconstruction[]) {
  const [year, month] = period.split('-').map(Number)
  const targetIndex = year * 12 + month - 1
  return reconstructions.flatMap((reconstruction) => {
    const [sourceYear, sourceMonth] = reconstruction.invoice_month.split('-').map(Number)
    const offset = targetIndex - (sourceYear * 12 + sourceMonth - 1)
    if (offset < 0) return []
    return reconstruction.items.flatMap((item, sourceItemIndex) => {
      const installmentNumber = item.current_installment_number + offset
      if (installmentNumber > item.installments_count) return []
      const amount = offset === 0
        ? item.current_amount
        : item.schedule.find((installment) => installment.number === installmentNumber)?.amount
      if (!amount || cents(amount) <= 0) return []
      return [{
        ...item,
        current_installment_number: installmentNumber,
        current_amount: amount,
        source_invoice_month: reconstruction.invoice_month,
        source_item_index: sourceItemIndex,
      }]
    })
  })
}

function InvoiceMonthPicker({ value, maxMonth, onChange }: { value: string; maxMonth: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false)
  const [year, setYear] = useState(() => Number(value.slice(0, 4)) || Number(maxMonth.slice(0, 4)))
  const [position, setPosition] = useState({ top: 0, left: 0, width: 270 })
  const triggerRef = useRef<HTMLButtonElement>(null)
  const monthNumbers = Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, '0'))
  const [selectedYear, selectedMonth] = value.split('-').map(Number)
  const label = value ? `${String(selectedMonth).padStart(2, '0')}/${selectedYear}` : '--/----'

  const updatePosition = () => {
    const rect = triggerRef.current?.getBoundingClientRect()
    if (!rect) return
    const width = Math.min(270, window.innerWidth - 32)
    const left = Math.max(16, Math.min(rect.left, window.innerWidth - width - 16))
    const estimatedHeight = 245
    const top = rect.bottom + 7 + estimatedHeight <= window.innerHeight
      ? rect.bottom + 7
      : Math.max(12, rect.top - estimatedHeight - 7)
    setPosition({ top, left, width })
  }

  useEffect(() => {
    if (!open) return
    updatePosition()
    const close = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Node && !triggerRef.current?.contains(target) && !document.querySelector('.cards-month-picker-popover')?.contains(target)) setOpen(false)
    }
    const reposition = () => updatePosition()
    document.addEventListener('pointerdown', close)
    window.addEventListener('resize', reposition)
    window.addEventListener('scroll', reposition, true)
    return () => {
      document.removeEventListener('pointerdown', close)
      window.removeEventListener('resize', reposition)
      window.removeEventListener('scroll', reposition, true)
    }
  }, [open])

  return <>
    <div className="cards-month-picker">
      <button ref={triggerRef} type="button" className="cards-month-picker-trigger" aria-label={`Alterar mês da fatura: ${label}`} title="Clicar para alterar o mês da fatura" aria-haspopup="dialog" aria-expanded={open} onClick={() => {
        if (!open) { setYear(selectedYear || Number(maxMonth.slice(0, 4))); setOpen(true) } else setOpen(false)
      }}>
        <span className="cards-month-picker-value">
          <span className="cards-month-picker-label">{label}</span>
          <span className="cards-month-picker-chevron" aria-hidden="true" />
        </span>
      </button>
    </div>
    {open ? createPortal(<div className="cards-month-picker-popover" role="dialog" aria-label="Escolher mês da fatura" style={{ position: 'fixed', top: position.top, left: position.left, width: position.width, zIndex: 2147483647 }}>
      <header>
        <button type="button" aria-label="Ano anterior" onClick={() => setYear((current) => current - 1)}>‹</button>
        <strong>{year}</strong>
        <button type="button" aria-label="Ano seguinte" onClick={() => setYear((current) => current + 1)}>›</button>
      </header>
      <div className="cards-month-picker-grid">
        {monthNumbers.map((month, index) => {
          const number = index + 1
          const key = `${year}-${String(number).padStart(2, '0')}`
          const disabled = false
          const selected = year === selectedYear && number === selectedMonth
          return <button key={key} type="button" disabled={disabled} aria-pressed={selected} className={selected ? 'is-selected' : ''} onClick={() => { onChange(key); setOpen(false) }}>{month}</button>
        })}
      </div>
      <footer><button type="button" onClick={() => { onChange(''); setOpen(false) }}>Limpar</button><button type="button" onClick={() => { onChange(maxMonth); setOpen(false) }}>Este mês</button></footer>
    </div>, document.body) : null}
  </>
}

function currentInvoiceMonth(closingDay = '20'): string {
  const now = new Date()
  const month = now.getDate() > Number(closingDay) ? now.getMonth() + 1 : now.getMonth()
  const date = new Date(now.getFullYear(), month, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function invoiceStatus(period: string, closingDay: string): 'CLOSED' | 'OPEN' | 'FUTURE' {
  const current = currentInvoiceMonth(closingDay)
  if (period < current) return 'CLOSED'
  if (period === current) return 'OPEN'
  return 'FUTURE'
}

function money(cents: number): string {
  return (cents / 100).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' })
}

function cents(value: string): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0
}

function nextInvoiceMonth(periods: Distribution[]): string {
  const valid = periods.map((item) => item.period).filter(Boolean).sort()
  const anchor = valid[valid.length - 1] ?? currentInvoiceMonth()
  const [year, month] = anchor.split('-').map(Number)
  const date = new Date(Date.UTC(year, month, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

function addMonthsToPeriod(period: string, offset: number): string {
  const [year, month] = period.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1 + offset, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

function buildSchedule(total: string, count: number, currentNumber: number, currentAmount: string): ScheduleItem[] {
  const totalCents = cents(total), currentCents = cents(currentAmount)
  if (!Number.isInteger(count) || count < 1 || !Number.isInteger(currentNumber) || currentNumber < 1 || currentNumber > count || currentCents <= 0) return []
  if (count === 1) return totalCents === currentCents ? [{ number: 1, amount: currentAmount }] : []
  const remainingCount = count - 1, remainingCents = totalCents - currentCents
  if (remainingCents < remainingCount) return []
  const base = Math.floor(remainingCents / remainingCount), remainder = remainingCents % remainingCount
  let otherIndex = 0
  return Array.from({ length: count }, (_, index) => {
    if (index + 1 === currentNumber) return { number: index + 1, amount: (currentCents / 100).toFixed(2) }
    const amount = base + (otherIndex < remainder ? 1 : 0)
    otherIndex += 1
    return { number: index + 1, amount: (amount / 100).toFixed(2) }
  })
}

export function CardRegistrationForm({ onClose, onCreated, card }: Props) {
  const [name, setName] = useState(card?.name ?? '')
  const [creditLimit, setCreditLimit] = useState(card?.credit_limit ?? '')
  const [closingDay, setClosingDay] = useState(String(card?.closing_day ?? 20))
  const [dueDay, setDueDay] = useState(String(card?.due_day ?? 5))
  const [openingBalance, setOpeningBalance] = useState(card?.opening_balance?.current_amount ?? card?.opening_balance?.declared_amount ?? '0.00')
  const [distributions, setDistributions] = useState<Distribution[]>(() => initialDistributions(card))
  const [reconstructions, setReconstructions] = useState<Reconstruction[]>(() => initialReconstructions(card))
  const [activeMonth, setActiveMonth] = useState<string | null>(null)
  const [expandedInvoice, setExpandedInvoice] = useState<number | null>(null)
  const [closedInvoiceConfirmation, setClosedInvoiceConfirmation] = useState<{ index: number; period: string; amount: string } | null>(null)
  const [description, setDescription] = useState('')
  const [purchaseAmount, setPurchaseAmount] = useState('200.00')
  const [currentInstallmentAmount, setCurrentInstallmentAmount] = useState('100.00')
  const [purchaseKind, setPurchaseKind] = useState<'SINGLE' | 'INSTALLMENT'>('INSTALLMENT')
  const [installmentsCount, setInstallmentsCount] = useState('2')
  const [currentInstallment, setCurrentInstallment] = useState('1')
  const [schedule, setSchedule] = useState<ScheduleItem[]>(buildSchedule('200.00', 2, 1, '100.00'))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')


  const distributed = useMemo(() => distributions.reduce((sum, item) => sum + (!card && invoiceStatus(item.period, closingDay) === 'CLOSED' && !item.closedPaidConfirmed ? 0 : cents(item.amount)), 0), [distributions, closingDay, card])
  const declared = cents(openingBalance)
  const hasOpeningBalance = declared > 0
  const hasUniqueMonths = new Set(distributions.map((item) => item.period).filter(Boolean)).size === distributions.length
  const exactDistribution = distributed === declared && hasUniqueMonths && distributions.every((item) => item.period && (card ? cents(item.amount) >= cents(item.minimumAmount ?? '0') : cents(item.amount) > 0) && (card || invoiceStatus(item.period, closingDay) !== 'CLOSED' || item.closedPaidConfirmed === true))
  const activeDistribution = distributions.find((item) => item.period === activeMonth)
  const activeItems = useMemo(
    () => activeMonth ? reconstructedItemsForPeriod(activeMonth, reconstructions) : [],
    [activeMonth, reconstructions],
  )
  const alreadyIdentified = activeItems.reduce((sum, item) => sum + cents(item.current_amount), 0)
  const availableToIdentify = Math.max(0, cents(activeDistribution?.amount ?? '0') - alreadyIdentified)
  const scheduleTotal = schedule.reduce((sum, item) => sum + cents(item.amount), 0)
  const scheduleValid = schedule.length === Number(installmentsCount) && schedule.every((item) => cents(item.amount) > 0) && scheduleTotal === cents(purchaseAmount)
  const currentIndex = Number(currentInstallment)
  const count = purchaseKind === 'SINGLE' ? 1 : Number(installmentsCount)
  const currentScheduleAmount = purchaseKind === 'SINGLE' ? purchaseAmount : schedule.find((item) => item.number === currentIndex)?.amount ?? '0'
  const futureScheduleFits = purchaseKind === 'SINGLE' || !activeMonth || schedule.every((installment) => {
    if (installment.number <= currentIndex) return true
    const period = addMonthsToPeriod(activeMonth, installment.number - currentIndex)
    const distribution = distributions.find((item) => item.period === period)
    if (!distribution || distribution.locked) return false
    const identified = reconstructedItemsForPeriod(period, reconstructions).reduce((sum, item) => sum + cents(item.current_amount), 0)
    return cents(installment.amount) <= Math.max(0, cents(distribution.amount) - identified)
  })
  const isDraftValid = description.trim().length > 0 && cents(purchaseAmount) > 0 &&
    (purchaseKind === 'SINGLE'
      ? cents(purchaseAmount) <= availableToIdentify
      : Number.isInteger(count) && count >= 2 && Number.isInteger(currentIndex) && currentIndex >= 1 && currentIndex <= count && scheduleValid && cents(currentInstallmentAmount) > 0 && cents(currentInstallmentAmount) <= availableToIdentify && futureScheduleFits)

  useEffect(() => {
    if (!closedInvoiceConfirmation) return
    const dialog = document.querySelector<HTMLElement>('.cards-closed-invoice-dialog')
    const buttons = Array.from(dialog?.querySelectorAll<HTMLButtonElement>('button') ?? [])
    buttons[0]?.focus()
    function trapFocus(event: KeyboardEvent) {
      if (event.key !== 'Tab' || buttons.length === 0) return
      const first = buttons[0]
      const last = buttons[buttons.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', trapFocus)
    return () => document.removeEventListener('keydown', trapFocus)
  }, [closedInvoiceConfirmation])

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !saving) {
        if (closedInvoiceConfirmation) return
        if (activeMonth) setActiveMonth(null)
        else onClose()
      }
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [activeMonth, closedInvoiceConfirmation, onClose, saving])

  function updateClosingDay(value: string) {
    setClosingDay(value)
    const numericDay = Number(value)
    if (!Number.isInteger(numericDay) || numericDay < 1 || numericDay > 31) return
    const closedIndex = distributions.findIndex((item) => item.period && cents(item.amount) > 0 && invoiceStatus(item.period, value) === 'CLOSED' && !item.closedPaidConfirmed)
    if (closedIndex >= 0) {
      const item = distributions[closedIndex]
      setClosedInvoiceConfirmation({ index: closedIndex, period: item.period, amount: item.amount })
    }
  }

  function requestClosedInvoiceConfirmation(index: number) {
    const item = distributions[index]
    if (item?.period && invoiceStatus(item.period, closingDay) === 'CLOSED' && cents(item.amount) > 0 && !item.closedPaidConfirmed) {
      setClosedInvoiceConfirmation({ index, period: item.period, amount: item.amount })
    }
  }

  function updateDistribution(index: number, patch: Partial<Distribution>) {
    const current = distributions[index]
    const next = { ...current, ...patch, ...(!card && (patch.period !== undefined || patch.amount !== undefined) ? { closedPaidConfirmed: false } : {}) }
    setDistributions((items) => items.map((item, itemIndex) => itemIndex === index ? next : item))
    if (patch.period !== undefined && patch.period !== current?.period) {
      setReconstructions((items) => items.filter((entry) => entry.invoice_month !== current?.period))
      if (next?.period && invoiceStatus(next.period, closingDay) === 'CLOSED' && cents(next.amount) > 0) {
        setClosedInvoiceConfirmation({ index, period: next.period, amount: next.amount })
      }
    }
  }

  function confirmClosedInvoiceUnpaid() {
    if (!closedInvoiceConfirmation) return
    setDistributions((items) => items.map((item, index) => index === closedInvoiceConfirmation.index ? { ...item, closedPaidConfirmed: true } : item))
    setClosedInvoiceConfirmation(null)
  }

  function excludeClosedInvoiceAsPaid() {
    if (!closedInvoiceConfirmation) return
    const period = closedInvoiceConfirmation.period
    const index = closedInvoiceConfirmation.index
    setDistributions((items) => items.filter((_, itemIndex) => itemIndex !== index))
    setReconstructions((items) => items.filter((entry) => entry.invoice_month !== period))
    setClosedInvoiceConfirmation(null)
  }

  function openReconstruction(period: string) {
    const distribution = distributions.find((item) => item.period === period)
    const existingItems = reconstructedItemsForPeriod(period, reconstructions)
    const remaining = Math.max(0, cents(distribution?.amount ?? '0') - existingItems.reduce((sum, item) => sum + cents(item.current_amount), 0))
    setActiveMonth(period)
    setDescription('')
    const defaultCount = 2
    const defaultInstallment = (Math.floor(remaining / defaultCount) / 100).toFixed(2)
    const defaultTotal = (cents(defaultInstallment) * defaultCount / 100).toFixed(2)
    setCurrentInstallmentAmount(defaultInstallment)
    setPurchaseAmount(defaultTotal)
    setPurchaseKind('INSTALLMENT')
    setInstallmentsCount(String(defaultCount))
    setCurrentInstallment('1')
    setSchedule(buildSchedule(defaultTotal, defaultCount, 1, defaultInstallment))
    setError('')
  }

  function addReconstruction() {
    if (!activeMonth || !isDraftValid) return
    const amount = purchaseKind === 'SINGLE' ? purchaseAmount : currentScheduleAmount
    if (cents(amount) > availableToIdentify) {
      setError('O valor em dívida nesta fatura ultrapassa o saldo ainda não identificado.')
      return
    }
    const item: ReconstructionItem = {
      id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      description: description.trim(),
      purchase_amount: purchaseAmount,
      installments_count: count,
      current_installment_number: purchaseKind === 'SINGLE' ? 1 : currentIndex,
      current_amount: amount,
      schedule: purchaseKind === 'SINGLE' ? [{ number: 1, amount: purchaseAmount }] : schedule,
    }
    setReconstructions((items) => {
      const existing = items.find((entry) => entry.invoice_month === activeMonth)
      if (!existing) return [...items, { invoice_month: activeMonth, items: [item] }]
      return items.map((entry) => entry.invoice_month === activeMonth ? { ...entry, items: [...entry.items, item] } : entry)
    })

    setDescription('')
    const nextAvailable = availableToIdentify - cents(amount)
    const defaultCount = 2
    const defaultInstallment = (Math.floor(nextAvailable / defaultCount) / 100).toFixed(2)
    const defaultTotal = (cents(defaultInstallment) * defaultCount / 100).toFixed(2)
    setCurrentInstallmentAmount(defaultInstallment)
    setPurchaseAmount(defaultTotal)
    setInstallmentsCount(String(defaultCount))
    setCurrentInstallment('1')
    setPurchaseKind('INSTALLMENT')
    setSchedule(buildSchedule(defaultTotal, defaultCount, 1, defaultInstallment))
    setError('')
  }

  function removeReconstruction(sourcePeriod: string, sourceIndex: number) {
    setReconstructions((items) => items
      .map((entry) => entry.invoice_month === sourcePeriod ? { ...entry, items: entry.items.filter((_, itemIndex) => itemIndex !== sourceIndex) } : entry)
      .filter((entry) => entry.items.length > 0))
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    if ((hasOpeningBalance || Boolean(card?.opening_balance)) && !exactDistribution) {
      setError('A soma das distribuições deve corresponder ao saldo total e respeitar os mínimos protegidos.')
      return
    }
    if (hasOpeningBalance && reconstructions.some((entry) => entry.items.reduce((sum, item) => sum + cents(item.current_amount), 0) > cents(distributions.find((distribution) => distribution.period === entry.invoice_month)?.amount ?? '0'))) {
      setError('As compras identificadas ultrapassam o valor distribuído numa das faturas.')
      return
    }
    setSaving(true)
    setError('')
    try {
      if (card) {
        await updateCard(card.id, {
          name: name.trim(),
          credit_limit: creditLimit,
          closing_day: Number(closingDay),
          due_day: Number(dueDay),
        })
        if (hasOpeningBalance) {
          const balancePayload = {
            declared_amount: declared.toFixed(2),
            distributions: distributions
              .filter((item) => card.opening_balance || cents(item.amount) > 0)
              .map((item) => {
                if (!item.invoiceId) throw new Error(`Não foi possível identificar a fatura ${item.period}.`)
                return { invoice_id: item.invoiceId, amount: cents(item.amount).toFixed(2) }
              }),
          }
          if (card.opening_balance) await updateCardOpeningBalance(card.id, balancePayload)
          else await createCardOpeningBalance(card.id, balancePayload)
        } else if (card.opening_balance) {
          await updateCardOpeningBalance(card.id, {
            declared_amount: '0.00',
            distributions: distributions.map((item) => ({ invoice_id: item.invoiceId!, amount: '0.00' })),
          })
        }

        const originalIds = new Set((card.invoices ?? []).flatMap((invoice) => (invoice.opening_balance_reconstructions ?? []).map((item) => item.id)))
        const currentPersistedIds = new Set(reconstructions.flatMap((entry) => entry.items
          .filter((item) => item.id.startsWith('persisted-'))
          .map((item) => Number(item.id.slice('persisted-'.length)))))
        for (const id of originalIds) {
          if (!currentPersistedIds.has(id)) await cancelOpeningBalanceReconstruction(id)
        }
        for (const entry of reconstructions) {
          const newItems = entry.items.filter((item) => item.id.startsWith('draft-'))
          if (!newItems.length) continue
          const invoice = card.invoices?.find((item) => item.period_end.slice(0, 7) === entry.invoice_month)
          const distribution = distributions.find((item) => item.period === entry.invoice_month)
          const invoiceId = invoice?.id ?? distribution?.invoiceId
          if (!invoiceId) throw new Error(`Não foi possível identificar a fatura ${entry.invoice_month} para guardar a reconstrução.`)
          await createCardOpeningBalanceReconstruction(card.id, invoiceId, newItems.map((item) => ({
            description: item.description,
            purchase_amount: item.purchase_amount,
            installments_count: item.installments_count,
            current_installment_number: item.current_installment_number,
            current_amount: item.current_amount,
            schedule: item.schedule,
          })))
        }
      } else {
        const payload: CreateCardInput = {
          name: name.trim(),
          credit_limit: creditLimit,
          closing_day: Number(closingDay),
          due_day: Number(dueDay),
          opening_balance: openingBalance || '0.00',
          distributions: hasOpeningBalance ? distributions.map((item) => ({ invoice_month: item.period, amount: item.amount })) : [],
          reconstructions: hasOpeningBalance ? reconstructions : [],
        }
        await createCard(payload)
      }
      onCreated()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível guardar o cartão.')
    } finally {
      setSaving(false)
    }
  }

  return <>
    <div className="cards-payment-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving && !activeMonth) onClose() }}>
      <form className="cards-payment-modal" role="dialog" aria-modal="true" onSubmit={(event) => void submit(event)} aria-labelledby="card-registration-title">
        <header>
          <h2 id="card-registration-title">{card ? 'Editar cartão' : 'Novo cartão'}</h2>
          <button type="button" aria-label="Fechar" onClick={onClose} disabled={saving}>×</button>
        </header>
        <div className="cards-payment-modal-scroll">
          <label>Nome do cartão<input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required autoFocus /></label>
          <label>Limite de crédito (€)<input type="number" min="0.01" step="0.01" value={creditLimit} onChange={(event) => setCreditLimit(event.target.value)} required /></label>
          <div className="cards-registration-days">
            <label>Dia de fecho<input type="number" min="1" max="31" value={closingDay} onChange={(event) => updateClosingDay(event.target.value)} disabled={Boolean(card && card.can_change_closing_day === false)} required /></label>
            <label>Dia de vencimento<input type="number" min="1" max="31" value={dueDay} onChange={(event) => setDueDay(event.target.value)} required /></label>
          </div>
          {card && card.can_change_closing_day === false ? <p className="cards-payment-note">O dia de fecho fica bloqueado depois de existirem movimentos ou saldo inicial. Os ciclos históricos são preservados.</p> : null}
          <>
          <label>Saldo total ainda em dívida (€)<input type="number" min="0" step="0.01" value={openingBalance} onChange={(event) => setOpeningBalance(event.target.value)} required /></label>
          {hasOpeningBalance ? <>
            <p>Distribui o saldo em dívida pelas faturas não totalmente pagas.</p>
            {distributions.map((item, index) => {
              const details = reconstructedItemsForPeriod(item.period, reconstructions)
              const detailsTotal = details.reduce((sum, entry) => sum + cents(entry.current_amount), 0)
              const invoiceTotal = cents(item.amount)
              const closed = invoiceStatus(item.period, closingDay) === 'CLOSED'
              const isReconstructed = detailsTotal > 0 && detailsTotal >= invoiceTotal
              const hasPartialReconstruction = detailsTotal > 0 && !isReconstructed
              const expanded = expandedInvoice === index
              const monthLabel = item.period
                ? new Date(`${item.period}-01T12:00:00`).toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' })
                : 'Selecionar fatura'
              return <section className={`cards-registration-invoice${expanded ? ' is-expanded' : ''}`} key={item.invoiceId ?? item.period ?? index}>
                <div className="cards-registration-invoice-header">
                  <div className="cards-registration-invoice-title">
                    {card ? <span className="cards-registration-invoice-month">{monthLabel}</span> : <InvoiceMonthPicker value={item.period} maxMonth={currentInvoiceMonth(closingDay)} onChange={(period) => updateDistribution(index, { period })} />}
                    <span className={isReconstructed ? 'cards-registration-status is-reconstructed' : hasPartialReconstruction ? 'cards-registration-status is-partial' : 'cards-registration-status'}>{isReconstructed ? 'Reconstruída' : hasPartialReconstruction ? 'Em curso' : closed && item.closedPaidConfirmed ? 'Saldo confirmado' : 'Por reconstruir'}</span>
                  </div>
                  <div className="cards-registration-invoice-header-actions">
                    <strong>{money(cents(item.amount))}</strong>
                    <button type="button" className="cards-registration-invoice-toggle" aria-label={expanded ? `Recolher ${monthLabel}` : `Expandir ${monthLabel}`} aria-expanded={expanded} onClick={() => setExpandedInvoice(expanded ? null : index)}>
                      <span className={expanded ? 'is-open' : ''} aria-hidden="true" />
                    </button>
                    {!card ? <button
                      type="button"
                      className="cards-registration-remove-invoice"
                      aria-label={detailsTotal > 0 ? `Não é possível remover ${item.period}: existem valores reconstruídos` : `Remover fatura ${item.period}`}
                      title={detailsTotal > 0 ? 'Não é possível remover: esta fatura contém compras ou prestações reconstruídas.' : 'Remover fatura'}
                      onClick={() => {
                        if (detailsTotal > 0 || distributions.length === 1) return
                        setDistributions((items) => items.filter((_, itemIndex) => itemIndex !== index))
                        setReconstructions((items) => items.filter((entry) => entry.invoice_month !== item.period))
                        setExpandedInvoice(null)
                      }}
                      disabled={distributions.length === 1 || detailsTotal > 0}
                    >×</button> : null}
                  </div>
                </div>
                {expanded ? <div className="cards-registration-invoice-body">
                  <label className="cards-registration-invoice-value-label">Valor em dívida
                    <span className="cards-registration-invoice-input">
                      <input aria-label={`Valor ainda em dívida em ${item.period}`} type="number" min={card ? item.minimumAmount ?? '0' : '0.01'} step="0.01" value={item.amount} onChange={(event) => updateDistribution(index, { amount: event.target.value })} onBlur={() => { if (!card) requestClosedInvoiceConfirmation(index) }} disabled={Boolean(card && item.locked)} required />
                      <span>€</span>
                    </span>
                  </label>
                  {card && item.minimumAmount ? <small className={cents(item.amount) < cents(item.minimumAmount) ? 'cards-registration-minimum is-invalid' : 'cards-registration-minimum'}>Mínimo protegido: {money(cents(item.minimumAmount))}{cents(item.amount) < cents(item.minimumAmount) ? ` · Abaixo do mínimo protegido de ${money(cents(item.minimumAmount))}` : ''}</small> : null}
                  {detailsTotal > invoiceTotal ? <p className="cards-payment-error" role="alert">As compras identificadas ultrapassam o valor desta fatura.</p> : null}
                  <div className="cards-registration-invoice-footer">
                    <span>{details.length ? `${details.length} reconstrução(ões)` : 'Nenhuma reconstrução'}</span>
                    <button type="button" onClick={() => openReconstruction(item.period)} disabled={!item.period || cents(item.amount) <= 0 || Boolean(item.locked) || (closed && !item.closedPaidConfirmed)}>{details.length ? 'Ver reconstruções' : 'Reconstruir fatura'}</button>
                  </div>
                </div> : null}
              </section>
            })}
            {!card ? <button
                    type="button"
                    className="cards-registration-remove-invoice"
                    aria-label={detailsTotal > 0 ? `Não é possível remover ${item.period}: existem valores reconstruídos` : `Remover fatura ${item.period}`}
                    title={detailsTotal > 0 ? 'Não é possível remover: esta fatura contém compras ou prestações reconstruídas.' : 'Remover fatura'}
                    onClick={() => {
                      if (detailsTotal > 0 || distributions.length === 1) return
                      setDistributions((items) => items.filter((_, itemIndex) => itemIndex !== index))
                      setReconstructions((items) => items.filter((entry) => entry.invoice_month !== item.period))
                    }}
                    disabled={distributions.length === 1 || detailsTotal > 0}
                  >×</button> : null}
                </div>
                {card && item.minimumAmount ? <small className="cards-payment-note">Mínimo protegido: {money(cents(item.minimumAmount))}</small> : null}
                <div className="cards-registration-invoice-actions">
                  <input aria-label={`Valor ainda em dívida em ${item.period}`} type="number" min={card ? item.minimumAmount ?? '0' : '0.01'} step="0.01" value={item.amount} onChange={(event) => updateDistribution(index, { amount: event.target.value })} onBlur={() => { if (!card) requestClosedInvoiceConfirmation(index) }} disabled={Boolean(card && item.locked)} required />
                  <button type="button" onClick={() => openReconstruction(item.period)} disabled={!item.period || cents(item.amount) <= 0 || Boolean(item.locked) || (closed && !item.closedPaidConfirmed)}>{details.length ? 'Ver / editar' : 'Reconstruir'}</button>
                </div>
                <div className="cards-registration-progress" role="progressbar" aria-label={`Reconstrução da fatura ${item.period}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
                  <span className={progress >= 100 ? 'is-complete' : progress > 0 ? 'is-partial' : ''} style={{ width: `${progress}%` }} />
                </div>
                {detailsTotal > invoiceTotal ? <p className="cards-payment-error" role="alert">As compras identificadas ultrapassam o valor desta fatura.</p> : null}
              </section>
            })}
            {!card ? <button
              type="button"
              className="cards-registration-add"
              onClick={() => {
                if (distributed >= declared) return
                setDistributions((items) => [...items, { period: nextInvoiceMonth(items), amount: '' }])
              }}
              disabled={distributed >= declared}
              title={distributed >= declared ? 'Todo o saldo em dívida já foi distribuído.' : undefined}
            >Adicionar próxima fatura</button> : null}
            {!hasUniqueMonths ? <p className="cards-payment-error" role="alert">Cada mês só pode ser distribuído uma vez.</p> : null}
            <p className={exactDistribution ? 'cards-registration-total is-valid' : 'cards-registration-total'}>Distribuído: {money(distributed)} · Saldo: {money(declared)}</p>
            <p className="cards-registration-optional-note">A reconstrução é opcional: podes escolher nenhuma, uma ou várias faturas.</p>
          </> : <p>Sem saldo inicial. O cartão ficará pronto para registar novas compras.</p>}
          </>
          {error && !activeMonth ? <p className="cards-payment-error" role="alert">{error}</p> : null}
          <footer>
            <button type="button" onClick={onClose} disabled={saving}>Cancelar</button>
            <button className="cards-advance-payment" type="submit" disabled={saving || !name.trim() || !/^\d+(?:[.,]\d{1,2})?$/.test(creditLimit) || Number(creditLimit.replace(',', '.')) <= 0 || ((hasOpeningBalance || Boolean(card?.opening_balance)) && (!exactDistribution || reconstructions.some((entry) => entry.items.reduce((sum, item) => sum + cents(item.current_amount), 0) > cents(distributions.find((distribution) => distribution.period === entry.invoice_month)?.amount ?? '0'))))}>{saving ? 'A guardar…' : card ? 'Guardar alterações' : 'Registar cartão'}</button>
          </footer>
        </div>
      </form>
    </div>

    {closedInvoiceConfirmation ? createPortal(<div className="cards-closed-invoice-backdrop" role="presentation">
      <section className="cards-closed-invoice-dialog" role="alertdialog" aria-modal="true" aria-labelledby="cards-closed-invoice-title" aria-describedby="cards-closed-invoice-description">
        <header><span aria-hidden="true">ⓘ</span><h2 id="cards-closed-invoice-title">Esta fatura já está fechada.</h2></header>
        <p id="cards-closed-invoice-description">Confirmas que <strong>{money(cents(closedInvoiceConfirmation.amount))}</strong> é o saldo que ainda falta pagar nesta fatura?</p>
        <footer>
          <button type="button" className="cards-closed-invoice-confirm" onClick={confirmClosedInvoiceUnpaid}>Sim, manter este saldo em dívida</button>
          <button type="button" className="cards-closed-invoice-paid" onClick={excludeClosedInvoiceAsPaid}>Não, este valor já foi pago</button>
        </footer>
      </section>
    </div>, document.body) : null}

    {activeMonth ? createPortal(<div className="cards-reconstruction-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setActiveMonth(null) }}>
      <section className="cards-reconstruction-modal" role="dialog" aria-modal="true" aria-labelledby="cards-reconstruction-title">
        <header>
          <div className="cards-reconstruction-heading">
            <h2 id="cards-reconstruction-title">Reconstruir fatura</h2>
            <span className="cards-reconstruction-month">
              <span aria-hidden="true">▦</span>
              {new Date(`${activeMonth}-01T12:00:00`).toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' })}
            </span>
          </div>
          <button type="button" aria-label="Fechar reconstrução" onClick={() => setActiveMonth(null)}>×</button>
        </header>
        <div className="cards-reconstruction-body">
          <section className="cards-reconstruction-summary">
            <div className="cards-reconstruction-balance">
              <span>POR IDENTIFICAR</span>
              <strong>{money(availableToIdentify)}</strong>
            </div>
            <div className="cards-reconstruction-progress" aria-hidden="true"><span style={{ width: `${activeDistribution && cents(activeDistribution.amount) > 0 ? Math.min(100, alreadyIdentified / cents(activeDistribution.amount) * 100) : 0}%` }} /></div>
            <p>Identificado: {money(alreadyIdentified)} de {money(cents(activeDistribution?.amount ?? '0'))}</p>
          </section>
          <section className="cards-reconstruction-items" aria-label="Compras identificadas">
            <strong>Compras identificadas <span>{activeItems.length}</span></strong>
            {activeItems.map((item, index) => <article key={`${item.description}-${index}`}>
              <div><strong>{item.description}</strong><span>{item.installments_count > 1 ? `${item.current_installment_number}/${item.installments_count} prestações` : 'Compra única'}</span></div>
              <strong>{money(cents(item.current_amount))}</strong>
              <button type="button" aria-label={`Remover ${item.description}`} onClick={() => removeReconstruction(item.source_invoice_month, item.source_item_index)}>×</button>
            </article>)}
            {activeItems.length === 0 ? <p>Nenhuma compra identificada.</p> : null}
          </section>
          {availableToIdentify > 0 ? <section className="cards-reconstruction-add-section">
            <div className="cards-reconstruction-section-heading">
              <strong>Adicionar compra</strong>
              <div className="cards-reconstruction-kind" role="group" aria-label="Tipo de compra">
                <button type="button" className={purchaseKind === 'SINGLE' ? 'is-selected' : ''} onClick={() => setPurchaseKind('SINGLE')}>Única</button>
                <button type="button" className={purchaseKind === 'INSTALLMENT' ? 'is-selected' : ''} onClick={() => setPurchaseKind('INSTALLMENT')}>Parcelada</button>
              </div>
            </div>
            <label>Descrição<input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={180} placeholder="Ex.: Telemóvel" /></label>
            {purchaseKind === 'INSTALLMENT' ? <>
              <label>Valor da prestação nesta fatura<input type="number" min="0.01" step="0.01" value={currentInstallmentAmount} onChange={(event) => {
                const nextAmount = event.target.value
                setCurrentInstallmentAmount(nextAmount)
                const nextTotal = (cents(nextAmount) * Math.max(2, Number(installmentsCount) || 2) / 100).toFixed(2)
                setPurchaseAmount(nextTotal)
                setSchedule(buildSchedule(nextTotal, Number(installmentsCount), Number(currentInstallment), nextAmount))
              }} /></label>
              <div className="cards-registration-days">
                <label>Prestações<input type="number" min="2" step="1" value={installmentsCount} onChange={(event) => {
                  const nextCount = event.target.value
                  setInstallmentsCount(nextCount)
                  if (nextCount && Number.isInteger(Number(nextCount)) && Number(nextCount) >= 2) {
                    const parsedCount = Number(nextCount)
                    const nextPosition = Math.min(Math.max(1, Number(currentInstallment) || 1), parsedCount)
                    setCurrentInstallment(String(nextPosition))
                    const nextTotal = (cents(currentInstallmentAmount) * parsedCount / 100).toFixed(2)
                    setPurchaseAmount(nextTotal)
                    setSchedule(buildSchedule(nextTotal, parsedCount, nextPosition, currentInstallmentAmount))
                  } else setSchedule([])
                }} /></label>
                <label>N.º nesta fatura<input type="number" min="1" step="1" max={installmentsCount} value={currentInstallment} onChange={(event) => {
                  const nextPosition = event.target.value
                  setCurrentInstallment(nextPosition)
                  setSchedule(buildSchedule(purchaseAmount, Number(installmentsCount), Number(nextPosition), currentInstallmentAmount))
                }} /></label>
              </div>
              <p className="cards-reconstruction-hint">Prestação {currentIndex}/{count}</p>
            </> : <label>Valor nesta fatura<input type="number" min="0.01" step="0.01" value={purchaseAmount} onChange={(event) => setPurchaseAmount(event.target.value)} /></label>}
            {purchaseKind === 'INSTALLMENT' ? <p className="cards-reconstruction-estimated-total">Total estimado da compra <strong>{money(cents(purchaseAmount))}</strong></p> : null}
            {error && activeMonth ? <p className="cards-payment-error" role="alert">{error}</p> : null}
            {!futureScheduleFits ? <p className="cards-payment-error" role="alert">Uma ou mais prestações futuras ultrapassam o saldo distribuído nas respetivas faturas. Ajusta primeiro a distribuição do saldo inicial.</p> : null}
            <button type="button" className="cards-reconstruction-add-button" disabled={!isDraftValid || cents(currentScheduleAmount) > availableToIdentify} onClick={addReconstruction}>＋ Adicionar compra</button>
          </section> : <p className="cards-reconstruction-complete" role="status">Saldo totalmente reconstruído.</p>}        </div>
        <footer className="cards-reconstruction-footer">
          <button type="button" className="cards-advance-payment" onClick={() => setActiveMonth(null)}>Guardar reconstrução</button>
        </footer>
      </section>
    </div>, document.body) : null}
  </>
}
