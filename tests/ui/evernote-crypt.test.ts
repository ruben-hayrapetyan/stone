/**
 * Evernote's encrypted text comes in as a callout that says so, and the import says which note held it (PROGRESS.md
 * decision 343). Its tags were stripped and the cipher came in as a line of gibberish, without a word.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-evernote-crypt-'))
const enex = path.join(from, 'Secrets.enex')

beforeAll(() => {
  const crypt = '<en-crypt hint="my dog" cipher="AES" length="128">RU5DMHVSDvbI4aU5qE1Tt0x8kQ==</en-crypt>'
  const content = `<content><![CDATA[<en-note><div>${crypt}</div></en-note>]]></content>`
  const note = `<note><title>Passwords</title>${content}</note>`
  fs.writeFileSync(enex, `<?xml version="1.0"?>\n<en-export>${note}</en-export>\n`)
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

describe('Evernote’s encrypted text (decision 343)', () => {
  it('comes in as a callout that says so, and the import names its note', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(enex))
    const result = ok(dir, 'eval', "window.stone.importer.run('evernote', 'Imported')").value as {
      imported: number
      warnings: string[]
    }
    expect(result.imported).toBe(1)
    expect(result.warnings).toEqual(['"Passwords" holds encrypted text, which came in still encrypted.'])
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Passwords.md'), 'utf8')
    expect(note).toBe('> [!warning] Encrypted in Evernote, hint: my dog\n>\n> `RU5DMHVSDvbI4aU5qE1Tt0x8kQ==`\n')
  })
})
