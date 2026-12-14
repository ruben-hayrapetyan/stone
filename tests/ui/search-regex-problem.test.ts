/**
 * A regular expression that does not compile says so under the search field (PROGRESS.md decision 589, the third
 * audit's files-search 15). With regex on, `talo(` showed "0 matches in 0 notes", "Nothing found" and the operator
 * tips, never that the pattern was wrong; VS Code says so under the field.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Italo.md': '# Italo\n\nItalo is here.\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const said = (): string => evalIn<string>("document.querySelector('.searchview [role=\"alert\"]')?.textContent ?? ''")
const nothingFound = (): boolean =>
  evalIn<boolean>(
    "[...document.querySelectorAll('.searchview .empty__title')].some((title) => title.textContent === 'Nothing found')"
  )

describe('a regular expression that does not compile (third audit, files-search 15)', () => {
  it('says why under the field, rather than that nothing was found', async () => {
    ok(dir, 'run', 'search')
    ok(dir, 'click', 'css=.searchview__flags button[data-tip="Regular expression"]')
    ok(dir, 'click', 'css=.searchview__input')
    ok(dir, 'type', 'talo(')
    expect(await until(said, (text) => text !== '', 5000).catch(said)).toBe(
      'Not a valid regular expression: Unterminated group.'
    )
    expect(nothingFound()).toBe(false)
  })

  it('stops saying so once the pattern is finished, and lists what it finds', async () => {
    ok(dir, 'press', 'Mod+a')
    ok(dir, 'type', 'tal(o)')
    await until(said, (text) => text === '', 5000)
    const rows = (): number => evalIn<number>("document.querySelectorAll('.searchview .hit').length")
    expect(await until(rows, (count) => count > 0, 5000).catch(rows)).toBeGreaterThan(0)
  })
})
