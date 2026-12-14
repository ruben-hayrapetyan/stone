/**
 * A row with more cells than its header (third audit, editor 5): GFM ignores the cells past the header's count. The
 * editor drew them as a column with an empty header and wrote that column into the file on the first edit.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const ROWS = ['| Name | Qty | Notes |', '| --- | --- | --- |', '| Apples | 3 | Red |', '| Pears | 12 | `a | b` code |']
const TABLE = `Above.\n\n${ROWS.join('\n')}\n`

beforeAll(() => {
  writeVault(vault, { 'Tables.md': TABLE })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(expression: string): T => ok(dir, 'eval', expression).value as T
const table = '.note[data-focused="true"] .cm-table-widget, .note[data-focused="true"] table'
const content = (): string => ok(dir, 'doc').content as string

describe('a table with a row longer than its header (third audit, editor 5)', () => {
  it('is drawn as wide as its header, and an edit elsewhere leaves the header and the long row', async () => {
    ok(dir, 'call', 'openNote', '"Tables.md"')
    const first = '.note[data-focused="true"] [data-row="1"][data-col="0"]'
    await until(() => evalIn<boolean>(`Boolean(document.querySelector('${first}'))`), Boolean)
    const columns = evalIn<number>(`document.querySelector('${table}').querySelectorAll('tr')[0].children.length`)
    const drawn = evalIn<number>(`document.querySelectorAll('.note[data-focused="true"] [data-row="2"]').length`)
    ok(dir, 'click', `css=${first}`)
    ok(dir, 'press', 'End')
    ok(dir, 'type', 'X')
    ok(dir, 'press', 'Tab')
    await until(content, (text) => text.includes('ApplesX'), 10_000)
    const lines = content().split('\n')
    expect(lines[2]).toBe('| Name    | Qty | Notes |')
    expect(lines[5]).toBe('| Pears   | 12  | `a    | b` code |')
    expect([columns, drawn]).toEqual([3, 3])
  }, 60_000)
})
