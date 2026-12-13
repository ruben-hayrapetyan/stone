/**
 * The word count leaves comments out (PROGRESS.md decision 497): only the words a reader sees count (decision 202),
 * and a `%%` aside or an HTML comment is not seen, as the excerpt already left them out (decision 180).
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { countWords } from '../../src/shared/word-count'

describe('the word count (decision 497)', () => {
  it('leaves out a %% aside on a line, and a %% block', () => {
    expect(countWords('one two %%three four%% five')).toBe(3)
    expect(countWords('shown\n%%\nhidden words here\n%%\nalso shown')).toBe(3)
    expect(countWords('%%\nnothing closes this\nat all')).toBe(0)
  })

  it('leaves out an HTML comment, on one line or over several', () => {
    expect(countWords('a <!-- b c --> d')).toBe(2)
    expect(countWords('a <!--\nb c\n--> d')).toBe(2)
  })

  it('counts what code holds as before: a code span’s words, and none of a block’s', () => {
    expect(countWords('see `%%x%%` here')).toBe(3)
    expect(countWords('```\n<!-- x -->\n%% y %%\n```\nword')).toBe(1)
  })
})

describe('the word count, for any comment (decision 497)', () => {
  it('is the same with a comment added', () => {
    const words = fc.stringMatching(/^[a-z]+( [a-z]+){0,5}$/)
    fc.assert(
      fc.property(words, words, (text, comment) => {
        expect(countWords(`${text} %%${comment}%%`)).toBe(countWords(text))
        expect(countWords(`${text} <!-- ${comment} -->`)).toBe(countWords(text))
        expect(countWords(`${text}\n%%\n${comment}\n%%`)).toBe(countWords(text))
      })
    )
  })
})
