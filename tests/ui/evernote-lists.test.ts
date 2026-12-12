/**
 * An ordered list imported from Evernote keeps its numbers (PROGRESS.md decision 334). Every item was written as a
 * bullet, so a recipe's steps lost their order's numbers.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-evernote-lists-'))
const enex = path.join(from, 'Recipes.enex')

beforeAll(() => {
  const steps = '<ol><li><div>Preheat the oven</div></li><li><div>Mix</div><ul><li>flour</li></ul></li></ol>'
  const note = `<note><title>Bread</title><content><![CDATA[<en-note>${steps}</en-note>]]></content></note>`
  fs.writeFileSync(enex, `<?xml version="1.0"?>\n<en-export>${note}</en-export>\n`)
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

describe('an ordered list imported from Evernote (decision 334)', () => {
  it('keeps its numbers, with a list inside it nested', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(enex))
    const result = ok(dir, 'eval', "window.stone.importer.run('evernote', 'Imported')").value as { imported: number }
    expect(result.imported).toBe(1)
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Bread.md'), 'utf8')
    expect(note).toContain('1. Preheat the oven\n\n2. Mix\n\n   - flour')
  })
})
