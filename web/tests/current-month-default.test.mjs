import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

const appSource = await readFile(new URL('../src/app/App.tsx', import.meta.url), 'utf8')

test('Movements, Route and Reports initialize from the current month', () => {
  assert.match(appSource, /const \[periodMonth, setPeriodMonth\] = useState\(\(\) => currentMonthKey\(\)\)/)
  assert.match(appSource, /const \[routeMonth, setRouteMonth\] = useState\(\(\) => currentMonthKey\(\)\)/)
  assert.match(appSource, /const \[reportsMonth, setReportsMonth\] = useState\(\(\) => currentMonthKey\(\)\)/)
  assert.doesNotMatch(appSource, /localStorage\.(?:getItem|setItem)\([^)]*(?:movement|route|report).*month/i)
})

test('Movements, Route and Reports reset to the current month whenever navigation re-enters the page', () => {
  assert.match(appSource, /function resetPageMonthOnEntry\(page: string\)[\s\S]*if \(page === 'Movimentos'\)[\s\S]*periodMonthFollowsCurrent\.current = true[\s\S]*setPeriodMonth\(month\)[\s\S]*else if \(page === 'Rota'\)[\s\S]*routeMonthFollowsCurrent\.current = true[\s\S]*setRouteMonth\(month\)[\s\S]*else if \(page === 'Relatórios'\)[\s\S]*reportsMonthFollowsCurrent\.current = true[\s\S]*setReportsMonth\(month\)/)
  assert.match(appSource, /function applyNavigation\(page: string\)[\s\S]*resetPageMonthOnEntry\(page\)[\s\S]*setActiveKey\(page\)/)
  assert.match(appSource, /if \(page === activeKey\) return[\s\S]*confirmDiscardOpenOverlay\(\(\) => applyNavigation\(page\)\)/)
})

test('month-following pages resync on focus and visibility return', () => {
  assert.match(appSource, /periodMonthFollowsCurrent\.current\) setPeriodMonth\(month\)/)
  assert.match(appSource, /routeMonthFollowsCurrent\.current\) setRouteMonth\(month\)/)
  assert.match(appSource, /reportsMonthFollowsCurrent\.current\) setReportsMonth\(month\)/)
  assert.match(appSource, /window\.addEventListener\('focus', syncCurrentMonths\)/)
  assert.match(appSource, /document\.addEventListener\('visibilitychange', syncCurrentMonths\)/)
  assert.equal((appSource.match(/onMonthChange=\{changeReportsMonth\}/g) ?? []).length, 2)
})

test('Movements month selector is dynamic and displays the month without the year', async () => {
  const movementsSource = await readFile(new URL('../src/features/movements/pages/MovementsPage.tsx', import.meta.url), 'utf8')
  assert.ok(movementsSource.includes('function shiftMonth(value: string, offset: number)'))
  assert.ok(movementsSource.includes("new Intl.DateTimeFormat('pt-PT', { month: 'long' })"))
  assert.ok(movementsSource.includes('monthName(month)'))
  assert.ok(movementsSource.includes('shiftMonth(month, -1)'))
  assert.ok(movementsSource.includes('shiftMonth(month, 1)'))
  assert.doesNotMatch(movementsSource, /year: 'numeric'|<MonthSelector/)
})

test('authenticated session changes reset all finance pages to current month', () => {
  assert.match(appSource, /useEffect\(\(\) => \{\s*const month = currentMonthKey\(\)\s*periodMonthFollowsCurrent\.current = true\s*routeMonthFollowsCurrent\.current = true\s*reportsMonthFollowsCurrent\.current = true\s*const resetMonthTimeout = window\.setTimeout\(\(\) => \{\s*setPeriodMonth\(month\)\s*setRouteMonth\(month\)\s*setReportsMonth\(month\)\s*\}, 0\)\s*return \(\) => window\.clearTimeout\(resetMonthTimeout\)\s*\}, \[user\?\.id\]\)/)
})
