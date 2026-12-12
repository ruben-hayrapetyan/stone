/**
 * A link typed on a Mac reaches a note whose file name holds an accent written apart from its letter, as older Mac
 * disks and some sync tools write names (PROGRESS.md decision 282). `[[café]]` was a link to no note: Problems listed
 * it, and following it went to make a new note rather than open the one there.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const DECOMPOSED = 'cafe\u0301'

beforeAll(() => {
  writeVault(vault, { [`${DECOMPOSED}.md`]: 'Recipes for the day.\n', 'Menu.md': '# Menu\n\nSee [[caf\u00e9]].\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

describe('a link typed composed to a note named decomposed (decision 282)', () => {
  it('is no problem, and following it opens the note', async () => {
    await until(() => evalIn<{ relPath: string }[]>('window.stone.notes.list()').length, (count) => count >= 2)
    expect(evalIn<{ relPath: string }[]>('window.stone.notes.problems([])').map((found) => found.relPath)).not.toContain('Menu.md')
    ok(dir, 'call', 'openTarget', JSON.stringify('caf\u00e9'))
    expect(await until(() => ok(dir, 'state', 'activeRelPath').activeRelPath as string | null, (open) => open !== null && open !== 'Welcome.md', 5000)).toBe(
      `${DECOMPOSED}.md`
    )
  })
})
