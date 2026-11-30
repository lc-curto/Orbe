import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const header = await readFile(new URL('../src/shared/components/PageHeader.tsx', import.meta.url), 'utf8')
const shell = await readFile(new URL('../src/styles/app-shell.css', import.meta.url), 'utf8')

test('PageHeader hides the help indicator when no contextual action/content is supplied', () => {
  assert.match(header, /\{onHelpClick \? <button[\s\S]*?onClick=\{onHelpClick\}/)
  assert.match(header, /<\/button> : null\}/)
  assert.doesNotMatch(header, /aria-hidden="true"/)
  assert.doesNotMatch(header, /Ajuda contextual a disponibilizar/)
})

test('narrow mobile layout constrains page width and keeps movement quick filters on one line', () => {
  const narrowRules = shell.slice(shell.lastIndexOf('@media (max-width: 445px)'))
  assert.ok(narrowRules.includes('width: 100%'))
  assert.ok(narrowRules.includes('min-width: 0'))
  assert.match(narrowRules, /\.movement-filter-row \.filter-chips[\s\S]*?flex-wrap: nowrap/)
  assert.match(narrowRules, /\.movement-filter-row \.filter-chips[\s\S]*?overflow-x: auto/)
  assert.match(narrowRules, /\.movement-filter-row \.filter-chips::-webkit-scrollbar[\s\S]*?display: block/)
  assert.match(narrowRules, /\.movement-row-wrap \.movement-content-main[\s\S]*?flex: 1 1 0/)
})
