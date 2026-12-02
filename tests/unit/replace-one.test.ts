import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { replaceMatchAt, replacementFor } from '../../src/shared/replace-one'

describe('replacementFor', () => {
  it('is the replacement as typed for a plain search', () => {
    expect(replacementFor('Cat', /cat/i, 'dog $1', false)).toBe('dog $1')
  })

  it('fills in groups for a regular expression', () => {
    expect(replacementFor('2024-05', /(\d+)-(\d+)/g, '$2/$1', true)).toBe('05/2024')
  })

  it('reads the match alone, so an anchor at the line’s start still applies', () => {
    expect(replacementFor('todo', /^todo/gm, 'done', true)).toBe('done')
  })
})

describe('replaceMatchAt', () => {
  const text = 'one cat\ntwo cats here\nthree'

  it('replaces the one match at its line and place, and nothing else', () => {
    expect(replaceMatchAt(text, { line: 1, from: 4, to: 7, matched: 'cat' }, 'dog')).toBe('one cat\ntwo dogs here\nthree')
  })

  it('refuses when the note has changed under the match', () => {
    expect(replaceMatchAt(text, { line: 1, from: 0, to: 3, matched: 'cat' }, 'dog')).toBeNull()
    expect(replaceMatchAt(text, { line: 9, from: 0, to: 3, matched: 'cat' }, 'dog')).toBeNull()
  })

  it('keeps Windows line endings', () => {
    expect(replaceMatchAt('a\r\nb cat\r\n', { line: 1, from: 2, to: 5, matched: 'cat' }, 'dog')).toBe('a\r\nb dog\r\n')
  })
})

describe('replaceMatchAt, for any line', () => {
  it('changes only the matched span of that one line', () => {
    fc.assert(
      fc.property(fc.array(fc.stringMatching(/^[a-z ]{0,12}$/), { minLength: 1, maxLength: 6 }), fc.nat(), fc.nat(), fc.nat(), fc.stringMatching(/^[A-Z]{0,4}$/), (lines, l, a, b, insert) => {
        const line = l % lines.length
        const from = Math.min(a, b) % (lines[line].length + 1)
        const to = Math.min(Math.max(a, b), lines[line].length)
        const span = { line, from, to: Math.max(from, to), matched: lines[line].slice(from, Math.max(from, to)) }
        const after = replaceMatchAt(lines.join('\n'), span, insert)!
        const expected = [...lines]
        expected[line] = lines[line].slice(0, span.from) + insert + lines[line].slice(span.to)
        expect(after).toBe(expected.join('\n'))
      })
    )
  })
})
