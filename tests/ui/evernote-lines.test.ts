/**
 * An Evernote note's first line stays apart from the next (PROGRESS.md decision 358). Evernote writes the first line
 * of many notes as bare text and each line after it as a `<div>`, and the two came in as one run of words.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-evernote-lines-'))
const enex = path.join(from, 'Errands.enex')

beforeAll(() => {
  const content = '<en-note>Buy bread<div>Call Sam</div><div>Post the letter</div></en-note>'
  const note = `<note><title>Errands</title><content><![CDATA[${content}]]></content></note>`
  fs.writeFileSync(enex, `<?xml version="1.0"?>\n<en-export>${note}</en-export>\n`)
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

describe('an Evernote note’s lines (decision 358)', () => {
  it('come in apart, the first among them', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(enex))
    ok(dir, 'eval', "window.stone.importer.run('evernote', 'Imported')")
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Errands.md'), 'utf8')
    expect(note).toContain('Buy bread\n\nCall Sam\n\nPost the letter')
  })
})
