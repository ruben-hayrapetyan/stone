/**
 * Maths and `<br>` in a table cell are drawn, as in Obsidian (PROGRESS.md decision 598, the third audit's editor 24).
 * A cell drew code, bold and links, but showed `$x^2$ math` and `one<br>two` as typed, and `<br>` is the usual way to
 * break a line in a GFM cell.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Table.md':
      '# Table\n\n| Name | Value |\n| --- | --- |\n| $x^2$ math | one<br>two<br/>three |\n| $5 and $10 | plain |\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const cell = (row: number, col: number): string =>
  `document.querySelector('.note[data-focused="true"] [data-row="${row}"][data-col="${col}"]')`

describe('a table cell (third audit, editor 24)', () => {
  it('draws inline maths as maths', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Table.md'))
    ok(dir, 'run', 'focus-tree')
    const drawn = (): boolean => evalIn(`Boolean(${cell(1, 0)}?.querySelector('.cm-math .katex'))`)
    expect(await until(drawn, Boolean, 5000).catch(drawn)).toBe(true)
    expect(evalIn<string>(`${cell(1, 0)}.textContent`)).not.toContain('$')
  })

  it('breaks the line at each <br>, written either way', () => {
    expect(evalIn<number>(`${cell(1, 1)}.querySelectorAll('br').length`)).toBe(2)
    expect(evalIn<string>(`${cell(1, 1)}.innerText`)).toBe('one\ntwo\nthree')
  })

  it('leaves dollars that are no maths as written', () => {
    expect(evalIn<string>(`${cell(2, 0)}.textContent`)).toBe('$5 and $10')
  })
})
