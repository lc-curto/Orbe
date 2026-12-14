import { useState } from 'react'
import type { Account, RecurrenceOccurrence } from '../../../api/types'
import { formatCurrency } from '../../currency/formatCurrency'
import { useCurrency } from '../../currency/useCurrency'
import { OperationConfirmationForm } from '../../movements/components/OperationConfirmationForm'

export function RecurrenceOccurrenceRow({ occurrence, accounts, onConfirm, isOverdue = false }: {
  occurrence: RecurrenceOccurrence
  accounts: Account[]
  onConfirm: (occurrenceId: number, accountId: number, effectiveAt: string) => Promise<void>
  isOverdue?: boolean
}) {
  const { symbol } = useCurrency()
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const isIncome = occurrence.schedule?.nature === 'INCOME'
  const scheduledDate = occurrence.scheduled_at.slice(0, 10).split('-').reverse().join('/')

  return <article className="route-detail-row">
    <div className={`route-detail-icon ${isIncome ? 'income' : 'expense'}`} aria-hidden="true">{isIncome ? '↑' : '↓'}</div>
    <div className="route-detail-description">
      <button type="button" className="route-detail-occurrence-title" onClick={() => setDetailsOpen((value) => !value)} aria-expanded={detailsOpen}>
        <strong>{occurrence.description || occurrence.category?.name || (isIncome ? 'Receita' : 'Despesa')}</strong>
      </button>
      <span>{isOverdue ? 'Vencido' : 'Pendente'}</span>
      {detailsOpen ? <dl className="movement-details-fields route-occurrence-details">
        <div><dt>Descrição</dt><dd>{occurrence.description || 'Sem descrição'}</dd></div>
        <div><dt>Categoria</dt><dd>{occurrence.category?.name || 'Sem categoria'}</dd></div>
        <div><dt>Data prevista</dt><dd>{scheduledDate}</dd></div>
        <div><dt>Periodicidade</dt><dd>{occurrence.schedule?.frequency === 'DAILY' ? 'Diária' : occurrence.schedule?.frequency === 'WEEKLY' ? 'Semanal' : 'Mensal'}</dd></div>
      </dl> : null}
      {confirmOpen ? <OperationConfirmationForm
        open
        occurrenceId={occurrence.id}
        nature={isIncome ? 'INCOME' : 'EXPENSE'}
        accounts={accounts}
        onConfirmOccurrence={onConfirm}
        onCancel={() => setConfirmOpen(false)}
        onSuccess={() => setConfirmOpen(false)}
        onSubmittingChange={setSubmitting}
      /> : null}
    </div>
    <div className="route-detail-occurrence-actions">
      <strong className={isIncome ? 'route-detail-income' : 'route-detail-expense'}>{isIncome ? '+' : '−'} {formatCurrency(occurrence.amount, symbol)}</strong>
      <button type="button" className="movement-confirm-submit" onClick={() => setConfirmOpen((value) => !value)} disabled={submitting}>
        {confirmOpen ? 'Fechar' : isIncome ? 'Receber' : 'Pagar'}
      </button>
    </div>
  </article>
}
