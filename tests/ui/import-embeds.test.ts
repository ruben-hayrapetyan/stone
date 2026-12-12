/**
 * An imported vault's embeds show the files that came with it (PROGRESS.md decision 348). Stone reads
 * `![[Pasted.png]]` from its attachments folder, so a picture renamed on the way in showed the vault's own; and
 * `![[a/Untitled.png]]` from the vault's root, a folder the import did not keep, so it showed nothing.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-import-embeds-'))

beforeAll(() => {
  writeVault(from, {
    'Home.md': '![[Pasted.png]]\n\n![[a/Untitled.png|300]]\n\n![[b/Untitled.png]]\n',
    'Pasted.png': 'theirs',
    'a/Untitled.png': 'from a',
    'b/Untitled.png': 'from b'
  })
  writeVault(vault, { 'Attachments/Pasted.png': 'mine' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

/** What each embed shows, read as Stone reads it: a bare name from the attachments folder, a path from the root. */
const shown = (note: string): string[] =>
  [...note.matchAll(/!\[\[([^\]|]+)(\|[^\]]*)?\]\]/g)].map(([, target, rest]) => {
    const relPath = target.includes('/') ? target.replace(/^\//, '') : `Attachments/${target}`
    const file = path.join(vault, relPath)
    return `${fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : 'missing'}${rest ?? ''}`
  })

describe('an imported vault’s embeds (decision 348)', () => {
  it('show the files that came with it, and the vault keeps its own', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(from))
    ok(dir, 'eval', "window.stone.importer.run('markdown', 'Imported')")
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Home.md'), 'utf8')
    expect(shown(note)).toEqual(['theirs', 'from a|300', 'from b'])
    expect(fs.readFileSync(path.join(vault, 'Attachments', 'Pasted.png'), 'utf8')).toBe('mine')
  })
})
