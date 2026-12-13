/**
 * A search takes `-word` as "without" (PROGRESS.md decision 495): `tea -toast` listed the note holding both words
 * first, since `-toast` was searched as one more word.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Both.md': '# Both\n\nTea and toast.\n',
    'Tea.md': '# Tea\n\nA pot of tea.\n',
    'Toast.md': '# Toast\n\nToast alone.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const notes = (): string[] => evalIn("[...document.querySelectorAll('.hit__head b')].map((name) => name.textContent)")

describe('a search with -word (decision 495)', () => {
  it('lists only the notes without the word', async () => {
    ok(dir, 'run', 'search')
    await until(() => evalIn<boolean>("document.querySelector('.searchview input') !== null"), Boolean)
    ok(dir, 'click', 'css=.searchview input')
    ok(dir, 'type', 'tea ')
    ok(dir, 'type', '-toast')
    expect(await until(notes, (shown) => shown.length === 1, 5000)).toEqual(['Tea'])
  })
})
