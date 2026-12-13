/**
 * An Evernote note's title is read as XML reads it (PROGRESS.md decision 385). The importer's own decoder missed
 * `&apos;` and characters written as their numbers, so a note titled "Café '24" came in as "Caf&#233; &apos;24".
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-evernote-names-'))
const enex = path.join(from, 'Cafe.enex')

beforeAll(() => {
  const content = '<![CDATA[<en-note><div>Open.</div></en-note>]]>'
  const note = `<note><title>Caf&#233; &apos;24</title><content>${content}</content></note>`
  fs.writeFileSync(enex, `<?xml version="1.0"?>\n<en-export>${note}</en-export>\n`)
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

describe('an Evernote note’s title (decision 385)', () => {
  it('reads its entities as XML does', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(enex))
    ok(dir, 'eval', "window.stone.importer.run('evernote', 'Imported')")
    expect(fs.readdirSync(path.join(vault, 'Imported'))).toContain('Café \'24.md')
  })
})
