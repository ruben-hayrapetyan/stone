/**
 * A board has a column for each value its property takes in the vault, empty or not (third audit, canvas-views 12). A
 * board of the notes not Done, grouped by status, had only "Doing" and "Todo": no column to drag a finished card into.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  const status = (value: string): string => `---\nstatus: ${value}\n---\n`
  writeVault(vault, {
    'Tasks/Paint.md': status('Doing'),
    'Tasks/Sand.md': status('Doing'),
    'Tasks/Fix.md': status('Todo'),
    'Tasks/Wash.md': status('Todo'),
    'Tasks/Buy.md': status('Done'),
    'Tasks/Call.md': status('Done')
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const board = JSON.stringify({
  ...{ id: 'open', name: 'Open', icon: '', kind: 'board', source: 'notes', folder: 'Tasks' },
  filters: [{ property: 'status', op: 'is-not', value: 'Done' }],
  ...{ sorts: [], groupBy: 'status', columns: ['title'] }
})

/** Each column's heading and the cards in it, as `Doing: Paint,Sand`. */
const columns = (): string[] =>
  ok(
    dir,
    'eval',
    `[...document.querySelectorAll('.board__column')].map((column) => column.querySelector('.board__head .eyebrow')
      .textContent + ': ' + [...column.querySelectorAll('.board__card b')].map((b) => b.textContent.trim()).join(','))`
  ).value as string[]

describe('a board of the notes not Done, grouped by status (third audit, canvas-views 12)', () => {
  it('has an empty Done column, and a card dragged there is Done', async () => {
    ok(dir, 'call', 'saveView', board)
    ok(dir, 'run', 'view-views')
    await until(columns, (list) => list.some((column) => column.startsWith('Todo: ')), 15_000)
    expect(columns()).toContain('Done: ')
    const todo = columns().findIndex((column) => column.startsWith('Todo: '))
    const first = columns()[todo].slice('Todo: '.length).split(',')[0]
    const from = `css=.board__column:nth-child(${todo + 1}) .board__card:first-child`
    const to = `css=.board__column:nth-child(${columns().indexOf('Done: ') + 1}) .board__head`
    ok(dir, 'drag', from, to, '--steps', '10', '--pause', '200')
    const moved = (): string => readFileSync(join(vault, 'Tasks', `${first}.md`), 'utf8')
    await until(moved, (text) => text.includes('status: Done'))
  })
})
