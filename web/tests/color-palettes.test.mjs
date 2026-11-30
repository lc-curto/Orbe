import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
const dir = join(dirname(fileURLToPath(import.meta.url)), '../src/features/theme')
const css = await readFile(join(dir, 'color-palettes.css'), 'utf8')
const paletteConfig = await readFile(join(dir, 'colorPalettes.ts'), 'utf8')
function blockFor(palette, mode) {
  const selector = `:root[data-color-theme="${palette}"][data-theme="${mode}"]`
  const start = css.indexOf(selector)
  assert.notEqual(start, -1, `missing ${mode} tokens for ${palette}`)
  return css.slice(start, css.indexOf('}', start))
}
function luminance(hex) {
  const values = [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
  const linear = values.map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}
function contrast(a, b) {
  const l = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (l[0] + 0.05) / (l[1] + 0.05)
}
function token(block, name) {
  const match = block.match(new RegExp(name + ':\\s*(#[0-9A-Fa-f]{6})'))
  assert.ok(match, `missing token ${name}`)
  return match[1]
}
test('six palette/mode combinations maintain readable text and primary controls', () => {
  for (const palette of ['navy-gold', 'mint-coral', 'cream-olive']) for (const mode of ['light', 'dark']) {
    const block = blockFor(palette, mode)
    for (const name of ['--orbe-bg','--orbe-surface','--orbe-border','--orbe-text','--orbe-muted','--orbe-primary','--orbe-primary-foreground','--orbe-focus']) token(block, name)
    assert.ok(contrast(token(block,'--orbe-text'),token(block,'--orbe-bg')) >= 4.5, `text/background contrast: ${palette} ${mode}`)
    assert.ok(contrast(token(block,'--orbe-text'),token(block,'--orbe-surface')) >= 4.5, `text/surface contrast: ${palette} ${mode}`)
    assert.ok(contrast(token(block,'--orbe-muted'),token(block,'--orbe-bg')) >= 4.5, `muted/background contrast: ${palette} ${mode}`)
    assert.ok(contrast(token(block,'--orbe-muted'),token(block,'--orbe-surface')) >= 4.5, `muted/surface contrast: ${palette} ${mode}`)
    assert.ok(contrast(token(block,'--orbe-primary-foreground'),token(block,'--orbe-primary')) >= 4.5, `primary contrast: ${palette} ${mode}`)
  }
})
test('palette cards contain the approved swatches', () => {
  for (const hex of ['#172D4D','#F4F1EA','#B58A45','#CFE8E1','#002941','#FD6E6E','#F5E8D9','#3F5228','#D8492E']) assert.ok(paletteConfig.includes(hex), `missing swatch ${hex}`)
})

test('financial route zebra is applied to complete rows, not individual cells', async () => {
  const refinement = await readFile(join(dir, '../../styles/palette-refinement.css'), 'utf8')
  assert.match(refinement, /\.route-table tbody tr:nth-child\(even\)[\s\S]*?background:/)
  assert.match(refinement, /\.route-table tbody > tr:nth-child\(even\) > td[\s\S]*?background-color:[\s\S]*?!important/)
  assert.match(refinement, /\.route-table tbody > tr > td[\s\S]*?background-color: var\(--orbe-surface\) !important/)
  assert.match(refinement, /:root\\[data-color-theme\\]\\[data-theme=\\\"dark\\\"\\] \\.route-table tbody > tr:nth-child\\(even\\) > td[\\s\\S]*?background-color:[\\s\\S]*?!important/)
  assert.doesNotMatch(refinement, /td:not\\(\\.route-income-cell\\):not\\(\\.route-expense-cell\\)/)
  assert.match(refinement, /nth-child\\(even\\) > td\\.route-balance-cell/)
  assert.match(refinement, /nth-child\\(even\\) > td\\.route-income-cell/)
  assert.match(refinement, /data-theme=\\\"light\\\"[\\s\\S]*?nth-child\\(odd\\) > td[\\s\\S]*?background-color:[\\s\\S]*?!important/)
  assert.match(refinement, /data-theme=\\\"light\\\"[\\s\\S]*?nth-child\\(even\\) > td[\\s\\S]*?background-color:[\\s\\S]*?!important/)
})

test('cream and olive dark mode uses warm neutral surfaces', () => {
  const block = blockFor('cream-olive', 'dark')
  assert.equal(token(block, '--orbe-bg'), '#211F1B')
  assert.equal(token(block, '--orbe-surface'), '#2D2A24')
  assert.equal(token(block, '--orbe-primary'), '#E58B72')
})
