/**
 * An Evernote note's entities come in as the characters they name (PROGRESS.md decision 376). Evernote writes its
 * notes as XHTML, which names accented letters, dashes and quotes; only six names were known, so
 * `caf&eacute; &mdash; it&rsquo;s` came in as written.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-evernote-entities-'))
const enex = path.join(from, 'Cafe.enex')

beforeAll(() => {
  const content = '<en-note><div>Caf&eacute; &mdash; it&rsquo;s open &#128512; &copy; 2024</div></en-note>'
  const note = `<note><title>Cafe</title><content><![CDATA[${content}]]></content></note>`
  fs.writeFileSync(enex, `<?xml version="1.0"?>\n<en-export>${note}</en-export>\n`)
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

describe('an Evernote note’s entities (decision 376)', () => {
  it('come in as the characters they name', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(enex))
    ok(dir, 'eval', "window.stone.importer.run('evernote', 'Imported')")
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Cafe.md'), 'utf8')
    expect(note).toContain('Café — it’s open 😀 © 2024')
  })
})
