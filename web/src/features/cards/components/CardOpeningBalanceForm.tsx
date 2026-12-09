import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { createCardOpeningBalance, updateCardOpeningBalance } from '../../../api/finance'
import type { Card } from '../../../api/types'

type Props = {
  card: Card
  onClose: () => void
  onSaved: () => void
  mode?: 'create' | 'edit'
}

type DistributionRow = {
  invoice_id: number
  invoice_month: string
  amount: string
  minimum_amount: string
  locked: boolean
}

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

function formatCents(value: bigint): string {
  return new Intl.NumberFormat('pt-PT').format(value / 100n) + ',' + (value % 100n).toString().padStart(2, '0') + ' €'
}

function displayAmount(value: string | number): string {
  const parsed = cents(String(value))
  return parsed === null ? String(value) : amountFromCents(parsed).replace('.', ',')
}

function minimumProtectedAmount(paidAmount: string, identifiedAmount?: string): string {
  const paid = cents(displayAmount(paidAmount)) ?? 0n
  const identified = cents(displayAmount(identifiedAmount ?? '0')) ?? 0n
  return amountFromCents(paid > identified ? paid : identified).replace('.', ',')
}

function distributionRowsForCard(card: Card, mode: 'create' | 'edit'): DistributionRow[] {
  if (mode === 'edit') {
    return (card.opening_balance?.distributions ?? [])
      .map((distribution) => ({
        invoice_id: distribution.invoice_id,
        invoice_month: distribution.invoice_month ?? '',
        amount: displayAmount(distribution.current_amount),
        minimum_amount: minimumProtectedAmount(distribution.paid_amount, distribution.identified_amount),
        locked: Number(distribution.obligation_amount) > 0 && Number(distribution.open_amount) <= 0,
      }))
      .sort((left, right) => left.invoice_month.localeCompare(right.invoice_month))
  }

  return (card.invoices ?? [])
    .filter((invoice) => {
      const state = invoice.cycle_state.toUpperCase()
      const fullyPaid = Number(invoice.summary.obligation_amount) > 0 && Number(invoice.summary.open_amount) <= 0
      return state !== 'CANCELLED' && !fullyPaid
    })
    .sort((left, right) => left.period_end.localeCompare(right.period_end))
    .map((invoice) => ({
      invoice_id: invoice.id,
      invoice_month: invoice.period_end.slice(0, 7),
      amount: '0,00',
      minimum_amount: '0,00',
      locked: false,
    }))
}

function invoiceLabel(period: string): string {
  const parsed = new Date(period + '-01T12:00:00')
  return Number.isNaN(parsed.getTime())
    ? period
    : new Intl.DateTimeFormat('pt-PT', { month: 'long', year: 'numeric' }).format(parsed)
}

