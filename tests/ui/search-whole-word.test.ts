/**
 * The vault search's "Whole words only" finds a word in any alphabet (PROGRESS.md decision 274). It wrapped the
 * query in `\b`, which knows only the letters A to Z, so an Armenian word was never a whole word.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Greeting.md': '# Greeting\n\nԲարև, աշխարհ.\nԲարևներ բոլորին.\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const rows = (): string[] => evalIn("[...document.querySelectorAll('.hit__linerow .hit__text')].map((row) => row.textContent.trim())")
const WHOLE_WORDS = '.filterbtn[data-tip="Whole words only"]'

describe('whole-word search (decision 274)', () => {
  it('lists the line where an Armenian word stands whole, and not the one where it begins a longer word', async () => {
    ok(dir, 'run', 'search')
    await until(() => evalIn<boolean>("document.querySelector('.searchview input') !== null"), Boolean)
    ok(dir, 'eval', `document.querySelector(${JSON.stringify(WHOLE_WORDS)}).click()`)
    await until(() => evalIn<string>(`document.querySelector(${JSON.stringify(WHOLE_WORDS)}).getAttribute('aria-pressed')`), (on) => on === 'true')
    ok(dir, 'click', 'css=.searchview input')
    ok(dir, 'type', 'Բարև')
    expect(await until(rows, (shown) => shown.length > 0, 5000)).toEqual(['Բարև, աշխարհ.'])
  })
})
