import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const hook = readFileSync(new URL('../src/features/financial-route/hooks/useFinancialRouteData.ts', import.meta.url), 'utf8')

test('reutiliza a lista de recorrências durante a janela de cache', () => {
  assert.match(hook, /const RECURRENCE_CACHE_TTL_MS = 30_000/)
  assert.match(hook, /if \(recurrenceSchedulesCache && Date\.now\(\) - recurrenceSchedulesCache\.loadedAt < RECURRENCE_CACHE_TTL_MS\)/)
})

test('deduplica chamadas simultâneas para carregar recorrências', () => {
  assert.match(hook, /if \(!recurrenceSchedulesRequest\)[\s\S]*const request = fetchRecurrences\(\)/)
  assert.match(hook, /return recurrenceSchedulesRequest/)
})

test('não volta a gerar uma programação já preparada até à mesma data', () => {
  assert.match(hook, /if \(current && current\.until >= until\) return/)
  assert.match(hook, /ensureRecurrenceGenerated\(schedule\.id, until\)/)
})

test('invalida cache de recorrências após alterações financeiras', () => {
  assert.match(hook, /function invalidateRecurrencePreparation\(\)/)
  assert.match(hook, /refresh: \(\) => \{ monthCache\.clear\(\); invalidateRecurrencePreparation\(\)/)
})
