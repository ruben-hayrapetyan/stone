/**
 * The vault search looks for its query as typed, spaces and all (PROGRESS.md decision 275). It made every run of
 * spaces one and trimmed the ends, so `^    - `, a nested list item, listed the lines that start ` -`.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'List.md': '# List\n\n- top\n    - nested\n - odd\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const rows = (): string[] => evalIn("[...document.querySelectorAll('.hit__linerow .hit__text')].map((row) => row.textContent.trim())")
const REGEX = '.filterbtn[data-tip="Regular expression"]'

describe('a search with spaces in it (decision 275)', () => {
  it('lists only the nested list item for ^ and four spaces', async () => {
    ok(dir, 'run', 'search')
    await until(() => evalIn<boolean>("document.querySelector('.searchview input') !== null"), Boolean)
    ok(dir, 'eval', `document.querySelector(${JSON.stringify(REGEX)}).click()`)
    await until(() => evalIn<string>(`document.querySelector(${JSON.stringify(REGEX)}).getAttribute('aria-pressed')`), (on) => on === 'true')
    ok(dir, 'click', 'css=.searchview input')
    ok(dir, 'type', '^    - ')
    expect(await until(rows, (shown) => shown.length > 0, 5000)).toEqual(['- nested'])
  })
})
