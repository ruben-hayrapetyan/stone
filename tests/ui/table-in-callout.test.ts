/**
 * A table inside a callout or a quote is drawn as a table, in the callout's tint or beside the quote's bar, and an
 * edit to a cell keeps its quote marks (third audit, editor 6). It was drawn as lines of pipes and dashes.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const CALLOUT = ['> [!note] Prices', '> | Col | Val |', '> | --- | --- |', '> | x | 1 |']
const QUOTE = ['> | Q | A |', '> | --- | --- |', '> | y | 2 |']

beforeAll(() => {
  writeVault(vault, { 'Quoted.md': `${CALLOUT.join('\n')}\n\nBetween.\n\n${QUOTE.join('\n')}\n\nAfter.\n` })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(expression: string): T => ok(dir, 'eval', expression).value as T
const note = '.note[data-focused="true"]'
const content = (): string => ok(dir, 'doc').content as string
/** Each table's shell classes, top to bottom. */
const shells = (): string[] =>
  evalIn(`[...document.querySelectorAll('${note} .cm-table')].map((table) => table.parentElement.className)`)

describe('a table in a callout or a quote (third audit, editor 6)', () => {
  it('is drawn as a table, in the callout’s tint or beside the quote’s bar', async () => {
    ok(dir, 'call', 'openNote', '"Quoted.md"')
    const drawn = await until(shells, (list) => list.length === 2, 10_000).catch(shells)
    expect(drawn.length).toBe(2)
    expect(drawn[0].split(' ')).toEqual(expect.arrayContaining(['cm-block--callout', 'tok-callout-note']))
    expect(drawn[0].split(' ')).toContain('cm-block--callout-last')
    expect(drawn[1].split(' ')).toContain('cm-block--quote')
  }, 60_000)

  it('keeps its quote marks when a cell is edited', async () => {
    ok(dir, 'click', `css=${note} .cm-block--callout [data-row="1"][data-col="1"]`)
    ok(dir, 'press', 'End')
    ok(dir, 'type', '0')
    ok(dir, 'press', 'Tab')
    await until(content, (text) => text.includes('10'), 10_000)
    expect(content().split('\n').slice(0, 4)).toEqual([
      '> [!note] Prices',
      '> | Col | Val |',
      '> | --- | --- |',
      '> | x   | 10  |'
    ])
  }, 60_000)
})
