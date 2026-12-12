/**
 * A quote imported from Evernote keeps its lines apart (PROGRESS.md decision 337). Its tags were stripped before
 * anything else read them, so "One." and "Two." came in as "> One.Two.".
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-evernote-quotes-'))
const enex = path.join(from, 'Quotes.enex')

beforeAll(() => {
  const quote = '<blockquote><div>One.</div><div>Two.</div></blockquote>'
  const note = `<note><title>Sayings</title><content><![CDATA[<en-note>${quote}</en-note>]]></content></note>`
  fs.writeFileSync(enex, `<?xml version="1.0"?>\n<en-export>${note}</en-export>\n`)
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

describe('a quote imported from Evernote (decision 337)', () => {
  it('keeps its lines apart', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(enex))
    const result = ok(dir, 'eval', "window.stone.importer.run('evernote', 'Imported')").value as { imported: number }
    expect(result.imported).toBe(1)
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Sayings.md'), 'utf8')
    expect(note).toContain('> One.\n>\n> Two.')
  })
})
