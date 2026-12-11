import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { lineEndingOf, withEnding, withLf } from '../../src/shared/line-endings'

describe('lineEndingOf', () => {
  it('says CRLF for a text written with CRLF', () => {
    expect(lineEndingOf('one\r\ntwo\r\n')).toBe('\r\n')
  })

  it('says LF for a text written with LF, one with no line break, and none at all', () => {
    expect(lineEndingOf('one\ntwo\n')).toBe('\n')
    expect(lineEndingOf('one')).toBe('\n')
    expect(lineEndingOf('')).toBe('\n')
    expect(lineEndingOf(null)).toBe('\n')
  })

  it('goes by the ending most lines use when they are mixed, and by LF on a tie', () => {
    expect(lineEndingOf('a\r\nb\r\nc\n')).toBe('\r\n')
    expect(lineEndingOf('a\r\nb\nc\n')).toBe('\n')
    expect(lineEndingOf('a\r\nb\n')).toBe('\n')
  })
})

describe('withLf', () => {
  it('turns every CRLF, and a CR on its own, into a plain line break, as the editor does', () => {
    expect(withLf('one\r\ntwo\rthree\n')).toBe('one\ntwo\nthree\n')
  })

  it('leaves a text written with LF as it is', () => {
    expect(withLf('one\ntwo\n')).toBe('one\ntwo\n')
  })
})

describe('withEnding', () => {
  it('writes every line break as CRLF, without doubling one already there', () => {
    expect(withEnding('one\ntwo\n', '\r\n')).toBe('one\r\ntwo\r\n')
    expect(withEnding('one\r\ntwo\n', '\r\n')).toBe('one\r\ntwo\r\n')
  })

  it('writes every line break as LF', () => {
    expect(withEnding('one\r\ntwo\n', '\n')).toBe('one\ntwo\n')
  })
})

describe('line endings, for any text', () => {
  const texts = fc.array(fc.constantFrom('a', ' ', '\n', '\r\n', '\r'), { maxLength: 20 }).map((parts) => parts.join(''))
  const endings = fc.constantFrom<'\n' | '\r\n'>('\n', '\r\n')

  it('change only how the lines end', () => {
    fc.assert(
      fc.property(texts, endings, (text, ending) => {
        expect(withLf(withEnding(text, ending))).toBe(withLf(text))
      })
    )
  })

  it('write a text so that it reads back with the ending it was written with', () => {
    fc.assert(
      fc.property(texts, endings, (text, ending) => {
        fc.pre(/[\r\n]/.test(text))
        expect(lineEndingOf(withEnding(text, ending))).toBe(ending)
      })
    )
  })

  it('leave no CR in a text the editor holds', () => {
    fc.assert(
      fc.property(texts, (text) => {
        expect(withLf(text)).not.toContain('\r')
      })
    )
  })
})
