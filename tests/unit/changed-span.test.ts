/**
 * The span of a text that a change made outside Stone touched (PROGRESS.md decision 457). An open code or text file
 * now takes in a change made to it on disk, and putting in only the span that changed keeps the caret and the scroll
 * where they were, wherever the change is away from them.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { changedSpan } from '../../src/renderer/src/lib/changed-span'

const apply = (text: string, span: { from: number; to: number; insert: string }): string =>
  text.slice(0, span.from) + span.insert + text.slice(span.to)

describe('the span a change touched (decision 457)', () => {
  it('is the line added at the end', () => {
    expect(changedSpan('x = 1\n', 'x = 1\nz = 3\n')).toEqual({ from: 6, to: 6, insert: 'z = 3\n' })
  })

  it('is the word changed in the middle, and no more', () => {
    expect(changedSpan('one two three', 'one TWO three')).toEqual({ from: 4, to: 7, insert: 'TWO' })
  })

  it('is the text taken out', () => {
    expect(changedSpan('keep this gone', 'keep gone')).toEqual({ from: 5, to: 10, insert: '' })
  })

  it('does not count a stretch twice when the text repeats', () => {
    expect(changedSpan('aaa', 'aaaa')).toEqual({ from: 3, to: 3, insert: 'a' })
    expect(changedSpan('abab', 'ab')).toEqual({ from: 2, to: 4, insert: '' })
  })

  it('is none when nothing changed', () => {
    expect(changedSpan('same', 'same')).toBeNull()
  })

  it('is the whole text when nothing is shared', () => {
    expect(changedSpan('', 'new')).toEqual({ from: 0, to: 0, insert: 'new' })
    expect(changedSpan('old', '')).toEqual({ from: 0, to: 3, insert: '' })
  })
})

describe('the span a change touched, for any two texts', () => {
  it('turns the one into the other, and leaves out what both begin and end with', () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), (before, after) => {
        const span = changedSpan(before, after)
        if (before === after) {
          expect(span).toBeNull()
          return
        }
        expect(apply(before, span!)).toBe(after)
        expect(before.slice(0, span!.from)).toBe(after.slice(0, span!.from))
        expect(before[span!.from] === after[span!.from] && span!.to > span!.from && span!.insert !== '').toBe(false)
      })
    )
  })
})
