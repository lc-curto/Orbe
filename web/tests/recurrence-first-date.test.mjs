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
  assert.match(toggleBody, /if \(enabled\)\s*\{\s*\/\/ Preserve the date already entered for the expense as the first recurrence date\.\s*setDate\(expenseDate\)/)
})

test('envia a data da primeira ocorrência selecionada para a API', () => {
  assert.match(movementForm, /first_occurrence_at:\s*date/)
})
