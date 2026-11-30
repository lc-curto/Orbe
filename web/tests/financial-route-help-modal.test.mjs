import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const modalSource = await readFile(new URL('../src/features/financial-route/components/FinancialRouteHelpModal.tsx', import.meta.url), 'utf8')
const pageSource = await readFile(new URL('../src/features/financial-route/pages/FinancialRoutePage.tsx', import.meta.url), 'utf8')
const headerSource = await readFile(new URL('../src/shared/components/PageHeader.tsx', import.meta.url), 'utf8')
const routeStyles = await readFile(new URL('../src/features/financial-route/styles/financial-route.css', import.meta.url), 'utf8')

test('Rota Financeira help modal contains the approved explanation and four coverage states', () => {
  for (const copy of [
    'Como funciona a Rota',
    'A Rota Financeira apresenta a evolução diária do saldo, considerando os movimentos e a cobertura dos gastos fixos e variáveis previstos para o mês.',
    'Como interpretar as cores do saldo (coluna Saldo)',
    'Saldo negativo ou obrigações sem cobertura.',
    'Saldo positivo, mas ainda insuficiente para cobrir os gastos fixos pendentes.',
    'Gastos fixos cobertos; gastos variáveis estimados ainda não totalmente cobertos.',
    'Gastos fixos e variáveis estimados cobertos.',
    'As cores indicam a cobertura financeira e aplicam-se somente ao número na coluna Saldo. Não alteram o fundo da célula nem a zebra da tabela.',
  ]) assert.ok(modalSource.includes(copy), `Missing approved help text: ${copy}`)

  for (const color of ['risk', 'attention', 'protected', 'comfortable']) {
    assert.ok(modalSource.includes(`color: '${color}'`))
    assert.ok(routeStyles.includes(`.route-help-coverage-dot--${color}`))
  }
})

test('help modal is opened by the page header and supports keyboard and outside-click dismissal', () => {
  assert.match(pageSource, /onHelpClick=\{\(\) => setIsHelpOpen\(true\)\}/)
  assert.match(pageSource, /<FinancialRouteHelpModal onClose=\{closeHelp\} \/>/)
  assert.match(headerSource, /onClick=\{onHelpClick\}/)
  assert.match(modalSource, /event\.key === 'Escape'/)
  assert.match(modalSource, /event\.target === event\.currentTarget/)
  assert.match(modalSource, /aria-modal="true"/)
})

test('help modal uses only the X close control and identifies the Saldo column', () => {
  assert.doesNotMatch(modalSource, /route-help-close-pill/)
  assert.match(modalSource, /route-help-close-x/)
  assert.match(modalSource, /cores do saldo \(coluna Saldo\)/)
  assert.match(modalSource, /somente ao número na coluna Saldo/)
})
