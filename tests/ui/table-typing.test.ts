/**
 * Typing a table's markdown (PROGRESS.md decision 211). A table is drawn as a grid even with the caret in it,
 * and the grid pushes the caret out of its lines. So the moment typing made a line part of a table, the rule
 * under a header or a row under the last one, the caret was thrown out mid-line and the rest of the line
 * landed elsewhere: a table typed by hand came out scrambled.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const ROW_UNDER = 'Above.\n\n| Name | Qty |\n| --- | --- |\n| Apples | 3 |\n\n\nBelow.\n'

beforeAll(() => {
  writeVault(vault, { 'New.md': 'Start.\n\n', 'Row.md': ROW_UNDER })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(expression: string): T => ok(dir, 'eval', expression).value as T
const content = (): string => ok(dir, 'doc').content as string
const bodyCells = (): string[] =>
  evalIn("[...document.querySelectorAll('.note[data-focused=\"true\"] .cm-table td')].map((cell) => cell.textContent)")

async function caretAt(relPath: string, offset: number): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify(relPath))
  await until(content, (text) => text.length > 0)
  ok(dir, 'run', 'focus-note')
  ok(dir, 'select', String(offset), String(offset))
}

describe('typing a table’s markdown (decision 211)', () => {
  it('keeps every key where it was typed, line by line, and draws the grid once the caret leaves', async () => {
    await caretAt('New.md', 'Start.\n\n'.length)
    ok(dir, 'type', '| a | b |')
    ok(dir, 'press', 'Enter')
    ok(dir, 'type', '| --- | --- |')
    ok(dir, 'press', 'Enter')
    ok(dir, 'type', '| 1 | 2 |')
    expect(content()).toBe('Start.\n\n| a | b |\n| --- | --- |\n| 1 | 2 |')
    ok(dir, 'select', '0', '0')
    expect(await until(bodyCells, (cells) => cells.length > 0)).toEqual(['1', '2'])
  })

  it('puts a row typed under a table into it, and leaves the text below alone', async () => {
    await caretAt('Row.md', ROW_UNDER.indexOf('| Apples | 3 |\n') + '| Apples | 3 |\n'.length)
    ok(dir, 'type', '| Pears | 7 |')
    expect(content()).toBe('Above.\n\n| Name | Qty |\n| --- | --- |\n| Apples | 3 |\n| Pears | 7 |\n\nBelow.\n')
    ok(dir, 'select', '0', '0')
    expect(await until(bodyCells, (cells) => cells.length === 4)).toEqual(['Apples', '3', 'Pears', '7'])
  })
})
