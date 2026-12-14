/**
 * Leaving a table cell after typing in it (PROGRESS.md decision 203). What was typed is written as the cell is
 * left, the table is drawn again, and the new table put the caret back in the cell just written, whatever the
 * way out: Tab and a click went back to it, so the next words landed in the wrong cell, and Escape or the
 * arrow off the last row kept the caret in the table.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const TABLE = 'Above.\n\n| Name | Qty |\n| --- | --- |\n| Apples | 3 |\n\nBelow.\n'
const NESTED = '- Shopping list\n\n  | Name | Qty |\n  | --- | --- |\n  | Apples | 3 |\n- After\n'

beforeAll(() => {
  writeVault(vault, { 'Tab.md': TABLE, 'Click.md': TABLE, 'Escape.md': TABLE, 'Down.md': TABLE, 'All.md': TABLE, 'Untouched.md': TABLE, 'Nested.md': NESTED })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(expression: string): T => ok(dir, 'eval', expression).value as T
const cell = (row: number, col: number): string => `css=.note[data-focused="true"] [data-row="${row}"][data-col="${col}"]`
/** The cell the caret is in, as `row,col`, or `text` when it is in the note's text. */
const caretIn = (): string =>
  evalIn(
    "document.activeElement.classList.contains('cm-content') ? 'text' : `${document.activeElement.dataset.row},${document.activeElement.dataset.col}`"
  )
const content = (): string => ok(dir, 'doc').content as string

/** Open a note and type at the end of its first body cell. */
async function typeInFirstCell(relPath: string): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify(relPath))
  await until(() => evalIn<boolean>(`Boolean(document.querySelector('.note[data-focused="true"] [data-row="1"][data-col="0"]'))`), Boolean)
  ok(dir, 'click', cell(1, 0))
  await until(caretIn, (at) => at === '1,0')
  ok(dir, 'press', 'End')
  ok(dir, 'type', 'X')
}

describe('leaving a table cell after typing in it (decision 203)', () => {
  it('Tab keeps what was typed and moves on to the next cell', async () => {
    await typeInFirstCell('Tab.md')
    ok(dir, 'press', 'Tab')
    await until(() => content(), (text) => text.includes('ApplesX'))
    expect(await until(caretIn, (at) => at !== '1,0', 1000).catch(() => caretIn())).toBe('1,1')
  })

  it('a click on another cell keeps what was typed and moves there', async () => {
    await typeInFirstCell('Click.md')
    ok(dir, 'click', cell(1, 1))
    await until(() => content(), (text) => text.includes('ApplesX'))
    expect(await until(caretIn, (at) => at !== '1,0', 1000).catch(() => caretIn())).toBe('1,1')
  })

  it('Escape keeps what was typed and goes back to the text', async () => {
    await typeInFirstCell('Escape.md')
    ok(dir, 'press', 'Escape')
    await until(() => content(), (text) => text.includes('ApplesX'))
    expect(await until(caretIn, (at) => at === 'text', 1000).catch(() => caretIn())).toBe('text')
  })

  it('the arrow off the last row keeps what was typed and goes to the line below the table', async () => {
    await typeInFirstCell('Down.md')
    ok(dir, 'press', 'ArrowDown')
    await until(() => content(), (text) => text.includes('ApplesX'))
    expect(await until(caretIn, (at) => at === 'text', 1000).catch(() => caretIn())).toBe('text')
    expect(ok(dir, 'doc').selection).toMatchObject({ line: 6 })
  })
})

describe('a table only passed through (decision 210)', () => {
  it('stays as written when its cells are visited and left without typing', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Untouched.md'))
    await until(() => evalIn<boolean>(`Boolean(document.querySelector('.note[data-focused="true"] [data-row="1"][data-col="0"]'))`), Boolean)
    ok(dir, 'click', cell(1, 0))
    await until(caretIn, (at) => at === '1,0')
    ok(dir, 'press', 'Tab')
    await until(caretIn, (at) => at === '1,1')
    ok(dir, 'click', cell(0, 0))
    await until(caretIn, (at) => at === '0,0')
    ok(dir, 'press', 'Escape')
    await until(caretIn, (at) => at === 'text')
    expect(content()).toBe(TABLE)
  })
})

describe('select all in a table cell (decision 209)', () => {
  it('selects the cell’s text, so what is typed next replaces only that', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('All.md'))
    await until(() => evalIn<boolean>(`Boolean(document.querySelector('.note[data-focused="true"] [data-row="1"][data-col="0"]'))`), Boolean)
    ok(dir, 'click', cell(1, 0))
    await until(caretIn, (at) => at === '1,0')
    ok(dir, 'press', 'Mod+a')
    expect(caretIn()).toBe('1,0')
    expect(evalIn<string>('String(getSelection())')).toBe('Apples')
    ok(dir, 'type', 'Pears')
    ok(dir, 'press', 'Escape')
    await until(content, (text) => text.includes('Pears'))
    expect(content()).toMatch(/^Above\.\n\n\| Name +\| Qty \|\n\| -+ \| --- \|\n\| Pears +\| 3 +\|\n\nBelow\.\n$/)
  })
})

describe('a table under a list item (third audit, editor 3)', () => {
  it('stays under the item when a cell is written, every line at its indent', async () => {
    await typeInFirstCell('Nested.md')
    ok(dir, 'press', 'Escape')
    await until(content, (text) => text.includes('ApplesX'))
    expect(content().split('\n')).toEqual([
      '- Shopping list',
      '',
      '  | Name    | Qty |',
      '  | ------- | --- |',
      '  | ApplesX | 3   |',
      '- After',
      ''
    ])
  })
})
