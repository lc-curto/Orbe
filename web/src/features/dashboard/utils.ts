import type { Card, CardInvoice } from '../../../api/types'

export type DashboardCardRow = {
  card: Card
  invoices: CardInvoice[]
  openAmount: string
}

export type DashboardCardSummary = {
  cards: DashboardCardRow[]
  totalOpenAmount: string
  openInvoiceCount: number
}

function amountToUnits(value: string): bigint {
  const normalized = value.trim()
  const negative = normalized.startsWith('-')
  const unsigned = negative ? normalized.slice(1) : normalized
  const [whole = '0', fraction = ''] = unsigned.split('.')
  const units = BigInt(whole || '0') * 10000n + BigInt(fraction.padEnd(4, '0').slice(0, 4) || '0')
  return negative ? -units : units
}

function unitsToAmount(value: bigint): string {
  const negative = value < 0n
  const absolute = negative ? -value : value
  return `${negative ? '-' : ''}${absolute / 10000n}.${String(absolute % 10000n).padStart(4, '0')}`
}

export function dashboardCardSummary(cards: Card[], invoices: CardInvoice[], month: string): DashboardCardSummary {
  const activeCards = cards.filter((card) => card.status.toUpperCase() === 'ACTIVE')
  const rows = activeCards.map((card): DashboardCardRow => {
    const cardInvoices = invoices.filter((invoice) =>
      invoice.card_id === card.id
      && invoice.period_end.slice(0, 7) === month
      && !invoice.cycle_state.toUpperCase().includes('CANCEL'),
    )
    const openUnits = cardInvoices.reduce((total, invoice) => total + amountToUnits(invoice.summary.open_amount), 0n)
    return { card, invoices: cardInvoices, openAmount: unitsToAmount(openUnits) }
  }).sort((left, right) => left.card.name.localeCompare(right.card.name, 'pt-PT'))

  const totalUnits = rows.reduce((total, row) => total + amountToUnits(row.openAmount), 0n)
  const openInvoiceCount = rows.reduce((total, row) => total + row.invoices.filter((invoice) => amountToUnits(invoice.summary.open_amount) > 0n).length, 0)

  return { cards: rows, totalOpenAmount: unitsToAmount(totalUnits), openInvoiceCount }
}
