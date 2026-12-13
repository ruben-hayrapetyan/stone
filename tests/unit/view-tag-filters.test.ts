/**
 * A view's tag filter takes a tag as a note writes it, `#work` (PROGRESS.md decision 420). Search reads `tag:#work` as
 * the tag work, but a query block's `where: tag is #work`, and the same filter in a database view, compared `#work`
 * with the tag's name, so it matched no note. The `#` is now dropped from a tag typed there too.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { matches } from '../../src/shared/view-query'
import type { FilterOp, NoteMeta } from '../../src/shared/types'

const note = (tags: string[], frontmatter: Record<string, unknown> = {}): NoteMeta =>
  ({ relPath: 'A.md', title: 'A', mtime: 0, frontmatter, tags, taskCount: 0, doneCount: 0 }) as unknown as NoteMeta
const tagged = (tags: string[], op: FilterOp, typed: string): boolean =>
  matches(note(tags), { property: 'tag', op, value: typed })

describe("a view's tag filter (decision 420)", () => {
  it('takes a tag typed with its #, as search does', () => {
    expect(tagged(['work', 'home'], 'is', '#work')).toBe(true)
    expect(tagged(['work', 'home'], 'is', ' #Work ')).toBe(true)
    expect(tagged(['work', 'home'], 'is-not', '#work')).toBe(false)
    expect(tagged(['work', 'home'], 'contains', '#wor')).toBe(true)
    expect(tagged(['work', 'home'], 'not-contains', '#wor')).toBe(false)
  })

  it('takes a tag typed without one as before', () => {
    expect(tagged(['work'], 'is', 'work')).toBe(true)
    expect(tagged(['work'], 'is', 'play')).toBe(false)
    expect(tagged(['work'], 'is', '#play')).toBe(false)
  })

  it("leaves a property's own # as typed", () => {
    const channel = (typed: string): boolean =>
      matches(note([], { channel: '#general' }), { property: 'channel', op: 'is', value: typed })
    expect([channel('#general'), channel('general')]).toEqual([true, false])
  })
})

describe("a view's tag filter, for any tag (decision 420)", () => {
  it('matches the same notes with the # as without it', () => {
    const name = fc.stringMatching(/^[a-z][a-z0-9/_-]{0,12}$/)
    // Mostly one of the note's own tags, so the filter has something to find.
    const cases = fc.array(name, { minLength: 1, maxLength: 4 }).chain((tags) =>
      fc.tuple(fc.constant(tags), fc.oneof(fc.constantFrom(...tags), name), fc.constantFrom<FilterOp>('is', 'is-not')))
    fc.assert(
      fc.property(cases, ([tags, typed, op]) => {
        expect(tagged(tags, op, `#${typed}`)).toBe(tagged(tags, op, typed))
      })
    )
  })
})
