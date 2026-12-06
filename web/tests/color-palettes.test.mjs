import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const dir = join(dirname(fileURLToPath(import.meta.url)), '../src/features/theme')
const css = await readFile(join(dir, 'color-palettes.css'), 'utf8')
const paletteConfig = await readFile(join(dir, 'colorPalettes.ts'), 'utf8')
const provider = await readFile(join(dir, 'ThemeProvider.tsx'), 'utf8')
const themeStyles = await readFile(join(dir, '../../styles/theme.css'), 'utf8')

const palettes = ['obsidian', 'paper', 'pulse', 'blush']
const modes = ['light', 'dark']

function blockFor(palette, mode) {
  const selector = `:root[data-color-theme="${palette}"][data-theme="${mode}"]`
  const start = css.indexOf(selector)
  assert.notEqual(start, -1, `missing ${mode} tokens for ${palette}`)
  return css.slice(start, css.indexOf('}', start))
}

function luminance(hex) {
  const values = [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255)
  const linear = values.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

function contrast(first, second) {
  const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a)
  return (lighter + 0.05) / (darker + 0.05)
}

function token(block, name) {
  const match = block.match(new RegExp(name + ':\\s*(#[0-9A-Fa-f]{6})'))
  assert.ok(match, `missing token ${name}`)
  return match[1]
}

test('all eight identity/mode combinations define the semantic theme contract', () => {
  for (const palette of palettes) {
    for (const mode of modes) {
      const block = blockFor(palette, mode)
      for (const name of [
        '--orbe-bg', '--orbe-surface', '--orbe-surface-muted', '--orbe-border',
        '--orbe-border-strong', '--orbe-text', '--orbe-muted', '--orbe-primary',
        '--orbe-primary-soft', '--orbe-primary-foreground', '--orbe-primary-button-text',
        '--orbe-focus', '--orbe-selected-bg', '--orbe-selected-border',
        '--orbe-success', '--orbe-success-soft', '--orbe-danger', '--orbe-danger-soft',
        '--orbe-warning', '--orbe-warning-soft', '--orbe-input-surface',
      ]) token(block, name)

      assert.ok(contrast(token(block, '--orbe-text'), token(block, '--orbe-bg')) >= 4.5, `text/background: ${palette} ${mode}`)
      assert.ok(contrast(token(block, '--orbe-text'), token(block, '--orbe-surface')) >= 4.5, `text/surface: ${palette} ${mode}`)
      assert.ok(contrast(token(block, '--orbe-muted'), token(block, '--orbe-bg')) >= 4.5, `muted/background: ${palette} ${mode}`)
      assert.ok(contrast(token(block, '--orbe-muted'), token(block, '--orbe-surface')) >= 4.5, `muted/surface: ${palette} ${mode}`)
      assert.ok(contrast(token(block, '--orbe-primary'), token(block, '--orbe-primary-soft')) >= 4.5, `primary/selected surface: ${palette} ${mode}`)
      assert.ok(contrast(token(block, '--orbe-primary-button-text'), token(block, '--orbe-primary')) >= 4.5, `primary button: ${palette} ${mode}`)
      assert.ok(contrast(token(block, '--orbe-success'), token(block, '--orbe-success-soft')) >= 4.5, `success state: ${palette} ${mode}`)
      assert.ok(contrast(token(block, '--orbe-danger'), token(block, '--orbe-danger-soft')) >= 4.5, `danger state: ${palette} ${mode}`)
      assert.ok(contrast(token(block, '--orbe-warning'), token(block, '--orbe-warning-soft')) >= 4.5, `warning state: ${palette} ${mode}`)
    }
  }
})

test('the four selectable identities have distinct names and approved visual directions', () => {
  for (const name of ['Obsidian', 'Paper', 'Pulse', 'Blush']) assert.ok(paletteConfig.includes(name), `missing identity ${name}`)
  for (const value of palettes) assert.match(paletteConfig, new RegExp(`value: '${value}'`))
  assert.equal(new Set(palettes.map((palette) => token(blockFor(palette, 'light'), '--orbe-primary'))).size, 4)
  assert.equal(new Set(palettes.map((palette) => token(blockFor(palette, 'dark'), '--orbe-bg'))).size, 4)
})

test('legacy palette preferences migrate to the nearest approved identity', () => {
  assert.match(provider, /'navy-gold': 'obsidian'/)
  assert.match(provider, /'mint-coral': 'blush'/)
  assert.match(provider, /'cream-olive': 'paper'/)
  assert.match(provider, /isColorPalette\(saved\)/)
  assert.match(provider, /COLOR_PALETTE_STORAGE_KEY/)
  assert.match(provider, /THEME_STORAGE_KEY/)
})

test('dark theme overrides use semantic tokens rather than hardcoded identity colors', () => {
  assert.doesNotMatch(themeStyles, /#[0-9a-fA-F]{6}/)
  assert.match(themeStyles, /var\(--orbe-selected-bg\)/)
  assert.match(themeStyles, /var\(--orbe-success-soft\)/)
  assert.match(themeStyles, /var\(--orbe-danger-soft\)/)
})

test('financial route zebra retains the scoped legacy cell-fill compatibility rules', async () => {
  const refinement = await readFile(join(dir, '../../styles/palette-refinement.css'), 'utf8')
  assert.match(refinement, /\.route-table tbody > tr:nth-child\(even\) > td[\s\S]*?background-color:[\s\S]*?!important/)
  assert.match(refinement, /\.route-table tbody > tr > td[\s\S]*?background-color: var\(--orbe-surface\) !important/)
  assert.match(refinement, /:root\[data-color-theme\]\[data-theme="dark"\] \.route-table tbody > tr:nth-child\(even\) > td[\s\S]*?background-color:[\s\S]*?!important/)
  assert.match(refinement, /data-theme="light"[\s\S]*?nth-child\(odd\) > td[\s\S]*?background-color:[\s\S]*?!important/)
  assert.match(refinement, /data-theme="light"[\s\S]*?nth-child\(even\) > td[\s\S]*?background-color:[\s\S]*?!important/)
})
