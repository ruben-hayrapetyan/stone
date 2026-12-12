/**
 * A repeating task's scheduled day moves with its due day, keeping the days between them, as Obsidian Tasks moves
 * them (PROGRESS.md decision 306). Only the due day moved, so the next one, due 1 February, was still scheduled for
 * 28 December.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseTaskLine, rollRecurrence } from '../../src/shared/task-syntax'

describe('the next one of a task with a due and a scheduled day (decision 306)', () => {
  it('is scheduled as many days before its due day as this one was', () => {
    expect(rollRecurrence('- [ ] Pay rent @2026-01-01 ~2025-12-28 &monthly')?.next).toBe('- [ ] Pay rent @2026-02-01 ~2026-01-28 &monthly')
    expect(rollRecurrence('- [ ] Pay rent 📅 2026-01-31 ⏳ 2026-01-28 🔁 every month')?.next).toBe(
      '- [ ] Pay rent 📅 2026-02-28 ⏳ 2026-02-25 🔁 every month'
    )
  })

  it('keeps the scheduled time, and a day after the due day stays after it', () => {
    expect(rollRecurrence('- [ ] Standup @2026-01-02 09:00 ~2026-01-01 08:30 &weekdays')?.next).toBe(
      '- [ ] Standup @2026-01-05 09:00 ~2026-01-04 08:30 &weekdays'
    )
    expect(rollRecurrence('- [ ] Review @2026-01-10 ~2026-01-12 &weekly')?.next).toBe('- [ ] Review @2026-01-17 ~2026-01-19 &weekly')
  })

  it('counts days across a change of clocks', () => {
    expect(rollRecurrence('- [ ] Plan @2026-04-01 ~2026-03-27 &monthly')?.next).toBe('- [ ] Plan @2026-05-01 ~2026-04-26 &monthly')
  })
})

describe('the next one of a task with a due and a scheduled day, for any days and rule (decision 306)', () => {
  const day = fc
    .date({ min: new Date('2000-01-01T00:00:00Z'), max: new Date('2099-12-31T00:00:00Z'), noInvalidDate: true })
    .map((date) => date.toISOString().slice(0, 10))
  const dayNumber = (iso: string): number => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86_400_000
  const shifted = (iso: string, days: number): string => new Date((dayNumber(iso) + days) * 86_400_000).toISOString().slice(0, 10)

  it('keeps the days between them', () => {
    fc.assert(
      fc.property(day, fc.integer({ min: -40, max: 40 }), fc.constantFrom('&daily', '&weekly', '&monthly', '&yearly', '&weekdays'), (due, gap, rule) => {
        const next = parseTaskLine(rollRecurrence(`- [ ] pay @${due} ~${shifted(due, gap)} ${rule}`)!.next, 'N.md', 0)!
        expect(dayNumber(next.scheduled!) - dayNumber(next.due!)).toBe(gap)
      })
    )
  })
})
