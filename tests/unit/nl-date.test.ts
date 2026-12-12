import fc from 'fast-check'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseNaturalDate, toISODate, type NLDateOptions } from '../../src/shared/nl-date'

/**
 * The phrases quick-add reads as a due day, a time and a repeat (PROGRESS.md decision 223). "The day after
 * tomorrow" was read as tomorrow, leaving "day after" in the task, "a week from now" was not read at all, and a
 * time's span ran on over a repeat read before it.
 */

// Thursday 15 January 2026, 10:30, in weeks that start on Monday.
const NOW = new Date(2026, 0, 15, 10, 30)
const read = (input: string, options: NLDateOptions = {}) =>
  parseNaturalDate(input, { now: NOW, dayFirst: true, weekStartsOn: 1, ...options })
const day = (input: string, options: NLDateOptions = {}) => read(input, options).date
const when = (input: string) => {
  const result = read(input)
  return `${result.date} ${result.time}`
}

describe('days named relative to today', () => {
  it('reads today, tomorrow and yesterday, and their short and misspelt forms', () => {
    expect(['today', 'tod'].map((word) => day(word))).toEqual(['2026-01-15', '2026-01-15'])
    expect(['tomorrow', 'tomorow', 'tommorow', 'tmrw', 'tmrow', 'tmr', 'tmw'].map((word) => day(word))).toEqual(
      Array(7).fill('2026-01-16')
    )
    expect(['yesterday', 'yday'].map((word) => day(word))).toEqual(['2026-01-14', '2026-01-14'])
    expect(when('tonight')).toBe('2026-01-15 20:00')
  })

  it('reads the day after tomorrow as two days on, leaving nothing of it behind', () => {
    expect(read('call the day after tomorrow')).toMatchObject({ date: '2026-01-17', text: 'call' })
  })
})

describe('weekdays', () => {
  it('reads a bare weekday as the next one, today included', () => {
    expect(['thursday', 'friday', 'sun', 'mon', 'wed'].map((word) => day(word))).toEqual([
      '2026-01-15', '2026-01-16', '2026-01-18', '2026-01-19', '2026-01-21'
    ])
  })

  it('reads this, coming, next and last against the week', () => {
    expect(['this friday', 'coming friday', 'this coming tuesday'].map((p) => day(p))).toEqual([
      '2026-01-16', '2026-01-16', '2026-01-20'
    ])
    expect(day('next friday')).toBe('2026-01-23')
    expect(day('last friday')).toBe('2026-01-09')
  })

  it('counts the next week from the first day of this one', () => {
    expect(day('next sunday')).toBe('2026-01-25')
    expect(day('next sunday', { weekStartsOn: 0 })).toBe('2026-01-18')
  })
})

describe('weeks, months, years and weekends', () => {
  it('reads this as the end, next and last as the start', () => {
    expect(['this week', 'next week', 'last week'].map((p) => day(p))).toEqual(['2026-01-18', '2026-01-19', '2026-01-05'])
    expect(day('this week', { weekStartsOn: 0 })).toBe('2026-01-17')
    expect(['this month', 'next month', 'last month'].map((p) => day(p))).toEqual(['2026-01-31', '2026-02-01', '2025-12-01'])
    expect(['this year', 'next year', 'last year'].map((p) => day(p))).toEqual(['2026-12-31', '2027-01-01', '2025-01-01'])
  })

  it('reads a weekend as its Saturday', () => {
    expect(['this weekend', 'next weekend', 'last weekend', 'the weekend', 'weekend'].map((p) => day(p))).toEqual([
      '2026-01-17', '2026-01-24', '2026-01-10', '2026-01-17', '2026-01-17'
    ])
  })

  it('reads the end of a week, month or year, short forms too', () => {
    expect(['end of week', 'end of the month', 'end of year', 'eow', 'eom', 'EOY'].map((p) => day(p))).toEqual([
      '2026-01-18', '2026-01-31', '2026-12-31', '2026-01-18', '2026-01-31', '2026-12-31'
    ])
  })

  it('reads this morning, afternoon, evening and night as today at that time', () => {
    expect(['this morning', 'this afternoon', 'this evening', 'this night'].map(when)).toEqual([
      '2026-01-15 09:00', '2026-01-15 14:00', '2026-01-15 18:00', '2026-01-15 20:00'
    ])
  })
})

