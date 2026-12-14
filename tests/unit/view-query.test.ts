import fc from 'fast-check'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FilterOp, NoteMeta, PropertyType, SavedView } from '../../src/shared/types'
import { formatProperty } from '../../src/shared/properties'
import { applySorts, builtInValue, matches, runView } from '../../src/shared/view-query'

/**
 * Running a saved view: a note's built-in columns, filters, sorts (PROGRESS.md decisions 193 and 225). A date written
 * unquoted in frontmatter arrives as a Date, and filtering on it compared "thu jan 15 2026 …" with the day typed, so
 * no such date was ever before or equal to anything (225).
 */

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

const note = (relPath: string, frontmatter: Record<string, unknown> = {}, more: Partial<NoteMeta> = {}): NoteMeta =>
  ({ relPath, title: relPath.replace(/\.md$/, ''), mtime: 0, frontmatter, tags: [], taskCount: 0, doneCount: 0, ...more }) as unknown as NoteMeta
const where = (value: unknown, op: string, typed = '') => matches(note('A.md', { k: value }), { property: 'k', op: op as FilterOp, value: typed })
const DAY = new Date('2026-01-15T00:00:00Z')

describe('a note’s built-in columns', () => {
  it('gives the title, the folder, the tags, the tasks done, and frontmatter for any other key', () => {
    const n = note('Work/Plans/A.md', { status: 'open' }, { tags: ['x'], taskCount: 5, doneCount: 2 })
    expect(['title', 'folder', 'tag', 'tasks', 'status', 'missing'].map((key) => builtInValue(n, key))).toEqual([
      'Work/Plans/A', 'Work/Plans', ['x'], '2/5', 'open', undefined
    ])
    expect([builtInValue(note('A.md'), 'folder'), builtInValue(note('A.md'), 'tasks')]).toEqual(['', ''])
  })
})

describe('filters', () => {
  it('finds a value empty when it is missing, blank, an empty list or a list of blanks', () => {
    expect([where(undefined, 'empty'), where('', 'empty'), where([], 'empty'), where([null, ''], 'empty'), where('x', 'empty')]).toEqual([
      true, true, true, true, false
    ])
    expect([where([null], 'not-empty'), where(0, 'not-empty'), where(false, 'not-empty')]).toEqual([false, true, true])
  })

  it('matches a whole value, or any item of a list, whatever the case', () => {
    expect([where('Open', 'is', ' open '), where(['a', 'B'], 'is', 'b'), where('opening', 'is', 'open')]).toEqual([true, true, false])
    expect([where('Open', 'is-not', 'open'), where('done', 'is-not', 'open')]).toEqual([false, true])
  })

  it('finds text inside a value or across a list', () => {
    expect([where('Big Plan', 'contains', 'plan'), where(['ab', 'cd'], 'contains', 'b c'), where('x', 'not-contains', 'y')]).toEqual([true, true, true])
  })

  it('compares days, and never an empty value', () => {
    expect([where('2026-01-15', 'before', '2026-02-01'), where('2026-01-15', 'after', '2026-02-01')]).toEqual([true, false])
    expect([where('', 'before', '2026-02-01'), where(undefined, 'after', '2000-01-01')]).toEqual([false, false])
  })

  it('reads an unquoted frontmatter date as its day', () => {
    expect([where(DAY, 'before', '2026-02-01'), where(DAY, 'after', '2026-02-01'), where(DAY, 'is', '2026-01-15')]).toEqual([true, false, true])
    expect(where([DAY], 'contains', '2026-01')).toBe(true)
  })

  it('lets every note through a filter it does not know', () => {
    expect(where('x', 'someday')).toBe(true)
  })
})

describe('sorts and views', () => {
  const typeOf = (key: string): PropertyType => (key === 'n' ? 'number' : 'text')
  const a = note('a.md', { n: 10, s: 'b' })
  const b = note('b.md', { n: 9, s: 'a' })
  const c = note('c.md', { n: 9, s: 'c' })

  it('sorts by each sort in turn, either way, leaving the list as it was with none', () => {
    const titles = (sorts: Parameters<typeof applySorts>[1]) => applySorts([a, b, c], sorts, typeOf).map((n) => n.title)
    expect(titles([{ property: 'n', direction: 'asc' }])).toEqual(['b', 'c', 'a'])
    expect(titles([{ property: 'n', direction: 'asc' }, { property: 's', direction: 'desc' }])).toEqual(['c', 'b', 'a'])
    expect(titles([{ property: 'missing', direction: 'desc' }])).toEqual(['a', 'b', 'c'])
    const notes = [a, b]
    expect(applySorts(notes, [], typeOf)).toBe(notes)
  })

  it('keeps the notes under the view’s folder that pass every filter, sorted', () => {
    const view = {
      folder: 'Work',
      filters: [{ property: 's', op: 'not-empty', value: '' }, { property: 's', op: 'is-not', value: 'x' }],
      sorts: [{ property: 's', direction: 'asc' }]
    } as unknown as SavedView
    const notes = [note('Work/b.md', { s: 'b' }), note('Work/a.md', { s: 'a' }), note('Work/x.md', { s: 'x' }), note('Workshop/c.md', { s: 'c' }), note('Work/e.md')]
    expect(runView(view, notes, typeOf).map((n) => n.relPath)).toEqual(['Work/a.md', 'Work/b.md'])
    expect(runView({ ...view, folder: '', filters: [], sorts: [] }, notes, typeOf)).toEqual(notes)
  })
})

