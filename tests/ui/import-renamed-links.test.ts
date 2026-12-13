/**
 * A link by name to an imported note the import wrote under another name leads to it (PROGRESS.md decision 498).
 * Imported beside the vault's own "Ideas", an exported vault's "Ideas" was written as "Ideas 2", and its notes'
 * `[[Ideas]]` led to the vault's own note.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const exported = path.join(dir, 'exported')

beforeAll(() => {
  writeVault(exported, {
    'Home.md': '# Home\n\nSee [[Ideas]] and [[Plan]].\n',
    'Ideas.md': '# Ideas\n\nThe imported ideas.\n',
    'Plan.md': '# Plan\n\nThe imported plan.\n'
  })
  writeVault(vault, { 'Imported/Ideas.md': '# Ideas\n\nThe vault’s own ideas.\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a link by name to an imported note written under another name (decision 498)', () => {
  it('leads to the imported note, keeping its words', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(exported))
    ok(dir, 'eval', "window.stone.importer.run('markdown', 'Imported')")
    const home = fs.readFileSync(path.join(vault, 'Imported', 'Home.md'), 'utf8')
    expect(home).toBe('# Home\n\nSee [[Imported/Ideas 2|Ideas]] and [[Plan]].\n')
    expect(fs.readFileSync(path.join(vault, 'Imported', 'Ideas 2.md'), 'utf8')).toContain('The imported ideas.')
  })
})
