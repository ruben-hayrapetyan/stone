import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { fuzzyMatch, fuzzyWords, highlight } from '../../src/renderer/src/lib/fuzzy'

describe('fuzzyMatch', () => {
  it('matches letters in order, marking the spans that matched', () => {
    expect(fuzzyMatch('csn', 'cs notes')?.ranges).toEqual([[0, 2], [3, 4]])
  })

  it('does not match letters out of order', () => {
    expect(fuzzyMatch('nc', 'cn')).toBeNull()
  })

  it('matches anything with an empty query', () => {
    expect(fuzzyMatch('', 'x')).toEqual({ score: 0, ranges: [] })
  })

  it('scores letters that run together, start words and match case above scattered ones', () => {
    const run = fuzzyMatch('note', 'note')!.score
    const starts = fuzzyMatch('nt', 'new thing')!.score
    const scattered = fuzzyMatch('nt', 'xnxxxt')!.score
    expect(run).toBeGreaterThan(starts)
    expect(starts).toBeGreaterThan(scattered)
    expect(fuzzyMatch('N', 'N')!.score).toBeGreaterThan(fuzzyMatch('n', 'N')!.score)
  })

  it('prefers the shorter of two names that match alike', () => {
    expect(fuzzyMatch('ab', 'ab')!.score).toBeGreaterThan(fuzzyMatch('ab', 'ab long name')!.score)
  })
})

describe('fuzzyWords', () => {
  it('matches words in any order, each anywhere in the text', () => {
    expect(fuzzyWords('beta proj', 'projects/beta/plan')).not.toBeNull()
    expect(fuzzyWords('proj beta', 'projects/beta/plan')).not.toBeNull()
  })

  it('does not match when any word is missing', () => {
    expect(fuzzyWords('proj gamma', 'projects/beta/plan')).toBeNull()
  })

  it('is fuzzyMatch for a single word', () => {
    expect(fuzzyWords(' plan ', 'projects/plan')).toEqual(fuzzyMatch('plan', 'projects/plan'))
  })

  it('matches anything with nothing typed', () => {
    expect(fuzzyWords('   ', 'x')).toEqual({ score: 0, ranges: [] })
  })

  it('adds the scores and merges the marked spans, in order', () => {
    const both = fuzzyWords('beta proj', 'projects/beta')!
    expect(both.score).toBe(fuzzyMatch('beta', 'projects/beta')!.score + fuzzyMatch('proj', 'projects/beta')!.score)
    expect(both.ranges).toEqual([[0, 4], [9, 13]])
  })

  it('merges spans that touch or overlap', () => {
    expect(fuzzyWords('ab bc', 'abc')!.ranges).toEqual([[0, 3]])
  })
})

describe('highlight', () => {
  it('splits text into unmatched and matched chunks', () => {
    expect(highlight('abcde', [[1, 2], [3, 5]])).toEqual([
      { text: 'a', hit: false },
      { text: 'b', hit: true },
      { text: 'c', hit: false },
      { text: 'de', hit: true }
    ])
  })

  it('returns the whole text when nothing matched', () => {
    expect(highlight('abc', [])).toEqual([{ text: 'abc', hit: false }])
  })
})

describe('fuzzyWords, for any words and text', () => {
  it('matches a text that contains every word, whatever the order, and marks spans inside it in order', () => {
    const word = fc.stringMatching(/^[a-z]{1,5}$/)
    fc.assert(
      fc.property(fc.array(word, { minLength: 1, maxLength: 4 }), fc.stringMatching(/^[a-z/ ]{0,6}$/), (words, filler) => {
        const text = words.join(filler || '/')
        const reversed = [...words].reverse().join(' ')
        const found = fuzzyWords(reversed, text)
        expect(found).not.toBeNull()
        let end = 0
        for (const [from, to] of found!.ranges) {
          expect(from).toBeGreaterThanOrEqual(end)
          expect(to).toBeLessThanOrEqual(text.length)
          end = to
        }
        expect(highlight(text, found!.ranges).map((c) => c.text).join('')).toBe(text)
      })
    )
  })
})