describe('filters, for any value', () => {
  const value = fc.oneof(
    fc.string({ maxLength: 6 }),
    fc.integer(),
    fc.boolean(),
    fc.constant(null),
    fc.array(fc.oneof(fc.string({ maxLength: 4 }), fc.constant(null)), { maxLength: 3 })
  )
  const someDay = fc.date({ min: new Date('2000-01-01T00:00:00Z'), max: new Date('2099-12-31T00:00:00Z'), noInvalidDate: true })
  const typed = fc.oneof(fc.string({ maxLength: 6 }), someDay.map((d) => d.toISOString().slice(0, 10)))

  it('never lets a note through both a filter and its opposite', () => {
    const opposites = [['empty', 'not-empty'], ['is', 'is-not'], ['contains', 'not-contains']]
    fc.assert(
      fc.property(value, typed, (v, t) => {
        for (const [op, opposite] of opposites) expect(where(v, op, t)).toBe(!where(v, opposite, t))
      })
    )
  })

  it('filters a frontmatter date as it filters the day written out', () => {
    fc.assert(
      fc.property(someDay, typed, fc.constantFrom('is', 'before', 'after', 'contains', 'empty'), (d, t, op) => {
        const utcDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
        expect(where(utcDay, op, t)).toBe(where(utcDay.toISOString().slice(0, 10), op, t))
      })
    )
  })
})

describe("a filter's `is`, on a checkbox or a relation (third audit, canvas-views 16)", () => {
  const typed = (value: unknown, type: PropertyType, op: FilterOp, text: string): boolean =>
    matches(note('A.md', { k: value }), { property: 'k', op, value: text }, type)

  it('reads a checkbox as its cell shows it, Yes or No, and still as written', () => {
    expect(typed(true, 'checkbox', 'is', 'Yes')).toBe(true)
    expect(typed(false, 'checkbox', 'is', 'no')).toBe(true)
    expect(typed(false, 'checkbox', 'is', 'Yes')).toBe(false)
    expect(typed(true, 'checkbox', 'is', 'true')).toBe(true)
    expect(typed(false, 'checkbox', 'is-not', 'Yes')).toBe(true)
    expect(typed(undefined, 'checkbox', 'is', 'No')).toBe(false)
  })

  it('reads a relation by the notes it names, and still as written', () => {
    expect(typed('[[Anna]]', 'relation', 'is', 'Anna')).toBe(true)
    expect(typed([['Anna']], 'relation', 'is', 'anna')).toBe(true)
    expect(typed(['[[Anna]]', '[[Bo]]'], 'relation', 'is', 'Bo')).toBe(true)
    expect(typed('[[Anna]]', 'relation', 'is', '[[Anna]]')).toBe(true)
    expect(typed('[[Anna]]', 'relation', 'is-not', 'Anna')).toBe(false)
    expect(typed('[[Anna]]', 'relation', 'contains', 'nna')).toBe(true)
  })

  it('reads any other type as written, as before', () => {
    expect(typed(true, 'text', 'is', 'Yes')).toBe(false)
    expect(typed('[[Anna]]', 'text', 'is', 'Anna')).toBe(false)
  })
})

describe("a filter's `is`, for any checkbox or relation (third audit, canvas-views 16)", () => {
  const NAME = fc.stringMatching(/^[A-Za-z][A-Za-z ]{0,8}[A-Za-z]$/)

  it('matches the text its cell shows', () => {
    fc.assert(
      fc.property(fc.oneof(fc.boolean(), NAME.map((name) => `[[${name}]]`)), (value) => {
        const type: PropertyType = typeof value === 'boolean' ? 'checkbox' : 'relation'
        const shown = formatProperty(value, type)
        expect(matches(note('A.md', { k: value }), { property: 'k', op: 'is', value: shown }, type)).toBe(true)
      })
    )
  })
})
