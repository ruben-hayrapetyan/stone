import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { searchSummary, wordsFirst } from '../../src/renderer/src/lib/search-summary'

const holding = (count: number, name = 'a') => ({ name, count, matchedTerms: ['search'] })
const similar = (name = 's') => ({ name, count: 0, matchedTerms: ['starch'] })
const scoped = (name = 't') => ({ name, count: 0, matchedTerms: [] })

describe('searchSummary (decision 176)', () => {
  it('counts the matches in the notes that hold the words', () => {
    expect(searchSummary([holding(2), holding(1)])).toBe('3 matches in 2 notes')
    expect(searchSummary([holding(1)])).toBe('1 match in 1 note')
  })

  it('does not count as a match a note found only by similar words, and says how many there are', () => {
    expect(searchSummary([holding(2), holding(1), similar()])).toBe('3 matches in 2 notes, and 1 note with similar words')
    expect(searchSummary([similar(), similar()])).toBe('2 notes with similar words')
  })

  it('counts notes, not matches, for a search made only of operators', () => {
    expect(searchSummary([scoped(), scoped()])).toBe('2 notes')
    expect(searchSummary([scoped()])).toBe('1 note')
  })

  it('says there are no matches with nothing found', () => {
    expect(searchSummary([])).toBe('0 matches in 0 notes')
  })
})

describe('searchSummary of a search that stopped short (decision 651)', () => {
  it('says only the first notes are listed, and how to see the rest, when more notes match', () => {
    expect(searchSummary([holding(40), holding(7)], true)).toBe(
      '47 matches in 2 notes. Only the first 200 notes are listed; type more to narrow them down.'
    )
    expect(searchSummary([scoped(), scoped()], true)).toBe(
      '2 notes. Only the first 200 notes are listed; type more to narrow them down.'
    )
  })

  it('says nothing more when every note that matches is listed', () => {
    expect(searchSummary([holding(2)], false)).toBe('2 matches in 1 note')
  })
})

describe('wordsFirst (decision 176)', () => {
  it('puts the notes that hold the words before those with only similar words, each kept in its order', () => {
    const hits = [similar('s1'), holding(1, 'a'), similar('s2'), holding(4, 'b')]
    expect(wordsFirst(hits).map((hit) => hit.name)).toEqual(['a', 'b', 's1', 's2'])
  })
})

describe('wordsFirst, for any hits', () => {
  it('keeps every hit, holding ones first', () => {
    const hit = fc.oneof(fc.nat({ max: 5 }).map((count) => holding(count + 1)), fc.constant(similar()), fc.constant(scoped()))
    fc.assert(
      fc.property(fc.array(hit), (hits) => {
        const ordered = wordsFirst(hits)
        expect(ordered).toHaveLength(hits.length)
        const firstWithout = ordered.findIndex((h) => h.count === 0)
        if (firstWithout >= 0) expect(ordered.slice(firstWithout).every((h) => h.count === 0)).toBe(true)
      })
    )
  })
})
