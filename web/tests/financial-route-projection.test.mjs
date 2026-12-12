import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { formatMoneyUnits, isDisplayedNegative, localDateKey, parseMoneyUnits, projectionMonthEnd } from '../src/features/financial-route/projection.ts'

test('converte valores DECIMAL para unidades inteiras sem precisão binária', () => {
  assert.equal(parseMoneyUnits('123.4567'), 1234567n)
  assert.equal(parseMoneyUnits('-0.0001'), -1n)
  assert.equal(parseMoneyUnits('12.34567'), null)
})

test('formata moeda em pt-PT com arredondamento half-up', () => {
  assert.equal(formatMoneyUnits(123456789n), '12 345,68')
  assert.equal(formatMoneyUnits(-49n), '0,00')
  assert.equal(formatMoneyUnits(-50n), '−0,01')
})

test('sinal negativo segue o valor monetário arredondado que o utilizador vê', () => {
  assert.equal(isDisplayedNegative(-49n), false)
  assert.equal(isDisplayedNegative(-50n), true)
  assert.equal(isDisplayedNegative(50n), false)
})

test('janela móvel usa meses consecutivos e a data local do dia atual', () => {
  assert.equal(localDateKey(new Date(2026, 10, 27, 12)), '2026-11-27')
  assert.equal(projectionMonthEnd('2026-11', 24), '2028-10')
  assert.equal(projectionMonthEnd('2026-12', 24), '2028-11')
})

test('recurring forecasts are confirmed from Financial Route and excluded from Movements', async () => {
  const routeModal = await readFile(new URL('../src/features/financial-route/components/RouteDayModal.tsx', import.meta.url), 'utf8')
  const movements = await readFile(new URL('../src/features/movements/pages/MovementsPage.tsx', import.meta.url), 'utf8')
  const occurrenceRow = await readFile(new URL('../src/features/movements/components/RecurrenceOccurrenceRow.tsx', import.meta.url), 'utf8')

  assert.match(routeModal, /generateRecurrence\(item\.recurrence_schedule_id, item\.date\)/)
  assert.match(routeModal, /materializeRecurrenceOccurrence\(occurrenceId/)
  assert.match(routeModal, /onRecurrencesChange\(\)/)
  assert.match(occurrenceRow, /Confirmar realização/)
  assert.match(movements, /state: 'REALIZED'/)
  assert.match(movements, /maxMonth=\{currentLocalMonth\(\)\}/)
  assert.doesNotMatch(movements, /RecurrenceOccurrenceRow|Programações|schedule-list/)
  assert.doesNotMatch(movements, /<button[^>]*>Programações<\/button>/)
})
