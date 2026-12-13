/**
 * Each row in the trash shows the folder it came from under its name (PROGRESS.md decision 511). Two notes named
 * "Bob" from different folders looked alike there, though each is restored to its own folder.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Work/People/Bob.md': '# Bob\n\nFrom work.\n',
    'Home/Bob.md': '# Bob\n\nFrom home.\n',
    'Loose.md': '# Loose\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const ROWS = `[...document.querySelectorAll('.trashrow')].map((row) =>
  [row.querySelector('b').textContent, row.querySelector('.trashrow__from')?.textContent ?? null])`

describe('the trash (decision 511)', () => {
  it('shows under each note’s name the folder it came from, the vault root for one at the top', async () => {
    for (const note of ['Work/People/Bob.md', 'Home/Bob.md', 'Loose.md']) {
      ok(dir, 'call', 'deleteNote', JSON.stringify(note), 'true')
    }
    ok(dir, 'run', 'view-trash')
    const rows = await until(() => ok(dir, 'eval', ROWS).value as string[][], (found) => found.length === 3, 15_000)
    expect([...rows].sort()).toEqual([
      ['Bob', 'Home'],
      ['Bob', 'Work/People'],
      ['Loose', 'Vault root']
    ])
  })
})
