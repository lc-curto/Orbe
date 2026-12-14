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
