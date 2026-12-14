import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const app = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8')

test('renderiza a Rota Financeira apenas na árvore correspondente ao viewport', () => {
  assert.match(app, /activeKey === 'Rota' && !isMobileViewport \? <FinancialRoutePage/)
  assert.match(app, /activeKey === 'Rota' && isMobileViewport \? <MobilePageFrame className="route-mobile-shell"/)
  assert.match(app, /activeKey === 'Rota' \? null : activeKey === 'Relatórios'/)
})

test('acompanha mudanças de viewport para alternar entre as árvores sem duplicar a página', () => {
  assert.match(app, /useState\(\(\) => typeof window !== 'undefined' && window\.matchMedia\('\(max-width: 1024px\)'\)\.matches\)/)
  assert.match(app, /media\.addEventListener\('change', updateViewport\)/)
  assert.match(app, /media\.removeEventListener\('change', updateViewport\)/)
})

const financeApi = readFileSync(new URL('../src/api/finance.ts', import.meta.url), 'utf8')

test('compartilha leituras de recorrências entre o read model global e a Rota', () => {
  assert.match(financeApi, /RECURRENCE_SCHEDULE_CACHE_TTL_MS = 30_000/)
  assert.match(financeApi, /if \(!recurrenceSchedulesRequest\)/)
  assert.match(financeApi, /return recurrenceSchedulesRequest/)
  assert.match(financeApi, /recurrenceSchedulesCache && Date\.now\(\) - recurrenceSchedulesCache\.loadedAt/)
})

test('invalida o cache de recorrências após criar um agendamento', () => {
  assert.match(financeApi, /await apiRequest<RecurrenceSchedule>\('\/recurrences', \{ method: 'POST'/)
  assert.match(financeApi, /invalidateRecurrenceSchedulesCache\(\)/)
})
