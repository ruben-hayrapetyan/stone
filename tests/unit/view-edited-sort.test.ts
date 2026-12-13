/**
 * A view sorted by when notes were edited puts them in the order they were edited (PROGRESS.md decision 421). The
 * sort compared the day a note was edited, as the column shows it, so the notes of one day kept whatever order they
 * came in. The vault lists them newest first, so `sort: edited asc` put a note edited at 17:00 before one edited at
 * 9:00 the same day; `desc` came out right only because of that order.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { applySorts } from '../../src/shared/view-query'
import type { NoteMeta, PropertyType, ViewSort } from '../../src/shared/types'

const note = (title: string, mtime: number, frontmatter: Record<string, unknown> = {}): NoteMeta =>
  ({ relPath: `${title}.md`, title, mtime, frontmatter, tags: [], taskCount: 0, doneCount: 0 }) as unknown as NoteMeta
const typeOf = (key: string): PropertyType => (key === 'edited' ? 'date' : 'text')
const sorted = (notes: NoteMeta[], ...sorts: ViewSort[]): string[] =>
  applySorts(notes, sorts, typeOf).map((n) => n.title)
const at = (day: number, hour: number): number => new Date(2026, 11, day, hour).getTime()

describe('a view sorted by when notes were edited (decision 421)', () => {
  const notes = [
    note('Morning', at(12, 9)),
    note('Evening', at(12, 17)),
    note('Noon', at(12, 12)),
    note('Old', at(1, 20))
  ]

  it('puts the notes of one day in the order they were edited', () => {
    expect(sorted(notes, { property: 'edited', direction: 'desc' })).toEqual(['Evening', 'Noon', 'Morning', 'Old'])
    expect(sorted(notes, { property: 'edited', direction: 'asc' })).toEqual(['Old', 'Morning', 'Noon', 'Evening'])
  })

  it('leaves notes edited at the same moment to the next sort', () => {
    const same = [note('B', at(12, 9), { rank: 'b' }), note('A', at(12, 9), { rank: 'a' })]
    expect(sorted(same, { property: 'edited', direction: 'desc' }, { property: 'rank', direction: 'asc' })).toEqual([
      'A',
      'B'
    ])
  })
})

describe('a view sorted by when notes were edited, for any times (decision 421)', () => {
  it('lists the last edited first', () => {
    fc.assert(
      fc.property(fc.uniqueArray(fc.integer({ min: at(1, 0), max: at(31, 0) }), { minLength: 1, maxLength: 12 }),
        (times) => {
          const notes = times.map((time, index) => note(`N${index}`, time))
          const order = applySorts(notes, [{ property: 'edited', direction: 'desc' }], typeOf).map((n) => n.mtime)
          expect(order).toEqual([...times].sort((a, b) => b - a))
        })
    )
  })
})
