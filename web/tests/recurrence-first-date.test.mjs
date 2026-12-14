import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const movementForm = readFileSync(new URL('../src/features/movements/components/MovementForm.tsx', import.meta.url), 'utf8')

test('preserva a data do gasto como primeira ocorrência ao ativar recorrência', () => {
  const toggleStart = movementForm.indexOf('function toggleRecurrence(enabled: boolean)')
  const toggleEnd = movementForm.indexOf('\n  function toggleRealized', toggleStart)
  assert.notEqual(toggleStart, -1)
  assert.notEqual(toggleEnd, -1)
  const toggleBody = movementForm.slice(toggleStart, toggleEnd)
  assert.match(toggleBody, /if \(enabled\)[\s\S]*if \(kind === 'expense'\) setDate\(expenseDate\)/)
})

test('envia a data da primeira ocorrência selecionada para a API', () => {
  assert.match(movementForm, /first_occurrence_at:\s*kind === 'expense' \? expenseDate : date/)
})

test('apresenta a recorrência de despesas imediatamente abaixo da data do gasto', () => {
  const expenseDateIndex = movementForm.indexOf('label="Data do gasto"')
  const recurrenceToggleIndex = movementForm.indexOf('id="entryModeRecurrence"')
  const moreOptionsIndex = movementForm.indexOf('<OrbeDisclosure title="Mais opções"')
  assert.ok(expenseDateIndex >= 0)
  assert.ok(recurrenceToggleIndex > expenseDateIndex)
  assert.ok(recurrenceToggleIndex < moreOptionsIndex)
})

test('oculta as opções de pagamento quando a despesa é recorrente', () => {
  assert.match(movementForm, /!isRecurring && kind === 'expense' \? <section className="orbe-expense-payment"/)
  assert.match(movementForm, /kind === 'expense' && isRecurring \? <>[\s\S]*Periodicidade/)

})
