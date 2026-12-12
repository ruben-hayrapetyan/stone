import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { NoteMeta } from '../../src/shared/types'
import { builtInValue } from '../../src/shared/view-query'

// A view's day is the day on the clock where Stone runs. Set here, since the Linux box keeps UTC, where taking
// the day in UTC gives the same answer and the mistake never shows (decision 193).
const zone = process.env.TZ
beforeAll(() => {
  process.env.TZ = 'America/New_York'
})
afterAll(() => {
  if (zone === undefined) delete process.env.TZ
  else process.env.TZ = zone
})

const noteEditedAt = (mtime: number): NoteMeta => ({ relPath: 'A.md', mtime, frontmatter: {}, tags: [] }) as unknown as NoteMeta

describe('builtInValue, a note’s edited day (decision 193)', () => {
  it('is the day on the local clock, not in UTC', () => {
    // 19:03 on 11 December in New York is already 12 December in UTC.
    expect(builtInValue(noteEditedAt(Date.UTC(2026, 11, 12, 0, 3)), 'edited')).toBe('2026-12-11')
    // 01:00 on 12 December in New York is 06:00 in UTC, the same day.
    expect(builtInValue(noteEditedAt(Date.UTC(2026, 11, 12, 6, 0)), 'edited')).toBe('2026-12-12')
  })
})