describe('a span of time from now', () => {
  it('moves days, weeks, months and years from today', () => {
    expect(['in 3 days', 'in a day', 'in 2 weeks', 'in a week', 'in 1 month', 'in 2 years', 'in a year'].map((p) => day(p))).toEqual([
      '2026-01-18', '2026-01-16', '2026-01-29', '2026-01-22', '2026-02-15', '2028-01-15', '2027-01-15'
    ])
    expect(day('3 weeks from now')).toBe('2026-02-05')
  })

  it('moves minutes and hours from this moment, into tomorrow if it must', () => {
    expect(['in 2 hours', 'in an hour', 'in 90 minutes', 'in 20 mins', 'in 5 min', 'in 3 hrs', 'in 1 hr'].map(when)).toEqual([
      '2026-01-15 12:30', '2026-01-15 11:30', '2026-01-15 12:00', '2026-01-15 10:50', '2026-01-15 10:35', '2026-01-15 13:30', '2026-01-15 11:30'
    ])
    expect(when('in 14 hours')).toBe('2026-01-16 00:30')
  })

  it('reads a span of one from now as it reads one in a span', () => {
    expect(day('a week from now')).toBe('2026-01-22')
    expect(when('an hour from now')).toBe('2026-01-15 11:30')
  })

  it('keeps a month’s last day in the month it lands in', () => {
    expect(day('in a month', { now: new Date(2026, 0, 31, 9) })).toBe('2026-02-28')
  })
})

describe('calendar dates', () => {
  it('reads a written-out day, and passes over one that is not real', () => {
    expect(day('2026-03-04')).toBe('2026-03-04')
    expect(day('2026-02-30')).toBeNull()
    expect(day('2026-02-30 or 2026-03-01')).toBe('2026-03-01')
  })

  it('reads a numbered day as the machine orders it, unless one number can only be the day', () => {
    expect(day('5/6')).toBe('2026-06-05')
    expect(day('5/6', { dayFirst: false })).toBe('2026-05-06')
    expect(day('25/6', { dayFirst: false })).toBe('2026-06-25')
    expect(day('6/25')).toBe('2026-06-25')
    expect([day('5/6/2027'), day('5/6/27'), day('12-08-2026')]).toEqual(['2027-06-05', '2027-06-05', '2026-08-12'])
  })

  it('reads a day with no year as the next one, today included', () => {
    expect([day('5/1'), day('15/1'), day('29/2')]).toEqual(['2027-01-05', '2026-01-15', '2028-02-29'])
  })

  it('reads no day from numbers that cannot be one, and goes on to one that can', () => {
    expect([day('13/13'), day('5/0'), day('0/5'), day('3-4 people')]).toEqual([null, null, null, null])
    expect(day('31/02 or 12/08')).toBe('2026-08-12')
  })

  it('reads a day and a month in words, either way round', () => {
    expect(['12 August', '12th of August 2026', '1st march', '3 Sept.', 'August 12', 'Aug 12th 2026', 'Aug. 12th, 2027', 'sept 3'].map((p) => day(p))).toEqual([
      '2026-08-12', '2026-08-12', '2026-03-01', '2026-09-03', '2026-08-12', '2026-08-12', '2027-08-12', '2026-09-03'
    ])
    expect([day('jan 5'), day('feb 29'), day('dec 31 2025')]).toEqual(['2027-01-05', '2028-02-29', '2025-12-31'])
  })

  it('reads no day from a month with a day it does not have', () => {
    expect([day('31 feb'), day('feb 30'), day('jan 0'), day('jan 32')]).toEqual([null, null, null, null])
  })
})

describe('times of day', () => {
  it('reads a bare hour as afternoon up to 6, and as morning from 7', () => {
    expect(['at 4', 'at 11', 'at 12', 'at 13'].map(when)).toEqual([
      '2026-01-15 16:00', '2026-01-15 11:00', '2026-01-15 12:00', '2026-01-15 13:00'
    ])
  })

  it('reads a time already gone today as tomorrow', () => {
    expect([when('at 9'), when('at 7 am'), when('12am')]).toEqual(['2026-01-16 09:00', '2026-01-16 07:00', '2026-01-16 00:00'])
  })

  it('reads the ways a time is written', () => {
    expect(['at 4:30pm', 'at 16.00', "at 5 o'clock", 'at 5 oclock', '4pm', '4:30 pm', '4.30pm', '4 p.m.', '12pm', '16:00'].map((p) => read(p).time)).toEqual([
      '16:30', '16:00', '17:00', '17:00', '16:00', '16:30', '16:30', '16:00', '12:00', '16:00'
    ])
  })

  it('reads no time that a clock cannot show', () => {
    expect(['at 24', '13pm', '0am', '25:00', '3:75pm', 'at 9:60'].map((p) => day(p))).toEqual(Array(6).fill(null))
  })

  it('reads no time from a number that is not one', () => {
    expect([day('3.5 hours'), day('at 2nd floor')]).toEqual([null, null])
  })
})

