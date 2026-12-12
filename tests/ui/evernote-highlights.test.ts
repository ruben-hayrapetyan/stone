/**
 * An Evernote highlight comes in as a highlight (PROGRESS.md decision 361). Evernote 10 writes one as a span styled
 * `--en-highlight`, and it came in as plain text.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-evernote-highlights-'))
const enex = path.join(from, 'Receipts.enex')

beforeAll(() => {
  const highlight = '<span style="--en-highlight:yellow;background-color: rgb(255, 239, 158);">the receipt</span>'
  const content = `<en-note><div>Keep ${highlight} for a year.</div></en-note>`
  const note = `<note><title>Receipts</title><content><![CDATA[${content}]]></content></note>`
  fs.writeFileSync(enex, `<?xml version="1.0"?>\n<en-export>${note}</en-export>\n`)
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

describe('an Evernote highlight (decision 361)', () => {
  it('comes in as a highlight', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(enex))
    ok(dir, 'eval', "window.stone.importer.run('evernote', 'Imported')")
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Receipts.md'), 'utf8')
    expect(note).toContain('Keep ==the receipt== for a year.')
  })
})
