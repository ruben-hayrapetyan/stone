/**
 * ⌘Z in a table cell undoes the table's own edits, rows and cells alike, once nothing typed in the cell is left to
 * undo (third audit, editor 8). It undid only what was typed in the cell, so a row added by Enter stayed.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const TABLE = '| A | B |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |\n'

beforeAll(() => {
  writeVault(vault, { 'T4.md': TABLE })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(expression: string): T => ok(dir, 'eval', expression).value as T
const content = (): string => ok(dir, 'doc').content as string
/** The cell the caret is in, as `row,col`, or `text` when it is elsewhere. */
const caretIn = (): string => {
  const at = 'document.activeElement?.dataset'
  return evalIn(`${at}?.row ? \`\${${at}.row},\${${at}.col}\` : 'text'`)
}

describe('⌘Z in a table cell (third audit, editor 8)', () => {
  it('undoes what was typed in the cell, then the row Enter added with the cell written before it', async () => {
    ok(dir, 'call', 'openNote', '"T4.md"')
    const cell = '.note[data-focused="true"] [data-row="2"][data-col="1"]'
    await until(() => evalIn<boolean>(`Boolean(document.querySelector('${cell}'))`), Boolean)
    ok(dir, 'click', `css=${cell}`)
    ok(dir, 'press', 'End')
    ok(dir, 'type', 'Q')
    ok(dir, 'press', 'Enter')
    await until(content, (text) => text.split('\n').length === 6, 10_000)
    await until(caretIn, (at) => at === '3,0')
    ok(dir, 'type', 'Z')
    for (let i = 0; i < 3; i++) ok(dir, 'press', 'Mod+Z')
    expect(await until(content, (text) => text === TABLE, 5000).catch(content)).toBe(TABLE)
    expect(caretIn()).not.toBe('text')
  }, 60_000)

  it('brings the table’s edit back with ⌘⇧Z', async () => {
    ok(dir, 'press', 'Mod+Shift+Z')
    expect(await until(content, (text) => text.includes('4Q'), 5000).catch(content)).toContain('| 3   | 4Q  |')
  }, 60_000)
})
