/**
 * An import follows a symbolic link in the folder it reads, to a folder or a note, as Obsidian does (PROGRESS.md
 * decision 568, the third audit's import 18). A vault with a linked folder `Shared` and a linked note `Linked file.md`
 * came in as its own note alone, "imported: 1", and its links to the linked notes led nowhere.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-import-symlinks-'))
const source = path.join(root, 'obsidian')

beforeAll(() => {
  writeVault(source, { 'Own.md': '# Own\n\nSee [[Shared note]] and [[Linked file]].\n' })
  writeVault(path.join(root, 'shared-src'), { 'Shared note.md': '# Shared note\n\nShared words.\n' })
  writeVault(path.join(root, 'outside'), { 'Linked file.md': '# Linked file\n\nLinked words.\n' })
  fs.symlinkSync(path.join(root, 'shared-src'), path.join(source, 'Shared'), 'dir')
  fs.symlinkSync(path.join(root, 'outside', 'Linked file.md'), path.join(source, 'Linked file.md'))
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(root, { recursive: true, force: true })
})

describe('an import over symbolic links (third audit, import 18)', () => {
  it('brings in a linked folder’s notes and a linked note where the links put them, linked to', async () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(source))
    const result = ok(dir, 'eval', "window.stone.importer.run('markdown', 'Imported')").value as { imported: number }
    expect(result.imported).toBe(3)
    const imported = path.join(vault, 'Imported')
    expect(fs.readFileSync(path.join(imported, 'Shared', 'Shared note.md'), 'utf8')).toContain('Shared words.')
    expect(fs.readFileSync(path.join(imported, 'Linked file.md'), 'utf8')).toContain('Linked words.')
    expect(fs.lstatSync(path.join(imported, 'Shared')).isSymbolicLink()).toBe(false)
    const backlinks = (relPath: string) => (): string[] =>
      (ok(dir, 'eval', `window.stone.notes.backlinks(${JSON.stringify(relPath)})`).value as { relPath: string }[]).map(
        (meta) => meta.relPath
      )
    for (const relPath of ['Imported/Shared/Shared note.md', 'Imported/Linked file.md']) {
      const linkers = await until(backlinks(relPath), (found) => found.length > 0, 15_000).catch(backlinks(relPath))
      expect(linkers).toEqual(['Imported/Own.md'])
    }
  })
})
