/**
 * A repeating task whose rule counts none, or more than a date can hold (PROGRESS.md decision 419). Ticked, a task
 * repeating "every 0 days" left a copy due the same day, so it never went away, and one repeating "every 99999999999
 * days" left a copy due `NaN-NaN-NaN`, written into the note. Neither rule gives a next day now, so the task is ticked
 * off as one that doesn't repeat, as quick-add reads "every 0 days" as no repeat.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { nextOccurrence, rollRecurrence } from '../../src/shared/task-syntax'

describe('a repeating task whose rule counts none, or more than a date can hold (decision 419)', () => {
  it('has no next day', () => {
    const rules = ['every 0 days', 'every 0 weeks', 'every 00 months', 'every 99999999999 days', 'every 300000 years']
    expect(rules.map((rule) => nextOccurrence('2026-12-11', rule))).toEqual(rules.map(() => null))
  })

  it('is ticked off without a copy left behind', () => {
    expect(rollRecurrence('- [ ] Water 📅 2026-12-11 🔁 every 0 days')).toBeNull()
    expect(rollRecurrence('- [ ] Water 📅 2026-12-11 🔁 every 99999999999 days')).toBeNull()
  })

  it('leaves a count a date can hold as it was, up to the year 9999', () => {
    expect(nextOccurrence('2026-12-11', 'every 10 days')).toBe('2026-12-21')
    expect(nextOccurrence('2026-12-11', 'every 7973 years')).toBe('9999-12-11')
  })
})

describe('a repeating task, for any count of days (decision 419)', () => {
  it('has a next day that is a day, or none', () => {
    fc.assert(
      fc.property(fc.oneof(fc.nat(), fc.integer({ min: 2_912_090, max: 2_912_110 })), (count) => {
        const next = nextOccurrence('2026-12-11', `every ${count} days`)
        if (next !== null) expect(next).toMatch(/^\d{4}-\d{2}-\d{2}$/)
        // 2,912,098 days after 11 December 2026 is the last day of 9999.
        expect(next === null).toBe(count === 0 || count > 2_912_098)
      })
    )
  })
})
