import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { Button, TextField } from '@mui/material'
import { cancelOpeningBalanceReconstruction, createCard, createCardOpeningBalance, createCardOpeningBalanceReconstruction, fetchCard, updateCard, updateCardOpeningBalance, type CreateCardInput } from '../../../api/finance'
import type { Card } from '../../../api/types'
import { CardOpeningBalanceReconstructionForm, type CardReconstructionDraft } from './CardOpeningBalanceReconstructionForm'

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
      amount: normalizeMoneyInput(item.current_amount),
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
      <Button ref={triggerRef} type="button" className="cards-month-picker-trigger" aria-label={`Alterar mês da fatura: ${label}`} title="Clicar para alterar o mês da fatura" aria-haspopup="dialog" aria-expanded={open} onClick={() => {
        if (!open) { setYear(selectedYear || Number(maxMonth.slice(0, 4))); setOpen(true) } else setOpen(false)
      }}>
        <span className="cards-month-picker-value">
          <span className="cards-month-picker-label">{label}</span>
          <span className="cards-month-picker-chevron" aria-hidden="true" />
        </span>
      </Button>
    </div>
    {open ? createPortal(<div className="cards-month-picker-popover" role="dialog" aria-label="Escolher mês da fatura" style={{ position: 'fixed', top: position.top, left: position.left, width: position.width, zIndex: 2147483647 }}>
      <header>
        <Button type="button" aria-label="Ano anterior" onClick={() => setYear((current) => current - 1)}>‹</Button>
        <strong>{year}</strong>
        <Button type="button" aria-label="Ano seguinte" onClick={() => setYear((current) => current + 1)}>›</Button>
      </header>
      <div className="cards-month-picker-grid">
        {monthNumbers.map((month, index) => {
          const number = index + 1
          const key = `${year}-${String(number).padStart(2, '0')}`
          const disabled = false
          const selected = year === selectedYear && number === selectedMonth
          return <Button key={key} type="button" disabled={disabled} aria-pressed={selected} className={selected ? 'is-selected' : ''} onClick={() => { onChange(key); setOpen(false) }}>{month}</Button>
        })}
      </div>
      <footer><Button type="button" onClick={() => { onChange(''); setOpen(false) }}>Limpar</Button><Button type="button" onClick={() => { onChange(maxMonth); setOpen(false) }}>Este mês</Button></footer>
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

function normalizeMoneyInput(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return ''
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed.toFixed(2) : ''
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


export function CardRegistrationForm({ onClose, onCreated, card }: Props) {
  const [name, setName] = useState(card?.name ?? '')
  const [creditLimit, setCreditLimit] = useState(() => normalizeMoneyInput(card?.credit_limit ?? ''))
  const [closingDay, setClosingDay] = useState(card ? String(card.closing_day) : '')
  const [dueDay, setDueDay] = useState(card ? String(card.due_day) : '')
  const [openingBalance, setOpeningBalance] = useState(() => card ? normalizeMoneyInput(card.opening_balance?.current_amount ?? card.opening_balance?.declared_amount ?? '') : '')
  const [distributions, setDistributions] = useState<Distribution[]>(() => initialDistributions(card))
  const [reconstructions, setReconstructions] = useState<Reconstruction[]>(() => initialReconstructions(card))
  const [activeMonth, setActiveMonth] = useState<string | null>(null)
  const [expandedInvoice, setExpandedInvoice] = useState<number | null>(null)
  const [closedInvoiceConfirmation, setClosedInvoiceConfirmation] = useState<{ index: number; period: string; amount: string } | null>(null)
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

  function addNextDistribution() {
    if (declared <= distributed) return
    const period = nextInvoiceMonth(distributions)
    const invoice = card?.invoices?.find((item) => item.period_end.slice(0, 7) === period)
    if (invoice?.cycle_state.toUpperCase() === 'CANCELLED'
      || (invoice && Number(invoice.summary.obligation_amount) > 0 && Number(invoice.summary.open_amount) <= 0)) {
      setError('A próxima fatura já não está elegível para receber esta distribuição.')
      return
    }
    setError('')
    setDistributions((items) => [...items, { period, amount: '0.00', invoiceId: invoice?.id, minimumAmount: '0.00', locked: false, closedPaidConfirmed: true }])
    setExpandedInvoice(distributions.length)
  }
  function openReconstruction(period: string) {
    setActiveMonth(period)
  }

  function validateReconstructionDraft(draft: CardReconstructionDraft): string | null {
    if (!activeMonth) return 'Seleciona uma fatura antes de reconstruir.'
    if (cents(draft.current_amount) > availableToIdentify) {
      return 'O valor desta prestação ultrapassa o saldo ainda não identificado na fatura.'
    }
    for (const installment of draft.schedule) {
      if (installment.number <= draft.current_installment_number) continue
      const period = addMonthsToPeriod(activeMonth, installment.number - draft.current_installment_number)
      const distribution = distributions.find((item) => item.period === period)
      if (!distribution || distribution.locked) {
        return 'Distribui primeiro o saldo pela fatura ' + period + ' para incluir esta prestação futura.'
      }
      const identified = reconstructedItemsForPeriod(period, reconstructions).reduce((sum, item) => sum + cents(item.current_amount), 0)
      if (cents(installment.amount) > Math.max(0, cents(distribution.amount) - identified)) {
        return 'A prestação prevista para ' + period + ' ultrapassa o saldo distribuído nessa fatura.'
      }
    }
    return null
  }

  function addReconstructionDraft(draft: CardReconstructionDraft) {
    if (!activeMonth) return
    const item: ReconstructionItem = {
      id: 'draft-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
      ...draft,
    }
    setReconstructions((items) => {
      const existing = items.find((entry) => entry.invoice_month === activeMonth)
      if (!existing) return [...items, { invoice_month: activeMonth, items: [item] }]
      return items.map((entry) => entry.invoice_month === activeMonth ? { ...entry, items: [...entry.items, item] } : entry)
    })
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
        let updatedCard = card
        if (hasOpeningBalance) {
          const balancePayload = {
            declared_amount: (declared / 100).toFixed(2),
            distributions: distributions
              .filter((item) => item.invoiceId || cents(item.amount) > 0)
              .map((item) => ({ invoice_month: item.period, amount: (cents(item.amount) / 100).toFixed(2) })),
          }
          if (card.opening_balance) {
            await updateCardOpeningBalance(card.id, balancePayload)
            updatedCard = await fetchCard(card.id)
          } else await createCardOpeningBalance(card.id, balancePayload)
        } else if (card.opening_balance) {
          await updateCardOpeningBalance(card.id, {
            declared_amount: '0.00',
            distributions: distributions.map((item) => ({ invoice_month: item.period, amount: '0.00' })),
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
          const invoice = updatedCard.invoices?.find((item) => item.period_end.slice(0, 7) === entry.invoice_month)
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
          <Button type="button" aria-label="Fechar" onClick={onClose} disabled={saving}>×</Button>
        </header>
        <div className="cards-payment-modal-scroll">
          <label><span className="cards-field-label">Nome do cartão <span className="cards-required-indicator" aria-hidden="true">*</span></span><TextField size="small" fullWidth label="Nome do cartão" value={name} onChange={(event) => setName(event.target.value)} slotProps={{ htmlInput: { maxLength: 120 } }} required autoFocus /></label>
          <label><span className="cards-field-label">Limite de crédito (€) <span className="cards-required-indicator" aria-hidden="true">*</span></span><TextField type="number" size="small" fullWidth label="Limite de crédito (€)" placeholder="Ex.: 2500,00" slotProps={{ htmlInput: { min: 0.01, step: 0.01 } }} value={creditLimit} onChange={(event) => setCreditLimit(event.target.value)} required /></label>
          <div className="cards-registration-days">
            <label><span className="cards-field-label">Dia de fecho <span className="cards-required-indicator" aria-hidden="true">*</span></span><TextField type="number" size="small" fullWidth label="Dia de fecho" placeholder="Ex.: 20" slotProps={{ htmlInput: { min: 1, max: 31 } }} value={closingDay} onChange={(event) => updateClosingDay(event.target.value)} required /></label>
            <label><span className="cards-field-label">Dia de vencimento <span className="cards-required-indicator" aria-hidden="true">*</span></span><TextField type="number" size="small" fullWidth label="Dia de vencimento" placeholder="Ex.: 5" slotProps={{ htmlInput: { min: 1, max: 31 } }} value={dueDay} onChange={(event) => setDueDay(event.target.value)} required /></label>
          </div>
          {card ? <p className="cards-payment-note">A alteração do dia de fecho aplica-se depois do ciclo atual. Os movimentos e ciclos já existentes são preservados.</p> : null}
          <>
          <label>Saldo total ainda em dívida (€)<TextField type="number" size="small" fullWidth label="Saldo total ainda em dívida (€)" placeholder="Ex.: 1200,00" slotProps={{ htmlInput: { min: 0, step: 0.01 } }} value={openingBalance} onChange={(event) => setOpeningBalance(event.target.value)} /></label>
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
                ? new Date(`${item.period}-01T12:00:00`).toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' }).replace(/^./, (letter) => letter.toLocaleUpperCase('pt-PT'))
                : 'Selecionar fatura'
              return <section className={`cards-registration-invoice${expanded ? ' is-expanded' : ''}`} key={item.invoiceId ?? item.period ?? index}>
                <div className="cards-registration-invoice-header">
                  <div className="cards-registration-invoice-title">
                    {card ? <span className="cards-registration-invoice-month">{monthLabel}</span> : <InvoiceMonthPicker value={item.period} maxMonth={currentInvoiceMonth(closingDay)} onChange={(period) => updateDistribution(index, { period })} />}
                    <span className={isReconstructed ? 'cards-registration-status is-reconstructed' : hasPartialReconstruction ? 'cards-registration-status is-partial' : 'cards-registration-status'}>{isReconstructed ? 'Reconstruída' : hasPartialReconstruction ? 'Em curso' : closed && item.closedPaidConfirmed ? 'Saldo confirmado' : 'Por reconstruir'}</span>
                  </div>
                  <div className="cards-registration-invoice-header-actions">
                    <strong>{money(cents(item.amount))}</strong>
                    <Button type="button" className="cards-registration-invoice-toggle" aria-label={expanded ? `Recolher ${monthLabel}` : `Expandir ${monthLabel}`} aria-expanded={expanded} onClick={() => setExpandedInvoice(expanded ? null : index)}>
                      <span className={expanded ? 'is-open' : ''} aria-hidden="true" />
                    </Button>
                    {(!card || !item.invoiceId) ? <Button
                      type="button"
                      className="cards-registration-remove-invoice"
                      aria-label={detailsTotal > 0 ? `Não é possível remover ${item.period}: existem valores reconstruídos` : `Remover fatura ${item.period}`}
                      title={detailsTotal > 0 ? 'Não é possível remover: esta fatura contém compras ou prestações reconstruídas.' : 'Remover fatura'}
                      onClick={() => {
                        if (detailsTotal > 0 || (!card && distributions.length === 1) || (card && item.invoiceId)) return
                        setDistributions((items) => items.filter((_, itemIndex) => itemIndex !== index))
                        setReconstructions((items) => items.filter((entry) => entry.invoice_month !== item.period))
                        setExpandedInvoice(null)
                      }}
                      disabled={(!card && distributions.length === 1) || Boolean(card && item.invoiceId) || detailsTotal > 0}
                    >×</Button> : null}
                  </div>
                </div>
                {expanded ? <div className="cards-registration-invoice-body">
                  <label className="cards-registration-invoice-value-label">Valor em dívida
                    <span className="cards-registration-invoice-input">
                      <TextField type="number" size="small" fullWidth label={`Valor ainda em dívida em ${item.period}`} slotProps={{ htmlInput: { min: card ? item.minimumAmount ?? "0" : "0.01", step: 0.01 } }} value={item.amount} onChange={(event) => updateDistribution(index, { amount: event.target.value })} onBlur={() => { if (!card) requestClosedInvoiceConfirmation(index) }} disabled={Boolean(card && item.locked)} required />
                      <span>€</span>
                    </span>
                  </label>
                  {card && item.minimumAmount ? <small className={cents(item.amount) < cents(item.minimumAmount) ? 'cards-registration-minimum is-invalid' : 'cards-registration-minimum'}>Mínimo protegido: {money(cents(item.minimumAmount))}{cents(item.amount) < cents(item.minimumAmount) ? ` · Abaixo do mínimo protegido de ${money(cents(item.minimumAmount))}` : ''}</small> : null}
                  {detailsTotal > invoiceTotal ? <p className="cards-payment-error" role="alert">As compras identificadas ultrapassam o valor desta fatura.</p> : null}
                  <div className="cards-registration-invoice-footer">
                    <span>{details.length ? `${details.length} reconstrução(ões)` : 'Nenhuma reconstrução'}</span>
                    <Button type="button" onClick={() => openReconstruction(item.period)} disabled={!item.period || cents(item.amount) <= 0 || Boolean(item.locked) || (closed && !item.closedPaidConfirmed)}>{details.length ? 'Ver reconstruções' : 'Reconstruir fatura'}</Button>
                  </div>
                </div> : null}
              </section>
            })}
            {declared > distributed ? <Button type="button" className="cards-registration-add" onClick={addNextDistribution}>Adicionar próxima fatura</Button> : null}
            {!hasUniqueMonths ? <p className="cards-payment-error" role="alert">Cada mês só pode ser distribuído uma vez.</p> : null}
            <p className={exactDistribution ? 'cards-registration-total is-valid' : 'cards-registration-total'}>Distribuído: {money(distributed)} · {distributed > declared ? `Excesso: ${money(distributed - declared)}` : `Por distribuir: ${money(declared - distributed)}`}</p>
            <p className="cards-registration-optional-note">A reconstrução é opcional: podes escolher nenhuma, uma ou várias faturas.</p>
          </> : <p>Sem saldo inicial. O cartão ficará pronto para registar novas compras.</p>}
          </>
          {error && !activeMonth ? <p className="cards-payment-error" role="alert">{error}</p> : null}
          <footer>
            <Button type="button" onClick={onClose} disabled={saving}>Cancelar</Button>
            <Button className="cards-advance-payment" type="submit" disabled={saving || !name.trim() || !/^\d+(?:[.,]\d{1,2})?$/.test(creditLimit) || Number(creditLimit.replace(',', '.')) <= 0 || ((hasOpeningBalance || Boolean(card?.opening_balance)) && (!exactDistribution || reconstructions.some((entry) => entry.items.reduce((sum, item) => sum + cents(item.current_amount), 0) > cents(distributions.find((distribution) => distribution.period === entry.invoice_month)?.amount ?? '0'))))}>{saving ? 'A guardar…' : card ? 'Guardar alterações' : 'Registar cartão'}</Button>
          </footer>
        </div>
      </form>
    </div>

    {closedInvoiceConfirmation ? createPortal(<div className="cards-closed-invoice-backdrop" role="presentation">
      <section className="cards-closed-invoice-dialog" role="alertdialog" aria-modal="true" aria-labelledby="cards-closed-invoice-title" aria-describedby="cards-closed-invoice-description">
        <header><span aria-hidden="true">ⓘ</span><h2 id="cards-closed-invoice-title">Esta fatura já está fechada.</h2></header>
        <p id="cards-closed-invoice-description">Confirmas que <strong>{money(cents(closedInvoiceConfirmation.amount))}</strong> é o saldo que ainda falta pagar nesta fatura?</p>
        <footer>
          <Button type="button" className="cards-closed-invoice-confirm" onClick={confirmClosedInvoiceUnpaid}>Sim, manter este saldo em dívida</Button>
          <Button type="button" className="cards-closed-invoice-paid" onClick={excludeClosedInvoiceAsPaid}>Não, este valor já foi pago</Button>
        </footer>
      </section>
    </div>, document.body) : null}

    {activeMonth ? <CardOpeningBalanceReconstructionForm
      key={activeMonth + ':' + availableToIdentify}
      draftMode
      remainingAmount={(availableToIdentify / 100).toFixed(2)}
      draftItems={activeItems.map((item) => ({
        ...item,
        source_invoice_month: item.source_invoice_month,
        source_item_index: item.source_item_index,
      }))}
      onDraftAdd={addReconstructionDraft}
      onDraftRemove={removeReconstruction}
      validateDraft={validateReconstructionDraft}
      onClose={() => setActiveMonth(null)}
    /> : null}
  </>
}
