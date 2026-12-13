/**
 * A note exported as Markdown or HTML from its menu holds what was typed just before (PROGRESS.md decision 475). The
 * export reads the note as last saved, and typing is saved a moment after the last key, so the file quietly missed
 * what was typed in that moment. Exporting as PDF already saved first.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const out = path.join(dir, 'exported')

beforeAll(() => {
  writeVault(vault, { 'Plan.md': '# Plan\n\nFirst line.\n' })
  fs.mkdirSync(out, { recursive: true })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

async function typeThenExport(words: string, kind: 'Markdown' | 'HTML', file: string): Promise<string> {
  ok(dir, 'click', 'css=.cm-content')
  ok(dir, 'press', 'Mod+End')
  ok(dir, 'type', words)
  ok(dir, 'dialogs', '--answer', JSON.stringify(file))
  ok(dir, 'click', 'label=More actions')
  ok(dir, 'click', 'text=Export as')
  ok(dir, 'click', `text=${kind}`)
  return until(() => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''), (text) => text !== '', 8000)
}

describe('a note exported from its menu straight after typing (decision 475)', () => {
  it('as Markdown holds the words just typed', async () => {
    ok(dir, 'call', 'openNote', '"Plan.md"')
    await until(() => ok(dir, 'state', 'activeRelPath').activeRelPath, (open) => open === 'Plan.md')
    expect(await typeThenExport(' Typed before export.', 'Markdown', path.join(out, 'Plan.md'))).toContain(
      'Typed before export.'
    )
  })

  it('as HTML holds the words just typed', async () => {
    expect(await typeThenExport(' And again.', 'HTML', path.join(out, 'Plan.html'))).toContain('And again.')
  })
})
