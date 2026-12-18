import { useState, type FormEvent } from 'react'
import { Alert, Button, MenuItem, Stack, TextField, Typography } from '@mui/material'
import type { Account, Operation } from '../../../api/types'

function todayValue() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export function OperationConfirmationForm({ open = true, operation, occurrenceId, nature, accounts, onConfirm, onConfirmOccurrence, onCancel, onSuccess, onSubmittingChange, onDirtyChange }: {
  open?: boolean
  operation?: Operation
  occurrenceId?: number
  nature?: 'EXPENSE' | 'INCOME'
  accounts: Account[]
  onConfirm?: (operationId: number, accountId: number, effectiveAt: string) => Promise<void>
  onConfirmOccurrence?: (occurrenceId: number, accountId: number, effectiveAt: string) => Promise<void>
  onCancel: () => void
  onSuccess: () => void
  onSubmittingChange?: (submitting: boolean) => void
  onDirtyChange?: (dirty: boolean) => void
}) {
  const [accountId, setAccountId] = useState('')
  const [effectiveAt, setEffectiveAt] = useState(todayValue)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)

  function markDirty() {
    if (dirty) return
    setDirty(true)
    onDirtyChange?.(true)
  }
  const activeAccounts = accounts.filter((account) => account.status === 'ACTIVE')
  const isIncome = (operation?.operation_type === 'INCOME') || nature === 'INCOME'
  const label = isIncome ? 'recebimento' : 'pagamento'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting || !accountId || !effectiveAt) return
    setSubmitting(true)
    onSubmittingChange?.(true)
    setError(null)
    try {
      if (occurrenceId !== undefined && onConfirmOccurrence) {
        await onConfirmOccurrence(occurrenceId, Number(accountId), effectiveAt)
      } else if (operation && onConfirm) {
        await onConfirm(operation.id, Number(accountId), effectiveAt)
      } else {
        throw new Error('Não foi possível identificar o movimento a confirmar.')
      }
      onSuccess()
    } catch (confirmationError) {
      setError(confirmationError instanceof Error ? confirmationError.message : `Não foi possível confirmar o ${label}.`)
    } finally {
      setSubmitting(false)
      onSubmittingChange?.(false)
    }
  }

  if (!open) return null

  return <Stack component="form" className="movement-confirm-panel" spacing={1.5} onSubmit={submit}>
    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
      {isIncome ? 'Confirmar recebimento' : 'Confirmar pagamento'}
    </Typography>
    <TextField
      select
      fullWidth
      required
      label="Conta efetiva"
      value={accountId}
      onChange={(event) => { setAccountId(event.target.value); markDirty() }}
      disabled={submitting}
    >
      {activeAccounts.map((account) => (
        <MenuItem key={account.id} value={String(account.id)}>{account.name}</MenuItem>
      ))}
    </TextField>
    <TextField
      fullWidth
      required
      type="date"
      label="Data efetiva"
      value={effectiveAt}
      onChange={(event) => { setEffectiveAt(event.target.value); markDirty() }}
      slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: todayValue() } }}
      disabled={submitting}
    />
    {error ? <Alert severity="error">{error}</Alert> : null}
    <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
      <Button variant="outlined" onClick={() => { setDirty(false); onDirtyChange?.(false); onCancel() }} disabled={submitting}>
        Cancelar
      </Button>
      <Button type="submit" variant="contained" disabled={submitting || activeAccounts.length === 0 || !accountId || !effectiveAt}>
        {submitting ? 'A confirmar…' : isIncome ? 'Confirmar recebimento' : 'Confirmar pagamento'}
      </Button>
    </Stack>
    {activeAccounts.length === 0 ? <Alert severity="warning">Não existem contas ativas para confirmar este movimento.</Alert> : null}
  </Stack>
}
