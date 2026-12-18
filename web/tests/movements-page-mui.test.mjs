import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const page = await readFile(new URL('../src/features/movements/pages/MovementsPage.tsx', import.meta.url), 'utf8')
const app = await readFile(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
const main = await readFile(new URL('../src/main.tsx', import.meta.url), 'utf8')
const muiTheme = await readFile(new URL('../src/features/theme/OrbeMuiThemeProvider.tsx', import.meta.url), 'utf8')

test('production Movements page uses MUI components directly', () => {
  for (const component of ['Alert', 'Avatar', 'Box', 'Button', 'Chip', 'CircularProgress', 'Divider', 'IconButton', 'List', 'ListItemButton', 'ListItemText', 'Pagination', 'Paper', 'Stack', 'TextField', 'Typography']) {
    assert.match(page, new RegExp('\\b' + component + '\\b'))
  }
  assert.match(page, /from '@mui\\/material'/)
  assert.match(page, /<ListItemButton/)
  assert.match(page, /<Pagination/)
  assert.match(page, /<TextField/)
})

test('Movements keeps only the three approved state filters and opens the existing movement detail', () => {
  assert.match(page, /\['ALL', 'Todos'\]/)
  assert.match(page, /\['REALIZED', 'Realizados'\]/)
  assert.match(page, /\['PENDING', 'Pendentes'\]/)
  assert.match(page, /onOpen=\{\(\) => onViewOperation\(operation\)\}/)
  assert.doesNotMatch(page, /MovementRow|groupOperationsByDate|movement-day-group|MovementFinancialSummary|movement-tabs|Programações|typeFilter|accountFilter|categoryFilter/)
  assert.doesNotMatch(page, /onConfirmOperation|onEditOperation|onCancelPurchase|onDeletePendingOperation/)
})

test('Movements reads the existing paginated API with search, period and state filters', () => {
  assert.match(page, /fetchOperationsPage\(/)
  assert.match(page, /perPage: 25/)
  assert.match(page, /state: filter === 'ALL' \? undefined : filter/)
  assert.match(page, /search: debouncedSearch \|\| undefined/)
  assert.match(page, /AbortController/)
  assert.match(page, /onViewOperation\(operation\)/)
})

test('Movements month navigation is dynamic and displays only the month name', () => {
  assert.match(page, /function shiftMonth\(value: string, offset: number\)/)
  assert.match(page, /function monthName\(value: string\)/)
  assert.match(page, /new Intl\.DateTimeFormat\('pt-PT', \{ month: 'long' \}\)/)
  assert.match(page, /shiftMonth\(month, -1\)/)
  assert.match(page, /shiftMonth\(month, 1\)/)
  assert.doesNotMatch(page, /year: 'numeric'/)
})

test('the existing Orbe theme is the single source of truth for MUI', () => {
  assert.match(main, /<ThemeProvider>[\\s\\S]*<OrbeMuiThemeProvider>[\\s\\S]*<App \\/>/)
  assert.match(muiTheme, /const \{ theme, colorPalette \} = useTheme\(\)/)
  assert.match(muiTheme, /createTheme\(/)
  assert.doesNotMatch(muiTheme, /localStorage|sessionStorage/)
})

test('Movements is mounted directly in desktop and mobile application frames without the prototype', () => {
  assert.equal((app.match(/<MovementsPage /g) ?? []).length, 2)
  assert.doesNotMatch(app, /movementTab|changeMovementTab|MovementsInteractivePrototype|DesignSystemPreview/)
  assert.match(app, /onViewOperation=\{openMovementDetails\}/)
})
