import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { withSameEdges, wordDiff, type DiffPart } from '../../src/shared/word-diff'

const show = (parts: DiffPart[]): string => parts.map((p) => (p.kind === 'same' ? p.text : p.kind === 'del' ? `[-${p.text}-]` : `{+${p.text}+}`)).join('')

describe('wordDiff', () => {
  it('marks the words taken out and put in, keeping the rest', () => {
    expect(show(wordDiff('the quick brown fox', 'the slow brown fox'))).toBe('the [-quick-]{+slow+} brown fox')
  })

  it('shows a word added or removed', () => {
    expect(show(wordDiff('a b', 'a new b'))).toBe('a {+new +}b')
    expect(show(wordDiff('a old b', 'a b'))).toBe('a [-old -]b')
  })

  it('is one part for the same text, and all new or all gone against nothing', () => {
    expect(wordDiff('same text', 'same text')).toEqual([{ kind: 'same', text: 'same text' }])
    expect(wordDiff('', 'new')).toEqual([{ kind: 'ins', text: 'new' }])
    expect(wordDiff('old', '')).toEqual([{ kind: 'del', text: 'old' }])
    expect(wordDiff('', '')).toEqual([])
  })

  it('counts a line break as a change of its own', () => {
    expect(show(wordDiff('one\ntwo', 'one two'))).toBe('one[-\n-]{+ +}two')
  })

  it('finds one changed word in a long text', () => {
    const before = Array.from({ length: 3000 }, (_, i) => `w${i}`).join(' ')
    const after = before.replace('w1500', 'changed')
    expect(wordDiff(before, after).filter((p) => p.kind !== 'same')).toEqual([
      { kind: 'del', text: 'w1500' },
      { kind: 'ins', text: 'changed' }
    ])
  })

  it('shows a long text rewritten throughout as one taken out and one put in', () => {
    const before = Array.from({ length: 800 }, (_, i) => `old${i}`).join(' ')
    const after = Array.from({ length: 800 }, (_, i) => `new${i}`).join(',')
    expect(wordDiff(before, after)).toEqual([
      { kind: 'del', text: before },
      { kind: 'ins', text: after }
    ])
  })
})

describe('a word with combining marks in it (decision 278)', () => {
  it('is taken out and put in whole', () => {
    expect(show(wordDiff('हिन्दी भाषा', 'हिंदी भाषा'))).toBe('[-हिन्दी-]{+हिंदी+} भाषा')
  })
})

describe('withSameEdges', () => {
  it('gives a rewrite the space and line breaks the selection began and ended with', () => {
    expect(withSameEdges('  the quick fox\n', 'the slow fox')).toBe('  the slow fox\n')
    expect(withSameEdges('fox', '  slow fox \n')).toBe('slow fox')
  })

  it('keeps a selection of only space as it was edged, around the rewrite', () => {
    expect(withSameEdges('   ', 'x')).toBe('   x')
  })
})

describe('wordDiff, for any two texts', () => {
  const words = fc.array(fc.constantFrom('a', 'b', 'c', 'dd', ' ', '\n', ', '), { maxLength: 30 }).map((parts) => parts.join(''))

  it('reads back as the old text without insertions and the new without deletions, merging neighbours', () => {
    fc.assert(
      fc.property(words, words, (a, b) => {
        const parts = wordDiff(a, b)
        expect(parts.filter((p) => p.kind !== 'ins').map((p) => p.text).join('')).toBe(a)
        expect(parts.filter((p) => p.kind !== 'del').map((p) => p.text).join('')).toBe(b)
        parts.forEach((p, i) => {
          expect(p.text).not.toBe('')
          if (i > 0) expect(p.kind).not.toBe(parts[i - 1].kind)
        })
      })
    )
  })
})
