/**
 * A view's "is before" and "is after" compare numbers as numbers (PROGRESS.md decision 314). They compared the
 * text, so a price of 10 was before 9 and a page count of 99 after 100, and a view of "price is before 20" listed
 * the 100-pound item. Days still compare as days.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { matches } from '../../src/shared/view-query'
import type { FilterOp, NoteMeta } from '../../src/shared/types'

const note = (frontmatter: Record<string, unknown>): NoteMeta =>
  ({ relPath: 'A.md', title: 'A', mtime: 0, frontmatter, tags: [], taskCount: 0, doneCount: 0 }) as unknown as NoteMeta
const where = (value: unknown, op: FilterOp, typed: string): boolean => matches(note({ k: value }), { property: 'k', op, value: typed })

describe('"is before" and "is after" on a number (decision 314)', () => {
  it('compare its size, not its digits', () => {
    expect([where(10, 'before', '9'), where(10, 'after', '9')]).toEqual([false, true])
    expect([where(99, 'before', '100'), where(99, 'after', '100')]).toEqual([true, false])
    expect([where(-5, 'before', '2'), where(2.5, 'after', '2.25')]).toEqual([true, true])
  })

  it('read a number written as text in the note too, and a typed number with spaces', () => {
    expect(where('10', 'before', ' 9 ')).toBe(false)
  })

  it('leave days, words and an empty value as before', () => {
    expect([where('2026-01-15', 'before', '2026-02-01'), where('2026-01-15', 'after', '2026-02-01')]).toEqual([true, false])
    expect([where('2026-01-15', 'before', '2026-01-15'), where('2026-01-15', 'after', '2026-01-15')]).toEqual([false, false])
    expect(where('banana', 'after', 'apple')).toBe(true)
    expect(where('', 'before', '5')).toBe(false)
  })
})

describe('"is before" and "is after", for any two numbers (decision 314)', () => {
  const number = fc.oneof(fc.integer({ min: -100_000, max: 100_000 }), fc.double({ min: -1e6, max: 1e6, noNaN: true, noDefaultInfinity: true }))

  it('agree with the numbers’ order', () => {
    fc.assert(
      fc.property(number, number, (value, typed) => {
        expect(where(value, 'before', String(typed))).toBe(value < typed)
        expect(where(value, 'after', String(typed))).toBe(value > typed)
      })
    )
  })
})
