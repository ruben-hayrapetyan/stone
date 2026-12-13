/**
 * The repeat rules Obsidian Tasks writes: days of the week, a day of the month, and "when done" (PROGRESS.md decision
 * 493). `🔁 every Monday` showed as repeating but ticking it left no next one; `every week on Monday` and `every
 * month on the 1st` moved on by a week or a month with "on Monday" left in the task's words; and `every week when
 * done` counted from the day it was due rather than the day it was ticked. They are now scheduled as Obsidian Tasks
 * schedules them: the next day the rule names after the day the task was due, or ticked.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { nextOccurrence, parseTaskLine, rollRecurrence } from '../../src/shared/task-syntax'

const task = (line: string) => parseTaskLine(line, 'a.md', 0)!
const next = (from: string, rule: string): string | null => nextOccurrence(from, rule)

describe('a repeat rule Obsidian Tasks writes (decision 493)', () => {
  it('is read whole, and none of it is left in the task’s words', () => {
    const rules = [
      'every Monday',
      'every Monday, Friday',
      'every week on Tuesday and Thursday',
      'every 2 weeks on Monday, Wednesday, and Friday',
      'every month on the 1st',
      'every 3 months on the last',
      'every week when done',
      'every Sunday when done'
    ]
    expect(rules.map((rule) => task(`- [ ] water ${'🔁'} ${rule} 📅 2026-12-14 #home`))).toEqual(
      rules.map((rule) => expect.objectContaining({ recurrence: rule.toLowerCase(), text: 'water', due: '2026-12-14' }))
    )
  })

  it('falls on the next day of the week it names', () => {
    expect(next('2026-12-14', 'every monday')).toBe('2026-12-21')
    expect(next('2026-12-16', 'every monday')).toBe('2026-12-21')
    expect(next('2026-12-14', 'every week on monday, friday')).toBe('2026-12-18')
    expect(next('2026-12-18', 'every week on monday, friday')).toBe('2026-12-21')
    expect(next('2026-12-19', 'every sunday')).toBe('2026-12-20')
    expect(next('2026-12-20', 'every sunday')).toBe('2026-12-27')
    expect(next('2026-12-14T09:00', 'every monday and thursday')).toBe('2026-12-17T09:00')
  })

  it('counts every so many weeks from the week it was due, weeks starting on Monday', () => {
    expect(next('2026-12-14', 'every 2 weeks on monday')).toBe('2026-12-28')
    expect(next('2026-12-16', 'every 2 weeks on monday')).toBe('2026-12-28')
    expect(next('2026-12-16', 'every 2 weeks on monday, friday')).toBe('2026-12-18')
    expect(next('2026-12-14', 'every 2 weeks on sunday')).toBe('2026-12-20')
  })

  it('falls on the day of the month it names, or the month’s last', () => {
    expect(next('2026-12-01', 'every month on the 1st')).toBe('2027-01-01')
    expect(next('2026-12-15', 'every month on the 1st')).toBe('2027-01-01')
    expect(next('2026-12-01', 'every month on the 15th')).toBe('2026-12-15')
    expect(next('2026-01-31', 'every month on the last')).toBe('2026-02-28')
    expect(next('2026-02-10', 'every month on the last')).toBe('2026-02-28')
    expect(next('2026-12-31', 'every 2 months on the last')).toBe('2027-02-28')
  })

  it('skips a month without the day it names, as Obsidian Tasks does', () => {
    expect(next('2026-01-31', 'every month on the 31st')).toBe('2026-03-31')
    expect(next('2026-03-31', 'every month on the 31st')).toBe('2026-05-31')
  })

  it('is no repeat when its days never come', () => {
    const never = [
      'every month on the 32nd',
      'every month on the 0th',
      'every 0 weeks on monday',
      'every 0 months on the 1st'
    ]
    expect(never.map((rule) => next('2026-12-14', rule))).toEqual(never.map(() => null))
    expect(next('2026-02-10', 'every 12 months on the 30th')).toBeNull()
    expect(next('2026-12-14', 'every 99999999 weeks on monday')).toBeNull()
  })

  it('moves on from the day it was ticked when it says "when done"', () => {
    const roll = (line: string, today: string) => rollRecurrence(line, today)?.next
    expect(roll('- [ ] stretch 🔁 every week when done 📅 2026-01-05', '2026-01-20')).toBe(
      '- [ ] stretch 🔁 every week when done 📅 2026-01-27'
    )
    expect(roll('- [ ] stretch 🔁 every week 📅 2026-01-05', '2026-01-20')).toBe(
      '- [ ] stretch 🔁 every week 📅 2026-01-12'
    )
    expect(roll('- [ ] call 🔁 every Monday when done 📅 2026-01-05', '2026-01-21')).toBe(
      '- [ ] call 🔁 every Monday when done 📅 2026-01-26'
    )
    expect(roll('- [ ] plan 🔁 every week when done 📅 2026-01-05 ⏳ 2026-01-03', '2026-01-20')).toBe(
      '- [ ] plan 🔁 every week when done 📅 2026-01-27 ⏳ 2026-01-25'
    )
    expect(roll('- [ ] standup @2026-01-05 09:00 🔁 every day when done', '2026-01-20')).toBe(
      '- [ ] standup @2026-01-21 09:00 🔁 every day when done'
    )
  })

  it('moves on from the day it was due otherwise, its rule kept as written', () => {
    expect(rollRecurrence('- [ ] water 🔁 every week on Monday 📅 2026-12-14')?.next).toBe(
      '- [ ] water 🔁 every week on Monday 📅 2026-12-21'
    )
    expect(rollRecurrence('- [ ] rent 🔁 every month on the 1st 📅 2026-12-01')?.next).toBe(
      '- [ ] rent 🔁 every month on the 1st 📅 2027-01-01'
    )
  })
})

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const day = fc
  .date({ min: new Date(2000, 0, 1), max: new Date(2090, 11, 31), noInvalidDate: true })
  .map((date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()))
const iso = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const dayOf = (text: string): Date => new Date(+text.slice(0, 4), +text.slice(5, 7) - 1, +text.slice(8, 10))
const daysBetween = (from: Date, to: Date): number => Math.round((to.getTime() - from.getTime()) / 86_400_000)

describe('a repeat rule Obsidian Tasks writes, for any day (decision 493)', () => {
  it('falls on a day of the week it names, after the day it was due and within its weeks', () => {
    fc.assert(
      fc.property(day, fc.uniqueArray(fc.integer({ min: 0, max: 6 }), { minLength: 1 }), fc.integer({ min: 1, max: 5 }),
        (from, days, every) => {
          const rule = `every ${every} weeks on ${days.map((d) => DAYS[d]).join(', ')}`
          const found = dayOf(next(iso(from), rule)!)
          expect(days).toContain(found.getDay())
          expect(daysBetween(from, found)).toBeGreaterThan(0)
          expect(daysBetween(from, found)).toBeLessThanOrEqual(7 * every)
        })
    )
  })

  it('falls on the day of the month it names, after the day it was due', () => {
    fc.assert(
      fc.property(day, fc.integer({ min: 1, max: 28 }), (from, date) => {
        const found = dayOf(next(iso(from), `every month on the ${date}th`)!)
        expect(found.getDate()).toBe(date)
        expect(daysBetween(from, found)).toBeGreaterThan(0)
        expect(daysBetween(from, found)).toBeLessThanOrEqual(31)
      })
    )
  })
})
