/**
 * A table imported from Evernote becomes a markdown table (PROGRESS.md decision 335). Its cells ran together, so
 * "Name" and "Qty" read "NameQty".
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-evernote-tables-'))
const enex = path.join(from, 'Lists.enex')

beforeAll(() => {
  const row = (a: string, b: string): string => `<tr><td><div>${a}</div></td><td><div>${b}</div></td></tr>`
  const table = `<table><tbody>${row('Name', 'Qty')}${row('Eggs', '6')}${row('Flour', '500 g')}</tbody></table>`
  const note = `<note><title>Shopping</title><content><![CDATA[<en-note>${table}</en-note>]]></content></note>`
  fs.writeFileSync(enex, `<?xml version="1.0"?>\n<en-export>${note}</en-export>\n`)
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

describe('a table imported from Evernote (decision 335)', () => {
  it('becomes a markdown table', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(enex))
    const result = ok(dir, 'eval', "window.stone.importer.run('evernote', 'Imported')").value as { imported: number }
    expect(result.imported).toBe(1)
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Shopping.md'), 'utf8')
    expect(note).toContain('| Name | Qty |\n| --- | --- |\n| Eggs | 6 |\n| Flour | 500 g |')
  })
})
