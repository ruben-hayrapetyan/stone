/**
 * The properties table at the top of a page in Notion's HTML export is read as frontmatter (PROGRESS.md decision
 * 500), as the markdown export's are, so both exports give the same note. It came in as a table in the body.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const exported = path.join(dir, 'exported')

beforeAll(() => {
  const row = (name: string, value: string): string => `<tr class="property-row"><th>${name}</th><td>${value}</td></tr>`
  const tag = (name: string): string => `<span class="selected-value select-value-color-red">${name}</span>`
  const properties =
    '<table class="properties"><tbody>' +
    row('Status', '<span class="status-value">Done</span>') +
    row('Tags', `${tag('Urgent')}${tag('Work')}`) +
    '</tbody></table>'
  writeVault(exported, {
    'Trip 0123456789abcdef0123456789abcdef.html': `<html><body>${properties}<p>Pack light.</p></body></html>`
  })
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a Notion HTML page’s properties (decision 500)', () => {
  it('come in as its frontmatter, the table gone from its body', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(exported))
    ok(dir, 'eval', "window.stone.importer.run('notion', 'Imported')")
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Trip.md'), 'utf8')
    expect(note).toBe('---\nstatus: Done\ntags: [Urgent, Work]\n---\n\nPack light.\n')
  })
})
