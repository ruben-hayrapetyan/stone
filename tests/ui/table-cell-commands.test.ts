/**
 * A table cell's own commands (PROGRESS.md decision 605, the third audit's editor 22, built as the user chose on
 * 2026-12-14). ⌘B and ⌘I did nothing in a cell, and rows and columns were added and deleted only with ⌥⌘ arrows
 * and ⌥⌘⌫, which nothing announced: the palette had no such commands and the cell's right-click menu no such items.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const TABLE = 'Above.\n\n| Name | Qty |\n| --- | --- |\n| Apples | 3 |\n\nBelow.\n'

beforeAll(() => {
  writeVault(vault, { 'Bold.md': TABLE, 'Italic.md': TABLE, 'Palette.md': TABLE, 'Columns.md': TABLE, 'Menu.md': TABLE })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(expression: string): T => ok(dir, 'eval', expression).value as T
const cell = (row: number, col: number): string => `css=.note[data-focused="true"] [data-row="${row}"][data-col="${col}"]`
const caretIn = (): string => evalIn("`${document.activeElement.dataset.row},${document.activeElement.dataset.col}`")
const content = (): string => ok(dir, 'doc').content as string
const rows = (): string[][] =>
  content()
    .split('\n')
    .filter((line) => line.startsWith('|') && !/^\|(\s*:?-+:?\s*\|)+$/.test(line))
    .map((line) => line.slice(1, -1).split('|').map((part) => part.trim()))

async function intoFirstCell(relPath: string): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify(relPath))
  await until(() => evalIn<boolean>(`Boolean(document.querySelector('${cell(1, 0).slice(4)}'))`), Boolean)
  ok(dir, 'click', cell(1, 0))
  await until(caretIn, (at) => at === '1,0')
}

describe('a table cell (third audit, editor 22)', () => {
  it('makes what is selected in it bold with ⌘B', async () => {
    await intoFirstCell('Bold.md')
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'press', 'Mod+B')
    ok(dir, 'press', 'Escape')
    expect(await until(rows, (now) => now[1]?.[0] !== 'Apples', 5000).catch(rows)).toEqual([
      ['Name', 'Qty'],
      ['**Apples**', '3']
    ])
  })

  it('makes what is selected in it italic with ⌘I', async () => {
    await intoFirstCell('Italic.md')
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'press', 'Mod+I')
    ok(dir, 'press', 'Escape')
    expect(await until(rows, (now) => now[1]?.[0] !== 'Apples', 5000).catch(rows)).toEqual([
      ['Name', 'Qty'],
      ['*Apples*', '3']
    ])
  })

  it('adds a row below it from the palette, keeping what was typed, and goes into the new row', async () => {
    await intoFirstCell('Palette.md')
    ok(dir, 'press', 'End')
    ok(dir, 'type', 'X')
    ok(dir, 'press', 'Mod+K')
    ok(dir, 'type', 'Add a table row below')
    ok(dir, 'press', 'Enter')
    expect(await until(rows, (now) => now.length === 3, 5000).catch(rows)).toEqual([
      ['Name', 'Qty'],
      ['ApplesX', '3'],
      ['', '']
    ])
    expect(await until(caretIn, (at) => at === '2,0', 3000).catch(caretIn)).toBe('2,0')
  })

  it('deletes its column from the palette', async () => {
    await intoFirstCell('Columns.md')
    ok(dir, 'press', 'Mod+K')
    ok(dir, 'type', 'Delete the table column')
    ok(dir, 'press', 'Enter')
    expect(await until(rows, (now) => now[0]?.length === 1, 5000).catch(rows)).toEqual([['Qty'], ['3']])
  })

  it('offers rows and columns in its right-click menu, which add them', async () => {
    await intoFirstCell('Menu.md')
    ok(dir, 'click', '--right', cell(1, 0))
    const labels = (ok(dir, 'popup').items as { label?: string }[]).map((item) => item.label)
    expect(labels).toEqual(
      expect.arrayContaining([
        'Add a table row above',
        'Add a table row below',
        'Add a table column to the left',
        'Add a table column to the right',
        'Delete the table row',
        'Delete the table column'
      ])
    )
    ok(dir, 'popup', '--click', 'Add a table column to the right')
    expect(await until(rows, (now) => now[0]?.length === 3, 5000).catch(rows)).toEqual([
      ['Name', '', 'Qty'],
      ['Apples', '', '3']
    ])
  })
})
