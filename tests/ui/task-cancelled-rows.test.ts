/**
 * A cancelled task shows as cancelled in a view and a query block, and is never overdue (PROGRESS.md decision 427).
 * Both drew `- [-] Fix the gate` as an open task, and a view marked its past day in red as overdue.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Chores.md': '# Chores\n\n- [-] Fix the gate 📅 2026-01-05\n- [ ] Pay rent 📅 2026-01-05\n',
    'List.md': '# List\n\n```stone\nsource: tasks\n```\n\nEnd.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

interface Shown {
  text: string
  struck: boolean
  overdue: boolean
}

/** Each task a view shows: its words, whether they are struck, and whether its day is marked overdue. */
const viewRows = (): Shown[] =>
  evalIn<Shown[]>(`[...document.querySelectorAll('.dbview .task')].map((row) => ({
    text: row.querySelector('.task__text').textContent.trim(),
    struck: getComputedStyle(row.querySelector('.task__text')).textDecorationLine.includes('line-through'),
    overdue: row.querySelector('.badge--overdue') !== null
  }))`)

/** Each task a query block shows: its words and whether they are struck. */
const blockRows = (): Omit<Shown, 'overdue'>[] =>
  evalIn<Omit<Shown, 'overdue'>[]>(`[...document.querySelectorAll('.embedq__task')].map((row) => ({
    text: row.querySelector('.embedq__label').textContent.trim(),
    struck: getComputedStyle(row.querySelector('.embedq__label')).textDecorationLine.includes('line-through')
  }))`)

describe('a cancelled task (decision 427)', () => {
  it('is struck in a view of tasks, and its past day is not overdue', async () => {
    const view = { id: 'tasks', name: 'Tasks', icon: '', kind: 'table', source: 'tasks', folder: '', filters: [] }
    ok(dir, 'call', 'saveView', JSON.stringify({ ...view, sorts: [], groupBy: null, columns: ['title'] }))
    ok(dir, 'run', 'view-views')
    const rows = await until(viewRows, (found) => found.length === 2, 15_000)
    expect(rows).toEqual([
      { text: 'Fix the gate', struck: true, overdue: false },
      { text: 'Pay rent', struck: false, overdue: true }
    ])
  })

  it('is struck in a query block of tasks', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('List.md'))
    const rows = await until(blockRows, (found) => found.length === 2, 15_000)
    expect(rows).toEqual([
      { text: 'Fix the gate', struck: true },
      { text: 'Pay rent', struck: false }
    ])
  })
})
