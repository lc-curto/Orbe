import type { RecurrenceOccurrence } from '../../../api/types'
import { formatCurrency } from '../../currency/formatCurrency'
import { useCurrency } from '../../currency/useCurrency'

export function RecurrenceOccurrenceRow({ occurrence, onViewDetails, isOverdue = false }: {
  occurrence: RecurrenceOccurrence
  onViewDetails: (occurrence: RecurrenceOccurrence) => void
  isOverdue?: boolean
}) {
  const { symbol } = useCurrency()
  const isIncome = occurrence.schedule?.nature === 'INCOME'

  return <article className="route-detail-row">
    <div className={`route-detail-icon ${isIncome ? 'income' : 'expense'}`} aria-hidden="true">{isIncome ? '↑' : '↓'}</div>
    <div className="route-detail-description">
      <button type="button" className="route-detail-occurrence-title" onClick={() => onViewDetails(occurrence)}>
        <strong>{occurrence.description || occurrence.category?.name || (isIncome ? 'Receita' : 'Despesa')}</strong>
      </button>
      <span>{isOverdue ? 'Vencido' : 'Pendente'}</span>
    </div>
    <div className="route-detail-occurrence-actions">
      <strong className={isIncome ? 'route-detail-income' : 'route-detail-expense'}>{isIncome ? '+' : '−'} {formatCurrency(occurrence.amount, symbol)}</strong>
    </div>
  </article>
}