describe('parts of the day', () => {
  it('reads noon, midday and midnight on their own', () => {
    expect(['noon', 'at midday', 'midnight'].map(when)).toEqual(['2026-01-15 12:00', '2026-01-15 12:00', '2026-01-16 00:00'])
  })

  it('reads morning, afternoon, evening and night only beside a day', () => {
    expect(day('book night shift')).toBeNull()
    expect(['tomorrow morning', 'friday afternoon', 'tomorrow evening', 'friday night'].map(when)).toEqual([
      '2026-01-16 09:00', '2026-01-16 14:00', '2026-01-16 18:00', '2026-01-16 20:00'
    ])
    expect(read('call mom tomorrow in the evening')).toMatchObject({ time: '18:00', text: 'call mom' })
  })

  it('reads a bare hour after a part of the day in that part', () => {
    expect(['tonight at 9', 'tomorrow evening at 7', 'tomorrow morning at 9', 'this afternoon at 12', 'midnight at 12'].map(when)).toEqual([
      '2026-01-15 21:00', '2026-01-16 19:00', '2026-01-16 09:00', '2026-01-15 12:00', '2026-01-16 00:00'
    ])
  })
})

describe('repeats', () => {
  it('reads every day, week, month and year, starting today', () => {
    expect(['every day', 'every week', 'each month', 'every year'].map((p) => read(p))).toMatchObject([
      { recurrence: 'daily', date: '2026-01-15' },
      { recurrence: 'weekly', date: '2026-01-15' },
      { recurrence: 'monthly', date: '2026-01-15' },
      { recurrence: 'yearly', date: '2026-01-15' }
    ])
  })

  it('reads a count, and every other as two', () => {
    expect(['every 3 days', 'every 2 weeks', 'every 3 weeks', 'every 2 months', 'every other day', 'every other week'].map((p) => read(p).recurrence)).toEqual([
      'every 3 days', 'fortnightly', 'every 3 weeks', 'every 2 months', 'every 2 days', 'fortnightly'
    ])
  })

  it('reads a weekday as a weekly repeat from its next day', () => {
    expect(['every monday', 'every thurs', 'every other friday', 'every tues'].map((p) => read(p))).toMatchObject([
      { recurrence: 'weekly', date: '2026-01-19' },
      { recurrence: 'weekly', date: '2026-01-15' },
      { recurrence: 'fortnightly', date: '2026-01-16' },
      { recurrence: 'weekly', date: '2026-01-20' }
    ])
    expect(read('every 3 monday')).toMatchObject({ recurrence: 'every 3 weeks', date: '2026-01-19' })
    expect(when('every friday at 5pm')).toBe('2026-01-16 17:00')
  })

  it('starts weekdays on the next weekday', () => {
    expect(read('every weekday')).toMatchObject({ recurrence: 'weekdays', date: '2026-01-15' })
    expect(read('every weekdays at 9am', { now: new Date(2026, 0, 17, 15) })).toMatchObject({ date: '2026-01-19', time: '09:00' })
  })

  it('reads no repeat from a count of none, or one too large to count, or a bare word', () => {
    expect(read('every 0 days')).toMatchObject({ recurrence: null, date: null })
    expect(read(`every ${'9'.repeat(400)} days`).recurrence).toBeNull()
    expect(read('weekly report')).toMatchObject({ recurrence: null, date: null })
  })
})

describe('what it leaves alone', () => {
  it('reads nothing in tags, links, code, addresses or task tokens', () => {
    const untouched = [
      '#tomorrow', 'see [[Friday notes]]', '[plan](notes/friday.md)', 'run `tomorrow`', 'https://x.com/2026-02-03',
      '@2026-02-03', '~2026-02-03 14:30', '&weekly', '!high', '+2h', '📅 2026-02-03', '🔁 every week'
    ]
    for (const input of untouched) expect(read(`call ${input}`)).toMatchObject({ date: null, recurrence: null, text: `call ${input}`, spans: [] })
  })

  it('reads nothing in a tag with combining marks in it (decision 277)', () => {
    expect(read('call #हि-friday')).toMatchObject({ date: null, text: 'call #हि-friday', spans: [] })
  })

  it('gives back the text trimmed when it reads nothing', () => {
    expect(read('  nothing here  ')).toEqual({ date: null, time: null, recurrence: null, text: 'nothing here', spans: [] })
  })
})

