import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { changeCase, joinLines, sortLines } from '../../src/renderer/src/lib/line-ops'

describe('sortLines', () => {
  it('sorts lines as people count, numbers by value and ignoring case', () => {
    expect(sortLines('b\nItem 10\na\nitem 2\nB')).toBe('a\nb\nB\nitem 2\nItem 10')
  })

  it('keeps a trailing line break where it was', () => {
    expect(sortLines('b\na\n')).toBe('a\nb\n')
  })

  it('leaves one line alone', () => {
    expect(sortLines('only')).toBe('only')
  })
})

describe('joinLines', () => {
  it('joins lines with one space, dropping the indent of each line joined', () => {
    expect(joinLines('one\n   two\n\tthree')).toBe('one two three')
  })

  it('does not add a space after a line already ending in one, or for an empty line', () => {
    expect(joinLines('one \ntwo\n\nthree')).toBe('one two three')
  })

  it('leaves one line alone', () => {
    expect(joinLines('  just this')).toBe('  just this')
  })
})

describe('changeCase', () => {
  it('makes text upper and lower case', () => {
    expect(changeCase('Hello World', 'upper')).toBe('HELLO WORLD')
    expect(changeCase('Hello World', 'lower')).toBe('hello world')
  })

  it('makes each word start with a capital, keeping a word with an apostrophe whole', () => {
    expect(changeCase("don't STOP me-now", 'title')).toBe("Don't Stop Me-Now")
    expect(changeCase('élan vital', 'title')).toBe('Élan Vital')
  })
})

describe('title case with combining marks (decision 278)', () => {
  it('starts each word with a capital, and no letter after a mark inside one', () => {
    expect(changeCase('e\u0301te\u0301 tre\u0300s', 'title')).toBe('E\u0301te\u0301 Tre\u0300s')
  })
})

describe('line operations, for any lines', () => {
  const lines = fc.array(fc.stringMatching(/^[a-zA-Z0-9 ]{0,10}$/), { minLength: 1, maxLength: 12 })

  it('sorting keeps every line and is stable when repeated', () => {
    fc.assert(
      fc.property(lines, (ls) => {
        const sorted = sortLines(ls.join('\n'))
        expect(sorted.split('\n').sort()).toEqual([...ls].sort())
        expect(sortLines(sorted)).toBe(sorted)
      })
    )
  })

  it('joining leaves a single line', () => {
    fc.assert(
      fc.property(lines, (ls) => {
        expect(joinLines(ls.join('\n'))).not.toContain('\n')
      })
    )
  })

  it('changing case keeps the length of ASCII text', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a-zA-Z' -]{0,20}$/), fc.constantFrom('upper' as const, 'lower' as const, 'title' as const), (text, mode) => {
        expect(changeCase(text, mode)).toHaveLength(text.length)
        expect(changeCase(text, mode).toLowerCase()).toBe(text.toLowerCase())
      })
    )
  })
})
