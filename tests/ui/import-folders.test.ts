/**
 * An imported folder keeps its folders, and leaves its hidden ones out (PROGRESS.md decision 342). Every note went
 * into the import's destination itself, so `Projects/Website.md` and `Archive/Website.md` came in as `Website` and
 * `Website 2`; and a vault's `.trash` and `.obsidian` came in with it, deleted notes and plugin files included.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-import-folders-'))

beforeAll(() => {
  writeVault(from, {
    'Home.md': '# Home\n',
    'Projects/Website.md': 'The new site.\n',
    'Archive/Website.md': 'The old site.\n',
    '.trash/Deleted.md': 'Gone.\n',
    '.obsidian/plugins/tidy/README.md': 'A plugin.\n',
    '.obsidian/icon.png': 'icon'
  })
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

const imported = (relPath: string): string => fs.readFileSync(path.join(vault, 'Imported', relPath), 'utf8')

describe('an imported folder (decision 342)', () => {
  it('keeps its folders, and leaves its hidden ones out', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(from))
    const result = ok(dir, 'eval', "window.stone.importer.run('markdown', 'Imported')").value as { imported: number }
    expect(result.imported).toBe(3)
    expect(imported('Projects/Website.md')).toBe('The new site.\n')
    expect(imported('Archive/Website.md')).toBe('The old site.\n')
    expect(imported('Home.md')).toBe('# Home\n')
    expect(fs.readdirSync(path.join(vault, 'Imported')).sort()).toEqual(['Archive', 'Home.md', 'Projects'])
    expect(fs.existsSync(path.join(vault, 'Attachments', 'icon.png'))).toBe(false)
  })
})
