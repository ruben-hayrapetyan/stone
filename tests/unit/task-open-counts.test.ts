/**
 * A note's count of open tasks leaves out the cancelled ones (PROGRESS.md decision 428). The file tree's badge counted
 * every task not done as open, so a note with three tasks to do and one cancelled read "4 open tasks", while the
 * vault's own count below the tree, which takes only those to do or under way, left it out.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'
import type { TaskStatus } from '../../src/shared/types'

const BOX: Record<TaskStatus, string> = { todo: ' ', doing: '/', done: 'x', cancelled: '-' }
const counts = (statuses: TaskStatus[]) => {
  const text = ['# Chores', '', ...statuses.map((status, index) => `- [${BOX[status]}] Task ${index}`)].join('\n')
  const { meta } = parseNote('Chores.md', '/v/Chores.md', text, { mtimeMs: 0, birthtimeMs: 0, size: 0 })
  return { open: meta.openCount, done: meta.doneCount, all: meta.taskCount }
}

describe("a note's count of open tasks (decision 428)", () => {
  it('takes the tasks to do and under way, and leaves out the cancelled ones', () => {
    // The whole leaves the cancelled one out too (decision 492).
    expect(counts(['todo', 'todo', 'done', 'cancelled', 'doing'])).toEqual({ open: 3, done: 1, all: 4 })
  })

  it('is none for a note whose tasks are all done or cancelled, or that has none', () => {
    expect(counts(['done', 'cancelled'])).toEqual({ open: 0, done: 1, all: 1 })
    expect(counts([])).toEqual({ open: 0, done: 0, all: 0 })
  })
})

describe("a note's count of open tasks, for any tasks (decision 428)", () => {
  it('counts those to do or under way', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom<TaskStatus>('todo', 'doing', 'done', 'cancelled'), { maxLength: 12 }),
        (statuses) => {
          expect(counts(statuses).open).toBe(statuses.filter((s) => s === 'todo' || s === 'doing').length)
        })
    )
  })
})
