/**
 * A task with an Obsidian Tasks start day, `🛫 2026-01-01`, reads without a broken character (PROGRESS.md decision
 * 308). The mark is two halves in JavaScript's strings, and the pattern took only the second, so the task's text
 * kept the first, which showed as `�` in every task list.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseTaskLine, setScheduledOnLine } from '../../src/shared/task-syntax'

const read = (raw: string) => parseTaskLine(raw, 'N.md', 0)!

describe('a task with a start day (decision 308)', () => {
  it('reads its text whole and the day as its scheduled day', () => {
    expect(read('- [ ] Start the garden 🛫 2026-04-01')).toMatchObject({ text: 'Start the garden', scheduled: '2026-04-01' })
    expect(read('- [ ] Plant 🛫 2026-04-01 📅 2026-04-10')).toMatchObject({ text: 'Plant', scheduled: '2026-04-01', due: '2026-04-10' })
  })

  it('has its day set and cleared without a half character left behind', () => {
    expect(setScheduledOnLine('- [ ] Plant 🛫 2026-04-01', '2026-05-01')).toBe('- [ ] Plant 🛫 2026-05-01')
    expect(setScheduledOnLine('- [ ] Plant 🛫 2026-04-01', null)).toBe('- [ ] Plant')
  })
})

describe('a task with a start day, for any words (decision 308)', () => {
  const words = fc.stringMatching(/^[A-Za-z][A-Za-z ]{0,10}[A-Za-z]$/)

  it('keeps no half of a character in its text', () => {
    fc.assert(
      fc.property(words, (text) => {
        const task = read(`- [ ] ${text} 🛫 2026-04-01`)
        expect(task.text).toBe(text.replace(/\s+/g, ' '))
        expect(task.text.isWellFormed()).toBe(true)
      })
    )
  })
})
