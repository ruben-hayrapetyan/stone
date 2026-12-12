import fc from 'fast-check'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { fileStamp } from '../../src/shared/file-stamp'

// A stamp in a file's name is read by a person, so it is the time on their clock. Set here, since the Linux box
// keeps UTC, where the two agree and the mistake never shows (decision 197).
const zone = process.env.TZ
beforeAll(() => {
  process.env.TZ = 'America/New_York'
})
afterAll(() => {
  if (zone === undefined) delete process.env.TZ
  else process.env.TZ = zone
})

describe('fileStamp (decision 197)', () => {
  it('is the time on the local clock, not in UTC', () => {
    // 21:42:58 on 11 December in New York is 02:42:58 on 12 December in UTC.
    expect(fileStamp(new Date(Date.UTC(2026, 11, 12, 2, 42, 58)))).toBe('2026-12-11T21-42-58')
  })

  it('writes every part with two digits, and no colons, which some systems refuse in a name', () => {
    expect(fileStamp(new Date(2026, 0, 5, 7, 3, 9))).toBe('2026-01-05T07-03-09')
  })

  it('names the hour the clock repeats in autumn as the clock shows it, both times (decision 295)', () => {
    // 01:30 comes twice in New York on 1 November 2026: first in summer time, then an hour later in winter time.
    expect(fileStamp(new Date(Date.UTC(2026, 10, 1, 5, 30)))).toBe('2026-11-01T01-30-00')
    expect(fileStamp(new Date(Date.UTC(2026, 10, 1, 6, 30)))).toBe('2026-11-01T01-30-00')
  })
})

const HOUR = 3_600_000

describe('fileStamp, for any moment', () => {
  it('reads back as the same local second, or in the hour the clock repeats as its first time (decision 295)', () => {
    fc.assert(
      fc.property(fc.date({ min: new Date(1971, 0, 1), max: new Date(2999, 11, 31), noInvalidDate: true }), (at) => {
        const [day, time] = fileStamp(at).split('T')
        const [y, m, d] = day.split('-').map(Number)
        const [h, min, s] = time.split('-').map(Number)
        const readBack = new Date(y, m - 1, d, h, min, s).getTime()
        const second = Math.floor(at.getTime() / 1000) * 1000
        expect([second, second - HOUR]).toContain(readBack)
        expect(fileStamp(new Date(readBack))).toBe(fileStamp(at))
      }),
      { examples: [[new Date('2446-11-04T06:00:00.000Z')]] }
    )
  })
})
