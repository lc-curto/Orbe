import { useState, type FormEvent } from 'react'
import type { Category, RecurrenceOccurrence } from '../../../api/types'
import { DateInput, FormActions, FormField, MoneyInput, ResponsiveFormContainer, SelectInput, TextInput } from '../../movements/components/MovementForm'

function todayKey() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function RecurrenceOccurrenceEditForm({ occurrence, categories, mode, onClose, onSave }: {
  occurrence: RecurrenceOccurrence
  categories: Category[]
  mode: 'single' | 'following'
  onClose: () => void
  onSave: (input: { amount: string; category_id: number; description: string; scheduled_at?: string }, andFollowing: boolean) => Promise<void>
}) {
  const [amount, setAmount] = useState(Number(occurrence.amount).toFixed(2).replace('.', ','))
  const [categoryId, setCategoryId] = useState(String(occurrence.category_id))
  const [description, setDescription] = useState(occurrence.description ?? '')
  const [scheduledAt, setScheduledAt] = useState(occurrence.scheduled_at.slice(0, 10))
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const nature = occurrence.schedule?.nature ?? 'EXPENSE'
  const categoryOptions = categories
    .filter((category) => category.status === 'ACTIVE' && category.nature === nature)
    .map((category) => ({ value: String(category.id), label: category.name }))

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const normalizedAmount = amount.trim().replace(/\s/g, '').replace(',', '.')
    if (!/^\d+(\.\d{1,2})?$/.test(normalizedAmount) || Number(normalizedAmount) <= 0) {
      setError('Introduz um valor superior a zero.')
      return
    }
    if (!categoryId) {
      setError('Seleciona uma categoria.')
      return
    }
    if (!scheduledAt || scheduledAt < todayKey()) {
      setError('A data da ocorrência deve ser hoje ou uma data futura.')
      return
    }

    setSubmitting(true)
    setError('')
    try {
      await onSave({
        amount: Number(normalizedAmount).toFixed(2),
        category_id: Number(categoryId),
        description: description.trim(),
        scheduled_at: scheduledAt,
      }, mode === 'following')
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Não foi possível guardar a ocorrência.')
    } finally {
      setSubmitting(false)
    }
  }

  return <ResponsiveFormContainer
    open
    title={mode === 'single' ? 'Editar ocorrência' : 'Editar esta e as seguintes'}
    description={mode === 'single' ? 'Altera apenas este compromisso.' : 'Aplica os dados às ocorrências pendentes a partir desta data.'}
    onClose={onClose}
    submitting={submitting}
  >
    <form className="orbe-movement-form orbe-edit-movement-form" onSubmit={(event) => void submit(event)} noValidate>
      {error ? <p className="orbe-form-error" role="alert">{error}</p> : null}
      <FormField label="Valor" name="recurrence-edit-amount" required>
        <MoneyInput id="recurrence-edit-amount" value={amount} onChange={setAmount} disabled={submitting} />
      </FormField>
      <FormField label="Descrição" name="recurrence-edit-description">
        <TextInput id="recurrence-edit-description" value={description} onChange={setDescription} maxLength={500} disabled={submitting} />
      </FormField>
      <FormField label="Categoria" name="recurrence-edit-category" required>
        <SelectInput id="recurrence-edit-category" value={categoryId} onChange={setCategoryId} options={categoryOptions} placeholder="Selecionar categoria" disabled={submitting} />
      </FormField>
      <FormField label={mode === 'single' ? 'Data prevista' : 'Nova data de referência'} name="recurrence-edit-date" required>
        <DateInput id="recurrence-edit-date" value={scheduledAt} onChange={setScheduledAt} min={todayKey()} disabled={submitting} />
      </FormField>
      {mode === 'following' ? <p className="orbe-form-helper">Esta data passa a ser a referência. As ocorrências futuras pendentes serão recalculadas mantendo a periodicidade; ocorrências anteriores e realizadas não serão alteradas.</p> : null}
      <FormActions onCancel={onClose} loading={submitting} submitLabel="Guardar alterações" />
    </form>
  </ResponsiveFormContainer>
}
