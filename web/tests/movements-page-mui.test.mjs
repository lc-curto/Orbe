import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const page = await readFile(new URL('../src/features/movements/pages/MovementsPage.tsx', import.meta.url), 'utf8')
const app = await readFile(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
const main = await readFile(new URL('../src/main.tsx', import.meta.url), 'utf8')
const muiTheme = await readFile(new URL('../src/features/theme/OrbeMuiThemeProvider.tsx', import.meta.url), 'utf8')

test('production Movements page uses MUI components directly', () => {
  for (const component of ['Alert', 'Avatar', 'Box', 'Button', 'CircularProgress', 'Collapse', 'Divider', 'IconButton', 'InputAdornment', 'List', 'ListItemButton', 'Pagination', 'Paper', 'Stack', 'TextField', 'ToggleButton', 'ToggleButtonGroup', 'Typography']) {
    assert.ok(page.includes(component), 'Missing MUI component: ' + component)
  }
  assert.ok(page.includes("from '@mui/material'"))
  assert.ok(page.includes('<ListItemButton'))
  assert.ok(page.includes('<Pagination'))
  assert.ok(page.includes('<TextField'))
  assert.ok(page.includes('<ToggleButtonGroup'))
  assert.ok(page.includes('<ToggleButton'))
})

test('Movements keeps only the three approved state filters and opens the existing movement detail', () => {
  assert.ok(page.includes("['ALL', 'Todos']"))
  assert.ok(page.includes("['REALIZED', 'Realizados']"))
  assert.ok(page.includes("['PENDING', 'Pendentes']"))
  assert.ok(page.includes('onOpen={() => onViewOperation(operation)}'))
  assert.ok(page.includes('groupOperationsByDate'))
  assert.ok(page.includes('dayGroups.map((group)'))
  assert.ok(page.includes('group.label'))
  assert.ok(page.includes('group.operations.length'))
  assert.ok(page.includes('aria-label={group.label}'))
  assert.ok(page.includes('aria-label={`Movimentos de ${group.label}`}'))
  assert.doesNotMatch(page, /MovementRow|movement-day-group|MovementFinancialSummary|movement-tabs|Programações|typeFilter|accountFilter|categoryFilter/)
  assert.doesNotMatch(page, /onConfirmOperation|onEditOperation|onCancelPurchase|onDeletePendingOperation/)
})

test('Movements reads the existing paginated API with search, period and state filters', () => {
  assert.ok(page.includes('fetchOperationsPage('))
  assert.ok(page.includes('perPage: 25'))
  assert.ok(page.includes("state: filter === 'ALL' ? undefined : filter"))
  assert.ok(page.includes('search: debouncedSearch || undefined'))
  assert.ok(page.includes('AbortController'))
  assert.ok(page.includes('onViewOperation(operation)'))
})

test('Movements month navigation is dynamic and displays month plus year inside a full-width control', () => {
  assert.ok(page.includes('function shiftMonth(value: string, offset: number)'))
  assert.ok(page.includes('function monthName(value: string)'))
  assert.ok(page.includes('function monthLabel(value: string)'))
  assert.ok(page.includes("new Intl.DateTimeFormat('pt-PT', { month: 'long' })"))
  assert.ok(page.includes('shiftMonth(month, -1)'))
  assert.ok(page.includes('shiftMonth(month, 1)'))
  assert.ok(page.includes('{monthLabel(month)}'))
  assert.ok(page.includes('gridTemplateColumns: \'44px minmax(0, 1fr) 44px\''))
})

test('Movements header follows the MUI mobile reference layout with expandable magnifier search', () => {
  assert.ok(page.includes('Receitas e despesas do mês'))
  assert.ok(page.includes('aria-label="Ajuda sobre Movimentos"'))
  assert.ok(page.includes("aria-label={searchOpen ? 'Fechar pesquisa' : 'Pesquisar movimentos'}"))
  assert.ok(page.includes('<Collapse in={searchOpen}'))
  assert.ok(page.includes('function toggleSearch()'))
  assert.ok(page.includes('setDebouncedSearch(\'\')'))
  assert.ok(page.includes('minHeight: 52'))
  assert.ok(page.includes('setFilterCounts'))
  assert.ok(page.includes('perPage: 1'))
  assert.ok(page.includes("state: 'REALIZED'"))
  assert.ok(page.includes("state: 'PENDING'"))
  assert.ok(page.includes('filterCounts[value]'))
  assert.ok(page.includes("bgcolor: 'action.hover'"))
})

test('the existing Orbe theme is the single source of truth for MUI', () => {
  assert.ok(main.includes('<ThemeProvider>'))
  assert.ok(main.includes('<OrbeMuiThemeProvider>'))
  assert.ok(main.includes('<App />'))
  assert.ok(main.indexOf('<ThemeProvider>') < main.indexOf('<OrbeMuiThemeProvider>'))
  assert.ok(main.indexOf('<OrbeMuiThemeProvider>') < main.indexOf('<App />'))
  assert.ok(muiTheme.includes('const { theme, colorPalette } = useTheme()'))
  assert.ok(muiTheme.includes('createTheme('))
  assert.doesNotMatch(muiTheme, /localStorage|sessionStorage/)
})


test('movement rows follow the approved prototype layout and leave the date to the day heading', () => {
  assert.doesNotMatch(page.slice(page.indexOf('function operationSecondary'), page.indexOf('function MovementListItem')), /formatMovementDate\(operationDate/)
  assert.match(page, /groupOperationsByDate\(operations, month\)/)
  assert.match(page, /<Box component="section" key=\{group\.key\}/)
  assert.ok(page.includes('aria-label={`Movimentos de ${group.label}`}'))
  assert.match(page, /gridTemplateColumns: '38px minmax\(0, 1fr\) max-content'/)
  assert.match(page, /<Box sx=\{\{ minWidth: 0, width: '100%', overflow: 'hidden' \}\}>/)
  assert.match(page, /textOverflow: 'ellipsis'/)
  assert.match(page, /whiteSpace: 'nowrap'/)
  assert.match(page, /operationTitle\(operation\)/)
  assert.match(page, /operationSecondary\(operation, month, accounts\)/)
  assert.match(page, /minWidth: 'max-content', alignItems: 'flex-end'/)
  assert.match(page, /className="movement-status-indicator"/)
  assert.match(page, /width: 6,[\s\S]*?height: 6,[\s\S]*?borderRadius: '50%'/)
  assert.match(page, /\{operationStatusLabel\(operation\)\}/)
  assert.match(page, /return 'Pagar'/)
  assert.match(page, /return 'Receber'/)
  assert.match(page, /return 'Pago'/)
  assert.match(page, /return 'Recebido'/)
  assert.match(page, /return 'Parcial'/)
  assert.doesNotMatch(page, /label="Cartão de crédito"/)
  assert.doesNotMatch(page, /whiteSpace: 'normal', overflowWrap: 'anywhere'/)
  assert.match(page, /const parts: string\[\] = \[\]/)
  assert.match(page, /accountLabel\(operation, accounts\).*Transferência entre contas/s)
})

test('movement icons use semantic colors for income, expense, card and transfer operations', () => {
  assert.match(page, /function operationIconTone\(operation: Operation\)/)
  assert.match(page, /var\(--orbe-success-soft\)/)
  assert.match(page, /var\(--orbe-danger-soft\)/)
  assert.match(page, /var\(--orbe-primary-soft\)/)
  assert.match(page, /#6941c6/)
  assert.match(page, /bgcolor: iconTone\.backgroundColor/)
  assert.match(page, /color: iconTone\.color/)
})

test('Movements is mounted directly in desktop and mobile application frames without the prototype', () => {
  assert.equal((app.match(/<MovementsPage /g) ?? []).length, 2)
  assert.doesNotMatch(app, /movementTab|changeMovementTab|MovementsInteractivePrototype|DesignSystemPreview/)
  assert.ok(app.includes('onViewOperation={openMovementDetails}'))
})
