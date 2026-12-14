/**
 * Notion's dates come in as dates (PROGRESS.md decision 502). Notion writes a date property as `December 1, 2026`,
 * which came in as that text, and Stone's views sorted and filtered it as words. Its date forms, with or without a
 * time, are now written as `2026-12-01`, a time as `2026-12-01T10:00`, and a range keeps its start and end.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { notionProperty } from '../../src/main/notion-properties'

const due = (value: string): string | null => notionProperty('Due', value)

describe('a Notion date property (decision 502)', () => {
  it('is written as a day, from a month’s name, short or long, or year first', () => {
    expect([due('December 1, 2026'), due('Dec 1, 2026'), due('sept 9, 2026'), due('2026/12/01')]).toEqual([
      'due: 2026-12-01',
      'due: 2026-12-01',
      'due: 2026-09-09',
      'due: 2026-12-01'
    ])
  })

  it('keeps its time, on a 24-hour clock', () => {
    expect(['10:00 AM', '12:30 PM', '12:05 AM', '9:15 pm'].map((time) => due(`December 1, 2026 ${time}`))).toEqual([
      'due: 2026-12-01T10:00',
      'due: 2026-12-01T12:30',
      'due: 2026-12-01T00:05',
      'due: 2026-12-01T21:15'
    ])
  })

  it('keeps a time written on a 24-hour clock, as Notion writes one set so (third audit, import 10)', () => {
    expect(['14:00', '0:30', '23:59', '9:05'].map((time) => due(`December 1, 2026 ${time}`))).toEqual([
      'due: 2026-12-01T14:00',
      'due: 2026-12-01T00:30',
      'due: 2026-12-01T23:59',
      'due: 2026-12-01T09:05'
    ])
    expect(due('2026/12/01 14:00')).toBe('due: 2026-12-01T14:00')
    expect(due('December 1, 2026 14:00 → 15:30')).toBe('due: 2026-12-01T14:00 → 2026-12-01T15:30')
    expect(due('December 1, 2026 24:00')).toBe('due: December 1, 2026 24:00')
    expect(due('December 1, 2026 14:60')).toBe('due: December 1, 2026 14:60')
  })

  it('keeps a range’s start and end, an end of only a time on the start’s day', () => {
    expect(due('December 1, 2026 → December 3, 2026')).toBe('due: 2026-12-01 → 2026-12-03')
    expect(due('December 1, 2026 10:00 AM → 11:30 AM')).toBe('due: 2026-12-01T10:00 → 2026-12-01T11:30')
  })

  it('is left as written when it is no date, or one that could be read two ways', () => {
    expect(due('Done')).toBe('due: Done')
    expect(due('December plans')).toBe('due: December plans')
    expect(due('December 1, 2026 → soon')).toBe('due: December 1, 2026 → soon')
    const three = 'December 1, 2026 → 2026/12/03 → 2026/12/04'
    expect(due(three)).toBe(`due: ${three}`)
    expect(due('December 1, 0099')).toBe('due: December 1, 0099')
    expect(due('Smarch 1, 2026')).toBe('due: Smarch 1, 2026')
    expect(due('December 1, 2026 13:00 PM')).toBe('due: December 1, 2026 13:00 PM')
    expect(due('February 30, 2026')).toBe('due: February 30, 2026')
    expect(due('12/01/2026')).toBe('due: 12/01/2026')
    expect(due('December 1, 2026 → 11:30 AM')).toBe('due: December 1, 2026 → 11:30 AM')
  })
})

describe('a Notion date property, for any day (decision 502)', () => {
  it('is that day, written year first', () => {
    const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
      'November', 'December']
    fc.assert(
      fc.property(fc.date({ min: new Date(1900, 0, 1), max: new Date(2999, 11, 31), noInvalidDate: true }), (day) => {
        const written = `${MONTHS[day.getMonth()]} ${day.getDate()}, ${day.getFullYear()}`
        const iso = [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, '0'))
        expect(due(written)).toBe(`due: ${iso.join('-')}`)
      })
    )
  })
})
