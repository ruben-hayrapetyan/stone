/**
 * Clicking a table cell and clicking away leaves the note as it was (PROGRESS.md decision 424). A date cell's field
 * opened empty, and leaving it wrote `due: Sat Dec 19 2026 19:00:00 GMT-0500 (Eastern Standard Time)` in place of
 * `due: 2026-12-20`; a mapping's cell wrote "[object Object]".
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const JOB = '---\ndue: 2026-12-20\nplace: {city: Oslo}\nstatus: open\n---\n\nThe fence.\n'

beforeAll(() => {
  writeVault(vault, { 'Jobs/Paint.md': JOB })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const job = (): string => fs.readFileSync(path.join(vault, 'Jobs/Paint.md'), 'utf8')

const view = JSON.stringify({
  id: 'jobs',
  name: 'Jobs',
  icon: '',
  kind: 'table',
  source: 'notes',
  folder: 'Jobs',
  filters: [],
  sorts: [],
  groupBy: null,
  columns: ['title', 'due', 'place', 'status']
})

/** The table cell of a column, by its place among the view's columns. */
const cell = (column: number): string => `css=.dbtable tbody tr:nth-child(1) td:nth-child(${column})`

describe('a table cell clicked and left (decision 424)', () => {
  it('shows a date in its field, and leaves the date and a mapping as they were', async () => {
    ok(dir, 'call', 'saveView', view)
    ok(dir, 'run', 'view-views')
    await until(() => evalIn<number>("document.querySelectorAll('.dbtable tbody tr').length"), (rows) => rows === 1)

    ok(dir, 'click', cell(2))
    expect(evalIn<string>('document.activeElement.value')).toBe('2026-12-20')
    ok(dir, 'click', 'css=.dbview__count')
    ok(dir, 'click', cell(3))
    ok(dir, 'click', 'css=.dbview__count')

    // A change written after them, so a write they made would have landed before it.
    ok(dir, 'click', cell(4))
    ok(dir, 'press', 'Mod+a')
    ok(dir, 'type', 'done')
    ok(dir, 'press', 'Enter')
    await until(job, (text) => text.includes('status: done'), 10_000)
    expect(job()).toBe(JOB.replace('status: open', 'status: done'))
  })
})