export function CardOpeningBalanceForm({ card, onClose, onSaved, mode = 'edit' }: Props) {
  const [declaredAmount, setDeclaredAmount] = useState(displayAmount(mode === 'edit' ? card.opening_balance?.current_amount ?? card.opening_balance?.declared_amount ?? '0' : '0'))
  const [rows, setRows] = useState<DistributionRow[]>(() => distributionRowsForCard(card, mode))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !saving) onClose()
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [onClose, saving])


  const declaredCents = cents(declaredAmount)
  const distributedCents = useMemo(
    () => rows.reduce<bigint | null>((total, row) => {
      const amount = cents(row.amount)
      return total === null || amount === null ? null : total + amount
    }, 0n),
    [rows],
  )
  const belowProtectedMinimum = rows.some((row) => {
    const amount = cents(row.amount)
    const minimum = cents(row.minimum_amount)
    return amount !== null && minimum !== null && amount < minimum
  })
  const distributionValid = declaredCents !== null && distributedCents !== null && declaredCents === distributedCents && !belowProtectedMinimum

  function updateRow(invoiceId: number, amount: string) {
    setRows((current) => current.map((row) => row.invoice_id === invoiceId && !row.locked ? { ...row, amount } : row))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || !distributionValid || declaredCents === null) return

    setSaving(true)
    setError('')
    try {
      const payload = {
        declared_amount: amountFromCents(declaredCents),
        distributions: rows
          .filter((row) => mode === 'edit' || (cents(row.amount) ?? 0n) > 0n)
          .map((row) => ({
            invoice_id: row.invoice_id,
            amount: amountFromCents(cents(row.amount) ?? 0n),
          })),
      }
      if (mode === 'create') {
        await createCardOpeningBalance(card.id, payload)
      } else {
        await updateCardOpeningBalance(card.id, payload)
      }
      onSaved()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar o saldo inicial.')
    } finally {
      setSaving(false)
    }
  }

  return <>
    <div className="cards-payment-modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !saving) onClose()
    }}>
      <form className="cards-payment-modal cards-opening-balance-modal" role="dialog" aria-modal="true" aria-labelledby="cards-opening-balance-title" onSubmit={(event) => void submit(event)}>
        <header>
          <h2 id="cards-opening-balance-title">{mode === 'create' ? 'Registar saldo inicial' : 'Editar saldo inicial'}</h2>
          <button type="button" aria-label="Fechar" onClick={onClose} disabled={saving}>×</button>
        </header>
        <div className="cards-payment-modal-scroll">
          <label htmlFor="cards-opening-balance-total">Saldo total ainda em dívida (€)</label>
          <input
            id="cards-opening-balance-total"
            type="text"
            autoFocus
            inputMode="decimal"
            value={declaredAmount}
            onChange={(event) => setDeclaredAmount(event.target.value)}
            aria-describedby="cards-opening-balance-help"
            required
          />
          <p className="cards-payment-note" id="cards-opening-balance-help">
            {mode === 'create' ? 'Distribui o saldo pelas faturas existentes ainda elegíveis. Não são criadas faturas históricas.' : 'Ajusta o total e redistribui apenas entre as faturas incluídas no saldo inicial original. Pagamentos, prestações identificadas e ciclos históricos são preservados.'}
          </p>
          <div className="cards-opening-balance-distributions">
            <strong>Distribuição por fatura</strong>
            {rows.map((row) => <label key={row.invoice_id}>
              <span>
                {invoiceLabel(row.invoice_month)}
                {row.locked ? <small>Fatura paga · protegida</small> : cents(row.minimum_amount) !== null && cents(row.minimum_amount)! > 0n ? <small>Mínimo protegido: {formatCents(cents(row.minimum_amount) ?? 0n)}</small> : null}
              </span>
              <input
                type="text"
                inputMode="decimal"
                aria-label={'Valor distribuído em ' + invoiceLabel(row.invoice_month)}
                value={row.amount}
                onChange={(event) => updateRow(row.invoice_id, event.target.value)}
                disabled={row.locked}
              />
            </label>)}
            {rows.length === 0 ? <p className="cards-payment-note">Não existem faturas disponíveis para distribuir o saldo.</p> : null}
          </div>
          <p className={'cards-registration-total' + (distributionValid ? ' is-valid' : '')} aria-live="polite">
            Distribuído: {distributedCents === null ? '—' : formatCents(distributedCents)}
            {' · '}
            Saldo: {declaredCents === null ? '—' : formatCents(declaredCents)}
          </p>
          {!distributionValid ? <p className="cards-payment-error" role="alert">{belowProtectedMinimum ? 'Uma distribuição não pode ficar abaixo dos pagamentos realizados ou das prestações já identificadas.' : 'A soma das distribuições deve corresponder exatamente ao saldo total e os valores devem ter até duas casas decimais.'}</p> : null}
          {error ? <p className="cards-payment-error" role="alert">{error}</p> : null}
          <footer>
            <button type="button" onClick={onClose} disabled={saving}>Cancelar</button>
            <button className="cards-advance-payment" type="submit" disabled={saving || !distributionValid || (mode === 'create' && (declaredCents === null || declaredCents <= 0n))}>
              {saving ? 'A guardar…' : mode === 'create' ? 'Registar saldo inicial' : 'Guardar alterações'}
            </button>
          </footer>
        </div>
      </form>
    </div>
  </>
}
