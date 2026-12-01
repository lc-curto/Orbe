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

test('month-following pages resync on focus and visibility return', () => {
  assert.match(appSource, /periodMonthFollowsCurrent\.current\) setPeriodMonth\(month\)/)
  assert.match(appSource, /routeMonthFollowsCurrent\.current\) setRouteMonth\(month\)/)
  assert.match(appSource, /reportsMonthFollowsCurrent\.current\) setReportsMonth\(month\)/)
  assert.match(appSource, /window\.addEventListener\('focus', syncCurrentMonths\)/)
  assert.match(appSource, /document\.addEventListener\('visibilitychange', syncCurrentMonths\)/)
  assert.equal((appSource.match(/onMonthChange=\{changeReportsMonth\}/g) ?? []).length, 2)
})
