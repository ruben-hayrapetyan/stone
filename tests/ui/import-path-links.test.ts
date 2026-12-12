/**
 * An imported vault's links by path lead to the notes they did (PROGRESS.md decision 346). Obsidian writes
 * `[[Projects/Website]]` when two notes share a name; imported into a folder, the link named a path from the
 * vault's root that the note no longer had, and led to the vault's own `Projects/Website.md` instead.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-import-path-links-'))

beforeAll(() => {
  writeVault(from, {
    'Home.md': 'See [[Projects/Website]] and [[Archive/Website|the old site]].\n',
    'Projects/Website.md': 'The new site.\n',
    'Archive/Website.md': 'The old site.\n'
  })
  writeVault(vault, { 'Projects/Website.md': 'My own site.\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

const backlinks = (relPath: string): string[] =>
  (ok(dir, 'eval', `window.stone.notes.backlinks(${JSON.stringify(relPath)})`).value as { relPath: string }[]).map(
    (note) => note.relPath
  )

describe('an imported vault’s links by path (decision 346)', () => {
  it('lead to the notes they did, and read as they did', async () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(from))
    ok(dir, 'eval', "window.stone.importer.run('markdown', 'Imported')")
    const linked = await until(() => backlinks('Imported/Projects/Website.md'), (found) => found.length > 0, 15_000)
    expect(linked).toEqual(['Imported/Home.md'])
    expect(backlinks('Imported/Archive/Website.md')).toEqual(['Imported/Home.md'])
    expect(backlinks('Projects/Website.md')).toEqual([])
    expect(fs.readFileSync(path.join(vault, 'Imported', 'Home.md'), 'utf8')).toBe(
      'See [[Imported/Projects/Website|Projects/Website]] and [[Imported/Archive/Website|the old site]].\n'
    )
  })
})
