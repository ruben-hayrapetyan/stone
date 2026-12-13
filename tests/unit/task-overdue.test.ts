/**
 * A cancelled task is never overdue (PROGRESS.md decision 427). A view or a query block of tasks marked a task late
 * when its day had passed and it wasn't done, so `- [-] Fix the gate 📅 2026-12-01`, given up on, was shown in red as
 * overdue, beside an open box and words that weren't struck, where the editor draws it as cancelled.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { isOverdue } from '../../src/shared/task-syntax'
import type { TaskStatus } from '../../src/shared/types'

const TODAY = '2026-12-13'
const task = (status: TaskStatus, due: string | null) => ({ status, due })

describe('a task whose day has passed (decision 427)', () => {
  it('is overdue while it is open, to do or under way', () => {
    expect(isOverdue(task('todo', '2026-12-01'), TODAY)).toBe(true)
    expect(isOverdue(task('doing', '2026-12-12T09:00'), TODAY)).toBe(true)
  })

  it('is not overdue once done or cancelled', () => {
    expect(isOverdue(task('done', '2026-12-01'), TODAY)).toBe(false)
    expect(isOverdue(task('cancelled', '2026-12-01'), TODAY)).toBe(false)
  })

  it('is not overdue on its day, after it, or with no day', () => {
    expect(isOverdue(task('todo', '2026-12-13'), TODAY)).toBe(false)
    expect(isOverdue(task('todo', '2026-12-13T08:00'), TODAY)).toBe(false)
    expect(isOverdue(task('todo', '2026-12-20'), TODAY)).toBe(false)
    expect(isOverdue(task('todo', null), TODAY)).toBe(false)
  })
})

describe('a task, for any status and day (decision 427)', () => {
  it('is overdue only when open and its day is before today', () => {
    const day = fc.date({ min: new Date('2000-01-01'), max: new Date('2099-12-31'), noInvalidDate: true })
      .map((date) => date.toISOString().slice(0, 10))
    fc.assert(
      fc.property(fc.constantFrom<TaskStatus>('todo', 'doing', 'done', 'cancelled'), day, day, (status, due, today) => {
        const open = status === 'todo' || status === 'doing'
        expect(isOverdue(task(status, due), today)).toBe(open && due < today)
      })
    )
  })
})
