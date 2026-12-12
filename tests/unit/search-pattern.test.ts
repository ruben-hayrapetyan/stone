import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { searchPattern } from '../../src/main/vault/search-pattern'

/** Every text the pattern finds in `text`. */
function found(text: string, query: string, options: Parameters<typeof searchPattern>[1] = {}): string[] {
  const pattern = searchPattern(query, options, true)
  return pattern ? [...text.matchAll(pattern)].map((match) => match[0]) : []
}

describe('searchPattern', () => {
  it('has no pattern for no text, nor for a regular expression that is not finished', () => {
    expect(searchPattern('', {})).toBeNull()
    expect(searchPattern('(', { regex: true })).toBeNull()
    expect(searchPattern('(', { regex: true, wholeWord: true })).toBeNull()
  })

  it('finds plain text as written, its signs and all, in any case unless asked', () => {
    expect(found('Cost (a.k.a. price) is $5', '(a.k.a.')).toEqual(['(a.k.a.'])
    expect(found('Plan, plan', 'plan')).toEqual(['Plan', 'plan'])
    expect(found('Plan, plan', 'plan', { caseSensitive: true })).toEqual(['plan'])
  })

  it('reads a regular expression’s ^ and $ as a line’s start and end (decision 272)', () => {
    expect(found('- one\n- two\nnot - three', '^- \\w+', { regex: true })).toEqual(['- one', '- two'])
    expect(found('one done\ntwo done\n', 'done$', { regex: true })).toEqual(['done', 'done'])
  })

  it('is global only when asked', () => {
    expect(searchPattern('a', {})?.global).toBe(false)
    expect(searchPattern('a', {}, true)?.global).toBe(true)
  })
})

describe('a whole-word searchPattern (decision 274)', () => {
  it('finds a word in any alphabet, and not inside a longer one', () => {
    expect(found('A café, the cafés', 'café', { wholeWord: true })).toEqual(['café'])
    expect(found('A café', 'caf', { wholeWord: true })).toEqual([])
    expect(found('Բարև, Բարևներ', 'Բարև', { wholeWord: true })).toEqual(['Բարև'])
    expect(found('Привет! приветствую', 'привет', { wholeWord: true })).toEqual(['Привет'])
    expect(found('über Über', 'über', { wholeWord: true, caseSensitive: true })).toEqual(['über'])
  })

  it('takes a combining mark, a digit or an underscore as part of a word', () => {
    expect(found('café cafe', 'cafe', { wholeWord: true })).toEqual(['cafe'])
    expect(found('plan2 plan_b plan', 'plan', { wholeWord: true })).toEqual(['plan'])
  })

  it('holds each alternative of a regular expression to a word’s edges', () => {
    expect(found('cat, hotdog, dog', 'cat|dog', { wholeWord: true, regex: true })).toEqual(['cat', 'dog'])
  })

  it('reads a regular expression written for the old reading, such as one with \\-, as it did', () => {
    expect(found('a well-known fact', 'well\\-known', { wholeWord: true, regex: true })).toEqual(['well-known'])
  })
})

describe('a whole-word searchPattern, for any word', () => {
  const letters = fc.constantFrom(...'abzéüßжщբևաαω中'.split(''))
  const word = fc.array(letters, { minLength: 1, maxLength: 6 }).map((chars) => chars.join(''))
  const edge = fc.constantFrom(' ', ',', '.', '(', '"', '\n', '')

  it('finds the word between anything but letters, and not with a letter on either side', () => {
    fc.assert(
      fc.property(word, edge, edge, letters, (query, before, after, letter) => {
        expect(found(`${before}${query}${after}`, query, { wholeWord: true, caseSensitive: true })).toEqual([query])
        expect(found(`${query}${letter}`, query, { wholeWord: true, caseSensitive: true })).toEqual([])
        expect(found(`${letter}${query}`, query, { wholeWord: true, caseSensitive: true })).toEqual([])
      })
    )
  })
})
