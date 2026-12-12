/**
 * A date set on an Obsidian Tasks line is written in that line's own syntax: `📅 2026-02-02`, not Stone's
 * `@2026-02-02` (PROGRESS.md decision 305). Completing `🔁 every month 📅 2026-01-31` left a next one due
 * `@2026-02-28`, which Obsidian Tasks reads as no date at all.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseTaskLine, rollRecurrence, setDueOnLine, setScheduledOnLine } from '../../src/shared/task-syntax'

describe('a date on an Obsidian Tasks line (decision 305)', () => {
  it('is set in its own syntax', () => {
    expect(setDueOnLine('- [ ] a 📅 2026-01-01 b', '2026-02-02')).toBe('- [ ] a 📅 2026-02-02 b')
    expect(setScheduledOnLine('- [ ] a ⏳ 2026-01-01', '2026-02-02')).toBe('- [ ] a ⏳ 2026-02-02')
    expect(setScheduledOnLine('- [ ] a 🛫 2026-01-01', '2026-02-02')).toBe('- [ ] a 🛫 2026-02-02')
  })

  it('rolls on in its own syntax when the task repeats', () => {
    expect(rollRecurrence('- [ ] water 🔁 every 2 weeks 📅 2026-01-05')?.next).toBe('- [ ] water 🔁 every 2 weeks 📅 2026-01-19')
    expect(rollRecurrence('- [ ] stretch 🔁 every day ⏳ 2026-01-15')?.next).toBe('- [ ] stretch 🔁 every day ⏳ 2026-01-16')
  })

  it('takes Stone’s syntax for a time, which Obsidian Tasks cannot write', () => {
    expect(setDueOnLine('- [ ] a 📅 2026-01-01', '2026-02-02T08:00')).toBe('- [ ] a @2026-02-02 08:00')
    expect(setScheduledOnLine('- [ ] a ⏳ 2026-01-01', '2026-02-02T08:00')).toBe('- [ ] a ~2026-02-02 08:00')
  })

  it('is cleared as before, and a line in Stone’s syntax keeps it', () => {
    expect(setDueOnLine('- [ ] a 📅 2026-01-01 b', null)).toBe('- [ ] a b')
    expect(setDueOnLine('- [ ] a @2026-01-01', '2026-02-02')).toBe('- [ ] a @2026-02-02')
    expect(setDueOnLine('- [ ] a', '2026-02-02')).toBe('- [ ] a @2026-02-02')
  })
})

describe('a date on an Obsidian Tasks line, for any day (decision 305)', () => {
  const day = fc
    .date({ min: new Date('2000-01-01T00:00:00Z'), max: new Date('2099-12-31T00:00:00Z'), noInvalidDate: true })
    .map((date) => date.toISOString().slice(0, 10))

  it('is written with its mark and read back as that day', () => {
    fc.assert(
      fc.property(day, day, (before, after) => {
        const due = setDueOnLine(`- [ ] pay 📅 ${before}`, after)
        expect(due).toBe(`- [ ] pay 📅 ${after}`)
        expect(parseTaskLine(due, 'N.md', 0)?.due).toBe(after)
        const scheduled = setScheduledOnLine(`- [ ] pay ⏳ ${before}`, after)
        expect(scheduled).toBe(`- [ ] pay ⏳ ${after}`)
        expect(parseTaskLine(scheduled, 'N.md', 0)?.scheduled).toBe(after)
      })
    )
  })
})
