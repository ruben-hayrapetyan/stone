/**
 * A view's timeline places notes by the date property it is set to (PROGRESS.md decision 509). It placed a note by
 * its `date:`, or a date in its name, and put every other note under "No date", so a view of projects with `due:`
 * days showed them all there. A timeline setting, saved with the view, picks the property; `date` by default.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { NoteMeta } from '../../src/shared/types'
import { timelineDay, timelineGroups } from '../../src/shared/view-query'

const note = (relPath: string, frontmatter: Record<string, unknown> = {}, date: string | null = null): NoteMeta =>
  ({ relPath, title: relPath, mtime: 0, frontmatter, tags: [], taskCount: 0, doneCount: 0, date }) as unknown as
    NoteMeta

describe('the day a timeline places a note on (decision 509)', () => {
  it('is its date by default, by `date:` or its name, as before', () => {
    expect([timelineDay(note('A.md', {}, '2026-12-01')), timelineDay(note('B.md'))]).toEqual(['2026-12-01', null])
    expect(timelineDay(note('A.md', { due: '2026-12-09' }, '2026-12-01'), 'date')).toBe('2026-12-01')
  })

  it('is another property’s day when the timeline is set to it: written, a date YAML read, a time, a range', () => {
    const days = [
      note('A.md', { due: '2026-12-09' }),
      note('B.md', { due: new Date('2026-12-10T00:00:00Z') }),
      note('C.md', { due: '2026-12-11T10:30' }),
      note('D.md', { due: '2026-12-12 → 2026-12-14' })
    ].map((each) => timelineDay(each, 'due'))
    expect(days).toEqual(['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'])
  })

  it('is the day it was edited when set to `edited`', () => {
    expect(timelineDay({ ...note('A.md'), mtime: new Date(2026, 11, 3, 12).getTime() }, 'edited')).toBe('2026-12-03')
  })

  it('is none when the property is missing, holds no day, or a day that does not exist', () => {
    const none = [
      note('A.md'),
      note('B.md', { due: 'soon' }),
      note('C.md', { due: '2026-02-30' }),
      note('D.md', { due: [] })
    ]
    expect(none.map((each) => timelineDay(each, 'due'))).toEqual([null, null, null, null])
  })
})

describe('a timeline’s days (decision 509)', () => {
  it('are the latest first, each day’s notes in the view’s order, and the rest under no date', () => {
    const rows = [
      note('A.md', { due: '2026-12-01' }),
      note('B.md', { due: '2026-12-05' }),
      note('C.md'),
      note('D.md', { due: '2026-12-01' }),
      note('E.md', { due: '2026-12-03' })
    ]
    const { days, undated } = timelineGroups(rows, 'due')
    expect(days.map(([day, notes]) => [day, notes.map((each) => each.relPath)])).toEqual([
      ['2026-12-05', ['B.md']],
      ['2026-12-03', ['E.md']],
      ['2026-12-01', ['A.md', 'D.md']]
    ])
    expect(undated.map((each) => each.relPath)).toEqual(['C.md'])
  })
})

describe('a timeline’s days, for any notes (decision 509)', () => {
  it('hold each note once, its own day’s notes in the view’s order, the days latest first', () => {
    const day = fc.option(fc.date({ min: new Date('2000-01-01'), max: new Date('2099-12-31'), noInvalidDate: true }))
    fc.assert(
      fc.property(fc.array(day, { maxLength: 30 }), (written) => {
        const rows = written.map((when, at) => note(`${at}.md`, when ? { due: when.toISOString().slice(0, 10) } : {}))
        const { days, undated } = timelineGroups(rows, 'due')
        const placed = days.flatMap(([, notes]) => notes)
        const paths = (notes: NoteMeta[]): string[] => notes.map((each) => each.relPath).sort()
        expect(paths([...placed, ...undated])).toEqual(paths(rows))
        expect(days.map(([shown]) => shown)).toEqual(days.map(([shown]) => shown).sort().reverse())
        for (const [shown, notes] of days) {
          expect(notes).toEqual(rows.filter((each) => timelineDay(each, 'due') === shown))
        }
      })
    )
  })
})
