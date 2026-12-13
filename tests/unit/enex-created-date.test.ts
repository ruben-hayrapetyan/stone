/**
 * The day an Evernote note was written (PROGRESS.md decision 418). Evernote writes when a note was created in UTC,
 * `20240102T013000Z`, and the import took the UTC day, so a note written on the evening of 1 January in New York came
 * in dated 2 January, and a journal's entries a day late. The day is now the one on the local clock, as Evernote
 * showed it and as Stone names days (decisions 193 and 197). The clock is set to New York here, since the Linux box
 * keeps UTC, where the two agree and the mistake never shows.
 */
import fc from 'fast-check'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { enexNote } from '../../src/main/enex-notes'

const zone = process.env.TZ
beforeAll(() => {
  process.env.TZ = 'America/New_York'
})
afterAll(() => {
  if (zone === undefined) delete process.env.TZ
  else process.env.TZ = zone
})

const createdOn = (stamp: string): string | null => enexNote(`<title>Day</title><created>${stamp}</created>`).created

describe('the day an Evernote note was written (decision 418)', () => {
  it('is the day on the local clock, not in UTC', () => {
    // 01:30 on 2 January in UTC is 20:30 on 1 January in New York.
    expect(createdOn('20240102T013000Z')).toBe('2024-01-01')
    expect(createdOn('20240102T120000Z')).toBe('2024-01-02')
  })
})

describe('the day an Evernote note was written, for any moment (decision 418)', () => {
  it('is the day of that moment on the local clock', () => {
    const [min, max] = [new Date(Date.UTC(1990, 0, 1)), new Date(Date.UTC(2090, 0, 1))]
    const moments = fc.date({ min, max, noInvalidDate: true })
    fc.assert(
      fc.property(moments, (moment) => {
        const stamp = moment.toISOString().replace(/[-:]|\.\d+/g, '')
        const local = new Date(moment.getTime())
        const day = [local.getFullYear(), local.getMonth() + 1, local.getDate()]
        expect(createdOn(stamp)).toBe(day.map((part) => String(part).padStart(2, '0')).join('-'))
      })
    )
  })
})
