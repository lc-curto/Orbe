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

test('apresenta a recorrência imediatamente após as datas de gasto ou rendimento', () => {
  const expenseDateIndex = movementForm.indexOf('label="Data do gasto"')
  const incomeDateIndex = movementForm.indexOf("kind === 'income' || (isRecurring && kind !== 'expense')")
  const recurrenceToggleIndex = movementForm.indexOf('id="entryModeRecurrence"')
  const frequencyIndex = movementForm.indexOf('label="Periodicidade"')
  const paymentIndex = movementForm.indexOf('Como será pago?')
  const moreOptionsIndex = movementForm.indexOf('<OrbeDisclosure title="Mais opções"')
  assert.ok(expenseDateIndex >= 0)
  assert.ok(incomeDateIndex > expenseDateIndex)
  assert.ok(recurrenceToggleIndex > incomeDateIndex)
  assert.ok(frequencyIndex > recurrenceToggleIndex)
  assert.ok(paymentIndex > frequencyIndex)
  assert.ok(recurrenceToggleIndex < moreOptionsIndex)
})

test('quando recorrência está ativa, oculta estado, forma de pagamento e campos de liquidação', () => {
  assert.match(movementForm, /!isRecurring && kind === 'expense' \? <section className="orbe-expense-payment"/)
  assert.match(movementForm, /!isRecurring && kind === 'income' \? <>[\s\S]*Já foi recebido\?/)
  assert.match(movementForm, /\{isRecurring \? <>[\s\S]*Periodicidade[\s\S]*Data de fim/)
  assert.match(movementForm, /if \(enabled\)[\s\S]*setOperationState\('PENDING'\)/)
  assert.doesNotMatch(movementForm, /kind === 'expense' && isRecurring \? <>/)
})
