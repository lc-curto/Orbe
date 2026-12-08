import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { createCard, type CreateCardInput } from '../../../api/finance'

type Props = { onClose: () => void; onCreated: () => void }
type Distribution = { period: string; amount: string }
type ScheduleItem = { number: number; amount: string }
type ReconstructionItem = {
  description: string
  purchase_amount: string
  installments_count: number
  current_installment_number: number
  current_amount: string
  schedule: ScheduleItem[]
}
type Reconstruction = { invoice_month: string; items: ReconstructionItem[] }

function InvoiceMonthPicker({ value, maxMonth, onChange }: { value: string; maxMonth: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false)
  const [year, setYear] = useState(() => Number(value.slice(0, 4)) || Number(maxMonth.slice(0, 4)))
  const [position, setPosition] = useState({ top: 0, left: 0, width: 270 })
  const triggerRef = useRef<HTMLButtonElement>(null)
  const monthNames = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
  const [selectedYear, selectedMonth] = value.split('-').map(Number)
  const [maxYear] = maxMonth.split('-').map(Number)
  const label = value ? new Intl.DateTimeFormat('pt-PT', { month: 'long', year: 'numeric' }).format(new Date(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, 1)) : 'Selecionar mês'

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
      <button ref={triggerRef} type="button" className="cards-month-picker-trigger" aria-haspopup="dialog" aria-expanded={open} onClick={() => {
        if (!open) { setYear(selectedYear || maxYear); setOpen(true) } else setOpen(false)
      }}>
        <span>{label}</span><span aria-hidden="true">▦</span>
      </button>
    </div>
    {open ? createPortal(<div className="cards-month-picker-popover" role="dialog" aria-label="Escolher mês da fatura" style={{ position: 'fixed', top: position.top, left: position.left, width: position.width, zIndex: 2147483647 }}>
      <header>
        <button type="button" aria-label="Ano anterior" onClick={() => setYear((current) => current - 1)}>‹</button>
        <strong>{year}</strong>
        <button type="button" aria-label="Ano seguinte" disabled={year >= maxYear} onClick={() => setYear((current) => Math.min(maxYear, current + 1))}>›</button>
      </header>
      <div className="cards-month-picker-grid">
        {monthNames.map((month, index) => {
          const number = index + 1
          const key = `${year}-${String(number).padStart(2, '0')}`
          const disabled = key > maxMonth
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

function money(cents: number): string {
  return (cents / 100).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' })
}

function cents(value: string): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0
}

function previousInvoiceMonth(periods: Distribution[]): string {
  const valid = periods.map((item) => item.period).filter(Boolean).sort()
  const anchor = valid[0] ?? currentInvoiceMonth()
  const [year, month] = anchor.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 2, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

function installmentMonthLabel(invoiceMonth: string, currentNumber: number, installmentNumber: number): string {
  const [year, month] = invoiceMonth.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1 + installmentNumber - currentNumber, 1))
  return new Intl.DateTimeFormat('pt-PT', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date)
}

function buildSchedule(total: string, count: number): ScheduleItem[] {
  const totalCents = cents(total)
  if (count < 1 || totalCents < count) return []
  const base = Math.floor(totalCents / count)
  const remainder = totalCents % count
  return Array.from({ length: count }, (_, index) => ({
    number: index + 1,
    amount: ((base + (index < remainder ? 1 : 0)) / 100).toFixed(2),
  }))
}

export function CardRegistrationForm({ onClose, onCreated }: Props) {
  const [name, setName] = useState('')
  const [creditLimit, setCreditLimit] = useState('')
  const [closingDay, setClosingDay] = useState('20')
  const [dueDay, setDueDay] = useState('5')
  const [openingBalance, setOpeningBalance] = useState('0.00')
  const [distributions, setDistributions] = useState<Distribution[]>([{ period: currentInvoiceMonth(), amount: '' }])
  const [reconstructions, setReconstructions] = useState<Reconstruction[]>([])
  const [activeMonth, setActiveMonth] = useState<string | null>(null)
  const [description, setDescription] = useState('')
  const [purchaseAmount, setPurchaseAmount] = useState('200.00')
  const [purchaseKind, setPurchaseKind] = useState<'SINGLE' | 'INSTALLMENT'>('INSTALLMENT')
  const [installmentsCount, setInstallmentsCount] = useState('4')
  const [currentInstallment, setCurrentInstallment] = useState('2')
  const [currentAmount, setCurrentAmount] = useState('50.00')
  const [schedule, setSchedule] = useState<ScheduleItem[]>(buildSchedule('200.00', 4))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const distributed = useMemo(() => distributions.reduce((sum, item) => sum + cents(item.amount), 0), [distributions])
  const declared = cents(openingBalance)
  const hasOpeningBalance = declared > 0
  const hasUniqueMonths = new Set(distributions.map((item) => item.period).filter(Boolean)).size === distributions.length
  const exactDistribution = hasOpeningBalance && distributed === declared && hasUniqueMonths && distributions.every((item) => item.period && cents(item.amount) > 0)
  const activeDistribution = distributions.find((item) => item.period === activeMonth)
  const activeItems = reconstructions.find((item) => item.invoice_month === activeMonth)?.items ?? []
  const alreadyIdentified = activeItems.reduce((sum, item) => sum + cents(item.current_amount), 0)
  const availableToIdentify = Math.max(0, cents(activeDistribution?.amount ?? '0') - alreadyIdentified)
  const scheduleTotal = schedule.reduce((sum, item) => sum + cents(item.amount), 0)
  const scheduleValid = schedule.length === Number(installmentsCount) && schedule.every((item) => cents(item.amount) > 0) && scheduleTotal === cents(purchaseAmount)
  const currentIndex = Number(currentInstallment)
  const count = purchaseKind === 'SINGLE' ? 1 : Number(installmentsCount)
  const isDraftValid = description.trim().length > 0 && cents(purchaseAmount) > 0 &&
    (purchaseKind === 'SINGLE' || (Number.isInteger(count) && count >= 2 && Number.isInteger(currentIndex) && currentIndex >= 1 && currentIndex <= count && scheduleValid && cents(currentAmount) > 0 && cents(currentAmount) <= cents(schedule.find((item) => item.number === currentIndex)?.amount ?? '0')))

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !saving) {
        if (activeMonth) setActiveMonth(null)
        else onClose()
      }
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [activeMonth, onClose, saving])

  function updateDistribution(index: number, patch: Partial<Distribution>) {
    setDistributions((items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item))
    if (patch.period !== undefined && patch.period !== distributions[index]?.period) {
      setReconstructions((items) => items.filter((entry) => entry.invoice_month !== distributions[index]?.period))
    }
  }

  function openReconstruction(period: string) {
    setActiveMonth(period)
    setDescription('')
    setPurchaseAmount('200.00')
    setPurchaseKind('INSTALLMENT')
    setInstallmentsCount('4')
    setCurrentInstallment('2')
    setCurrentAmount('50.00')
    setSchedule(buildSchedule('200.00', 4))
    setError('')
  }

  function updateSchedule(number: number, amount: string) {
    setSchedule((items) => items.map((item) => item.number === number ? { ...item, amount } : item))
  }

  function addReconstruction() {
    if (!activeMonth || !isDraftValid) return
    const amount = purchaseKind === 'SINGLE' ? purchaseAmount : currentAmount
    if (cents(amount) > availableToIdentify) {
      setError('O valor em dívida nesta fatura ultrapassa o saldo ainda não identificado.')
      return
    }
    const item: ReconstructionItem = {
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
    setActiveMonth(null)
    setError('')
  }

  function removeReconstruction(period: string, index: number) {
    setReconstructions((items) => items
      .map((entry) => entry.invoice_month === period ? { ...entry, items: entry.items.filter((_, itemIndex) => itemIndex !== index) } : entry)
      .filter((entry) => entry.items.length > 0))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError('')
    try {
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
      onCreated()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível registar o cartão.')
    } finally {
      setSaving(false)
    }
  }

  return <>
    <div className="cards-payment-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving && !activeMonth) onClose() }}>
      <form className="cards-payment-modal" role="dialog" aria-modal="true" onSubmit={(event) => void submit(event)} aria-labelledby="card-registration-title">
        <header>
          <h2 id="card-registration-title">Novo cartão</h2>
          <button type="button" aria-label="Fechar" onClick={onClose} disabled={saving}>×</button>
        </header>
        <div className="cards-payment-modal-scroll">
          <label>Nome do cartão<input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required autoFocus /></label>
          <label>Limite de crédito (€)<input type="number" min="0.01" step="0.01" value={creditLimit} onChange={(event) => setCreditLimit(event.target.value)} required /></label>
          <div className="cards-registration-days">
            <label>Dia de fecho<input type="number" min="1" max="31" value={closingDay} onChange={(event) => setClosingDay(event.target.value)} required /></label>
            <label>Dia de vencimento<input type="number" min="1" max="31" value={dueDay} onChange={(event) => setDueDay(event.target.value)} required /></label>
          </div>
          <label>Saldo total ainda em dívida (€)<input type="number" min="0" step="0.01" value={openingBalance} onChange={(event) => setOpeningBalance(event.target.value)} required /></label>
          {hasOpeningBalance ? <>
            <p>Distribui o saldo em dívida pelas faturas não totalmente pagas.</p>
            {distributions.map((item, index) => {
              const details = reconstructions.find((entry) => entry.invoice_month === item.period)?.items ?? []
              const detailsTotal = details.reduce((sum, entry) => sum + cents(entry.current_amount), 0)
              return <section className="cards-registration-invoice" key={index}>
                <div className="cards-registration-distribution">
                  <label>Mês da fatura<InvoiceMonthPicker value={item.period} maxMonth={currentInvoiceMonth(closingDay)} onChange={(period) => updateDistribution(index, { period })} /></label>
                  <label>Valor ainda em dívida (€)<input type="number" min="0.01" step="0.01" value={item.amount} onChange={(event) => updateDistribution(index, { amount: event.target.value })} required /></label>
                  <button type="button" aria-label="Remover fatura" onClick={() => {setDistributions((items) => items.filter((_, itemIndex) => itemIndex !== index));setReconstructions((items) => items.filter((entry) => entry.invoice_month !== item.period))}} disabled={distributions.length === 1}>×</button>
                </div>
                <div className="cards-registration-reconstruction-row">
                  <span>{details.length ? `${details.length} compra(s) · ${money(detailsTotal)} identificados` : 'Reconstrução opcional'}</span>
                  <button type="button" onClick={() => openReconstruction(item.period)} disabled={!item.period || cents(item.amount) <= 0}>Reconstruir fatura</button>
                </div>
                {details.map((entry, itemIndex) => <div className="cards-registration-saved-item" key={`${item.period}-${itemIndex}`}>
                  <span>{entry.description} · {entry.installments_count > 1 ? `${entry.current_installment_number}/${entry.installments_count}` : 'Compra única'}</span>
                  <strong>{money(cents(entry.current_amount))}</strong>
                  <button type="button" aria-label={`Remover ${entry.description}`} onClick={() => removeReconstruction(item.period, itemIndex)}>×</button>
                </div>)}
                {detailsTotal > cents(item.amount) ? <p className="cards-payment-error" role="alert">As compras identificadas ultrapassam o valor desta fatura.</p> : null}
              </section>
            })}
            <button type="button" className="cards-registration-add" onClick={() => setDistributions((items) => [...items, { period: previousInvoiceMonth(items), amount: '' }])}>Adicionar fatura anterior</button>
            {!hasUniqueMonths ? <p className="cards-payment-error" role="alert">Cada mês só pode ser distribuído uma vez.</p> : null}
            <p className={exactDistribution ? 'cards-registration-total is-valid' : 'cards-registration-total'}>Distribuído: {money(distributed)} · Saldo: {money(declared)}</p>
            <p className="cards-registration-optional-note">A reconstrução é opcional: podes escolher nenhuma, uma ou várias faturas.</p>
          </> : <p>Sem saldo inicial. O cartão ficará pronto para registar novas compras.</p>}
          {error && !activeMonth ? <p className="cards-payment-error" role="alert">{error}</p> : null}
          <footer>
            <button type="button" onClick={onClose} disabled={saving}>Cancelar</button>
            <button className="cards-advance-payment" type="submit" disabled={saving || !name.trim() || Number(creditLimit) <= 0 || (hasOpeningBalance && (!exactDistribution || reconstructions.some((entry) => entry.items.reduce((sum, item) => sum + cents(item.current_amount), 0) > cents(distributions.find((distribution) => distribution.period === entry.invoice_month)?.amount ?? '0'))))}>{saving ? 'A guardar…' : 'Registar cartão'}</button>
          </footer>
        </div>
      </form>
    </div>

    {activeMonth ? createPortal(<div className="cards-reconstruction-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setActiveMonth(null) }}>
      <section className="cards-reconstruction-modal" role="dialog" aria-modal="true" aria-labelledby="cards-reconstruction-title">
        <header>
          <div><h2 id="cards-reconstruction-title">Reconstruir fatura</h2><p>{activeMonth}</p></div>
          <button type="button" aria-label="Fechar reconstrução" onClick={() => setActiveMonth(null)}>×</button>
        </header>
        <div className="cards-reconstruction-body">
          <div className="cards-reconstruction-balance">
            <span>Saldo ainda não identificado nesta fatura</span>
            <strong>{money(availableToIdentify)}</strong>
          </div>
          <div className="cards-reconstruction-kind" role="group" aria-label="Tipo de compra">
            <button type="button" className={purchaseKind === 'SINGLE' ? 'is-selected' : ''} onClick={() => setPurchaseKind('SINGLE')}>Compra única</button>
            <button type="button" className={purchaseKind === 'INSTALLMENT' ? 'is-selected' : ''} onClick={() => setPurchaseKind('INSTALLMENT')}>Parcelada</button>
          </div>
          <label>Descrição<input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={180} placeholder="Ex.: Telemóvel" /></label>
          <label>Valor original da compra (€)<input type="number" min="0.01" step="0.01" value={purchaseAmount} onChange={(event) => {setPurchaseAmount(event.target.value);if (purchaseKind === 'INSTALLMENT') setSchedule(buildSchedule(event.target.value, Number(installmentsCount)))}} /></label>
          {purchaseKind === 'INSTALLMENT' ? <>
            <div className="cards-registration-days">
              <label>Total de prestações<input type="number" min="2" step="1" value={installmentsCount} onChange={(event) => {setInstallmentsCount(event.target.value);setSchedule(buildSchedule(purchaseAmount, Number(event.target.value)))}} /></label>
              <label>Prestação nesta fatura<input type="number" min="1" step="1" max={installmentsCount} value={currentInstallment} onChange={(event) => setCurrentInstallment(event.target.value)} /></label>
            </div>
            <label>Valor ainda em dívida nesta fatura (€)<input type="number" min="0.01" step="0.01" value={currentAmount} onChange={(event) => setCurrentAmount(event.target.value)} /></label>
            <p className="cards-reconstruction-hint">O calendário é sugerido automaticamente. As prestações anteriores ficam apenas como histórico; a prestação atual é reconciliada com esta fatura e as seguintes ficam guardadas no calendário da compra; não criam novos lançamentos neste cadastro.</p>
            <div className="cards-reconstruction-schedule">
              <strong>Calendário da compra</strong>
              {schedule.map((item) => <div key={item.number} className={item.number < currentIndex ? 'is-historical' : item.number === currentIndex ? 'is-current' : 'is-future'}>
                <span>Prestação {item.number}/{count} · {installmentMonthLabel(activeMonth, currentIndex, item.number)}{item.number < currentIndex ? ' · Histórico' : item.number === currentIndex ? ' · Atual' : ' · Futura'}</span>
                <label className="visually-hidden" htmlFor={`schedule-${item.number}`}>Valor da prestação {item.number}</label>
                <input id={`schedule-${item.number}`} type="number" min="0.01" step="0.01" value={item.amount} onChange={(event) => updateSchedule(item.number, event.target.value)} />
              </div>)}
              <span className={scheduleValid ? 'is-valid' : 'is-invalid'}>Total do calendário: {money(scheduleTotal)} · Compra: {money(cents(purchaseAmount))}</span>
            </div>
          </> : <p className="cards-reconstruction-hint">O valor integral da compra será identificado nesta fatura. Não serão criadas prestações futuras.</p>}
          {error && activeMonth ? <p className="cards-payment-error" role="alert">{error}</p> : null}
        </div>
        <footer>
          <button type="button" onClick={() => setActiveMonth(null)}>Cancelar</button>
          <button type="button" className="cards-advance-payment" disabled={!isDraftValid || cents(purchaseKind === 'SINGLE' ? purchaseAmount : currentAmount) > availableToIdentify} onClick={addReconstruction}>Adicionar compra</button>
        </footer>
      </section>
    </div>, document.body) : null}
  </>
}
