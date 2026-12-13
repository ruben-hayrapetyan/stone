/**
 * A cancelled task is left out of a note's whole (PROGRESS.md decision 492). It counted in the whole but never as
 * done, so a note whose tasks were all done but one cancelled read "4/5" for good, under its title and in a view's
 * tasks column. Obsidian Tasks takes a cancelled task as finished; the user chose to leave it out.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'
import type { TaskStatus } from '../../src/shared/types'
import { builtInValue } from '../../src/shared/view-query'

const BOX: Record<TaskStatus, string> = { todo: ' ', doing: '/', done: 'x', cancelled: '-' }
const meta = (statuses: TaskStatus[]) => {
  const text = statuses.map((status, index) => `- [${BOX[status]}] Task ${index}`).join('\n')
  return parseNote('Chores.md', '/v/Chores.md', text, { mtimeMs: 0, birthtimeMs: 0, size: 0 }).meta
}

describe("a note's whole of tasks (decision 492)", () => {
  it('leaves a cancelled task out, so four done and one cancelled is all done', () => {
    const note = meta(['done', 'done', 'cancelled', 'done', 'done'])
    expect([note.doneCount, note.taskCount]).toEqual([4, 4])
    expect(builtInValue(note, 'tasks')).toBe('4/4')
  })

  it('is none for a note whose tasks are all cancelled', () => {
    expect(meta(['cancelled', 'cancelled']).taskCount).toBe(0)
    expect(builtInValue(meta(['cancelled']), 'tasks')).toBe('')
  })

  it('still holds the tasks to do and under way', () => {
    expect(meta(['todo', 'doing', 'done', 'cancelled']).taskCount).toBe(3)
  })
})

describe("a note's whole of tasks, for any tasks (decision 492)", () => {
  it('is every task that is not cancelled, and never less than the done ones', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom<TaskStatus>('todo', 'doing', 'done', 'cancelled'), { maxLength: 12 }),
        (statuses) => {
          const note = meta(statuses)
          expect(note.taskCount).toBe(statuses.filter((status) => status !== 'cancelled').length)
          expect(note.doneCount).toBeLessThanOrEqual(note.taskCount)
        })
    )
  })
})
