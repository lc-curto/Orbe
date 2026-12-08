import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { createCard, type CreateCardInput } from '../../../api/finance'

type Props = {
  onClose: () => void
  onCreated: () => void
}

type Distribution = { period: string; amount: string }

function currentMonth(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

export function CardRegistrationForm({ onClose, onCreated }: Props) {
  const [name, setName] = useState('')
  const [creditLimit, setCreditLimit] = useState('')
  const [closingDay, setClosingDay] = useState('20')
  const [dueDay, setDueDay] = useState('5')
  const [openingBalance, setOpeningBalance] = useState('0.00')
  const [distributions, setDistributions] = useState<Distribution[]>([{ period: currentMonth(), amount: '' }])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const distributed = useMemo(() => distributions.reduce((sum, item) => sum + Math.round(Number(item.amount || 0) * 100), 0), [distributions])
  const declared = Math.round(Number(openingBalance || 0) * 100)
  const hasOpeningBalance = declared > 0
  const hasUniqueMonths = new Set(distributions.map((item) => item.period).filter(Boolean)).size === distributions.length
  const exactDistribution = hasOpeningBalance && distributed === declared && hasUniqueMonths && distributions.every((item) => item.period && Number(item.amount) > 0)

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !saving) onClose()
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [onClose, saving])

  function updateDistribution(index: number, patch: Partial<Distribution>) {
    setDistributions((items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item))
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
      }
      await createCard(payload)
      onCreated()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível registar o cartão.')
    } finally {
      setSaving(false)
    }
  }

  return <div className="cards-payment-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose() }}>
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
        <label>Saldo em dívida na data de cadastro (€)<input type="number" min="0" step="0.01" value={openingBalance} onChange={(event) => setOpeningBalance(event.target.value)} required /></label>
        {hasOpeningBalance ? <>
          <p>Distribua o saldo pelas faturas em que a dívida já existe. A soma deve corresponder exatamente ao saldo declarado.</p>
          {distributions.map((item, index) => <div className="cards-registration-distribution" key={index}>
            <label>Mês da fatura<input type="month" value={item.period} onChange={(event) => updateDistribution(index, { period: event.target.value })} required /></label>
            <label>Valor (€)<input type="number" min="0.01" step="0.01" value={item.amount} onChange={(event) => updateDistribution(index, { amount: event.target.value })} required /></label>
            <button type="button" aria-label="Remover fatura" onClick={() => setDistributions((items) => items.filter((_, itemIndex) => itemIndex !== index))} disabled={distributions.length === 1}>×</button>
          </div>)}
          <button type="button" className="cards-registration-add" onClick={() => setDistributions((items) => [...items, { period: '', amount: '' }])}>Adicionar fatura</button>
          {!hasUniqueMonths ? <p className="cards-payment-error" role="alert">Cada mês só pode ser distribuído uma vez.</p> : null}
          <p className={exactDistribution ? 'cards-registration-total is-valid' : 'cards-registration-total'}>Distribuído: {(distributed / 100).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' })} · Saldo: {(declared / 100).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' })}</p>
        </> : <p>Sem saldo inicial. O cartão ficará pronto para registar novas compras.</p>}
        {error ? <p className="cards-payment-error" role="alert">{error}</p> : null}
        <footer>
          <button type="button" onClick={onClose} disabled={saving}>Cancelar</button>
          <button className="cards-advance-payment" type="submit" disabled={saving || !name.trim() || Number(creditLimit) <= 0 || (hasOpeningBalance && !exactDistribution)}>{saving ? 'A guardar…' : 'Registar cartão'}</button>
        </footer>
      </div>
    </form>
  </div>
}