describe('the text left over', () => {
  it('cuts the phrase and the words that lead into it, and marks where they were', () => {
    expect(read('call the bank tomorrow at 4pm')).toMatchObject({ text: 'call the bank', spans: [{ start: 14, end: 22 }, { start: 23, end: 29 }] })
    expect(read('pay rent due by friday').text).toBe('pay rent')
    expect(read('meet on the 12/08').text).toBe('meet')
    expect(read('call mom (by friday)').text).toBe('call mom ()')
  })

  it('keeps a word that only ends like a lead-in, and one at the very start', () => {
    expect(read('x-due friday').text).toBe('x-due')
    expect(read('friday call mom').text).toBe('call mom')
    expect(read('  friday').text).toBe('')
  })

  it('tidies the punctuation the cut leaves', () => {
    expect(read('call mom tomorrow.').text).toBe('call mom.')
    expect(read('call mom - tomorrow').text).toBe('call mom')
  })
})

describe('without options', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('reads against the present moment and this machine’s date order', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    const { localeDayFirst } = await import('../../src/shared/nl-date')
    expect(parseNaturalDate('tomorrow').date).toBe('2026-01-16')
    expect(parseNaturalDate('5/6').date).toBe(localeDayFirst() ? '2026-06-05' : '2026-05-06')
    expect(toISODate(NOW)).toBe('2026-01-15')
  })
})

describe('this machine’s date order', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.resetModules()
  })

  async function dayFirstWith(format: () => unknown) {
    vi.resetModules()
    const spy = vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function () {
      return format()
    } as unknown as typeof Intl.DateTimeFormat)
    const { localeDayFirst } = await import('../../src/shared/nl-date')
    return { first: localeDayFirst(), again: localeDayFirst(), calls: spy.mock.calls.length }
  }

  const writing = (...types: string[]) => () => ({ formatToParts: () => types.map((type) => ({ type, value: '1' })) })

  it('is day first where the machine writes the day first, and is asked once', async () => {
    expect(await dayFirstWith(writing('day', 'literal', 'month'))).toEqual({ first: true, again: true, calls: 1 })
    expect(await dayFirstWith(writing('month', 'literal', 'day'))).toMatchObject({ first: false })
  })

  it('is month first when the machine cannot say', async () => {
    expect(await dayFirstWith(writing('literal'))).toMatchObject({ first: false })
    const broken = () => {
      throw new Error('no locale data')
    }
    expect(await dayFirstWith(broken)).toMatchObject({ first: false })
  })
})

describe('phrases, for any day and any words around them', () => {
  const filler = fc.array(fc.constantFrom('call', 'mom', 'report', 'buy', 'milk', 'draft', 'plan', 'review'), { maxLength: 4 }).map((words) => words.join(' '))
  const someDay = fc.date({ min: new Date(2000, 0, 1), max: new Date(2099, 11, 31), noInvalidDate: true }).map(toISODate)
  const phrase = fc.constantFrom(
    'tomorrow', 'next friday', 'at 4pm', 'in 3 days', 'every week', 'end of month', 'tonight', '12/08', 'Aug 12th', 'noon', 'the day after tomorrow',
    'due by friday', 'a week from now', 'this weekend', 'tomorrow evening at 7', 'every other monday'
  )

  it('reads a written-out day anywhere in the words as that day', () => {
    fc.assert(
      fc.property(filler, someDay, filler, (before, iso, after) => {
        expect(day(`${before} ${iso} ${after}`)).toBe(iso)
      })
    )
  })

  it('reads a phrase the same with any words around it, and cuts it cleanly', () => {
    fc.assert(
      fc.property(filler, phrase, filler, (before, words, after) => {
        const alone = read(words)
        const inside = read(`${before} ${words} ${after}`)
        expect([inside.date, inside.time, inside.recurrence]).toEqual([alone.date, alone.time, alone.recurrence])
        expect(inside.text).toBe(`${before} ${after}`.trim())
      })
    )
  })

  it('marks spans that lie inside the input and never overlap', () => {
    fc.assert(
      fc.property(fc.array(fc.oneof(filler, phrase), { maxLength: 6 }), (pieces) => {
        const input = pieces.join(' ')
        const spans = [...read(input).spans].sort((a, b) => a.start - b.start)
        spans.forEach((span, i) => {
          expect(span.start).toBeGreaterThanOrEqual(0)
          expect(span.end).toBeLessThanOrEqual(input.length)
          if (i > 0) expect(span.start).toBeGreaterThanOrEqual(spans[i - 1].end)
        })
      })
    )
  })
})
