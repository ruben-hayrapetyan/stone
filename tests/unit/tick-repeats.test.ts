/**
 * A repeating task ticked done in the note leaves the next one, as it does from the task list (PROGRESS.md decision
 * 494). The editor's box and Mod+Enter set the status alone, so a task ticked where it was written ended its series.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { linesWithStatus, setStatusOnLine, type TaskStatus } from '../../src/shared/task-syntax'

describe('a task given a status (decision 494)', () => {
  it('leaves the next one above it when a repeating task is done', () => {
    expect(linesWithStatus('- [ ] water 🔁 every week 📅 2026-12-14', 'done', '2026-12-13')).toEqual([
      '- [ ] water 🔁 every week 📅 2026-12-21',
      '- [x] water 🔁 every week 📅 2026-12-14 ✅ 2026-12-13'
    ])
    expect(linesWithStatus('> - [/] stretch 🔁 every day when done 📅 2026-12-01', 'done', '2026-12-13')).toEqual([
      '> - [ ] stretch 🔁 every day when done 📅 2026-12-14',
      '> - [x] stretch 🔁 every day when done 📅 2026-12-01 ✅ 2026-12-13'
    ])
  })

  it('is one line otherwise: a task that does not repeat, or one not done', () => {
    // The day it was done goes with it (decision 604).
    expect(linesWithStatus('- [ ] once 📅 2026-12-14', 'done', '2026-12-13')).toEqual([
      '- [x] once 📅 2026-12-14 ✅ 2026-12-13'
    ])
    expect(linesWithStatus('- [ ] water 🔁 every week 📅 2026-12-14', 'doing')).toEqual([
      '- [/] water 🔁 every week 📅 2026-12-14'
    ])
    expect(linesWithStatus('- [x] water 🔁 every week 📅 2026-12-14', 'todo')).toEqual([
      '- [ ] water 🔁 every week 📅 2026-12-14'
    ])
  })
})

describe('a task given a status, for any status (decision 494)', () => {
  it('is the line with that status, and the next one too only when a repeat is done', () => {
    const status = fc.constantFrom<TaskStatus>('todo', 'doing', 'done', 'cancelled')
    fc.assert(
      fc.property(status, status, fc.boolean(), (from, to, repeats) => {
        const line = setStatusOnLine(`- [ ] a ${repeats ? '🔁 every day ' : ''}📅 2026-12-14`, from)
        const lines = linesWithStatus(line, to, '2026-12-13')
        // With the day it was done when it is done (decision 604).
        expect(lines.at(-1)).toBe(setStatusOnLine(line, to) + (to === 'done' ? ' ✅ 2026-12-13' : ''))
        expect(lines.length).toBe(repeats && to === 'done' ? 2 : 1)
      })
    )
  })
})
