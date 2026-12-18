import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const switcher = await readFile(new URL('../src/features/financial-workspace/components/FinancialWorkspaceSwitcher.tsx', import.meta.url), 'utf8')
const movements = await readFile(new URL('../src/features/movements/pages/MovementsPage.tsx', import.meta.url), 'utf8')
const route = await readFile(new URL('../src/features/financial-route/pages/FinancialRoutePage.tsx', import.meta.url), 'utf8')
const app = await readFile(new URL('../src/app/App.tsx', import.meta.url), 'utf8')

test('financial workspace switcher is a quiet, exclusive MUI control', () => {
  assert.ok(switcher.includes('ToggleButtonGroup'))
  assert.ok(switcher.includes('exclusive'))
  assert.ok(switcher.includes('value="movements"'))
  assert.ok(switcher.includes('value="route"'))
  assert.ok(switcher.includes('if (!next || next === value) return'))
  assert.ok(switcher.includes('onNavigateToMovements?.()'))
  assert.ok(switcher.includes('onNavigateToRoute?.()'))
  assert.ok(switcher.includes("fontSize: 12"))
})

test('Movements and Route expose the same switcher in their page headers', () => {
  assert.ok(movements.includes('<FinancialWorkspaceSwitcher value="movements" onNavigateToRoute={onNavigateToRoute} />'))
  assert.ok(route.includes('<FinancialWorkspaceSwitcher value="route" onNavigateToMovements={onNavigateToMovements} />'))
  assert.ok(app.includes("onNavigateToRoute={() => navigateTo('Rota')}"))
  assert.ok(app.includes("onNavigateToMovements={() => navigateTo('Movimentos')}"))
  assert.equal((app.match(/onNavigateToRoute=\{\(\) => navigateTo\('Rota'\)\}/g) ?? []).length, 2)
  assert.equal((app.match(/<FinancialRoutePage[^>]*onNavigateToMovements=\{\(\) => navigateTo\('Movimentos'\)\}/g) ?? []).length, 2)
})
