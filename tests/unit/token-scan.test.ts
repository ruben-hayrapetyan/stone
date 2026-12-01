import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { URL_RE, scanTokens } from '../../src/renderer/src/editor/token-scan'

describe('scanTokens', () => {
  it('finds a web address, which has no group of its own', () => {
    expect(scanTokens('See https://example.org/a?b=1 now.', URL_RE, 0)).toEqual([
      { from: 4, to: 29, value: 'https://example.org/a?b=1' }
    ])
  })

  it('finds the address inside a markdown link and stops at the bracket', () => {
    expect(scanTokens('[docs](https://example.org)', URL_RE, 0)).toEqual([{ from: 7, to: 26, value: 'https://example.org' }])
  })

  it('marks only the group, not the space before it', () => {
    expect(scanTokens('a #tag and #two', /(?:^|\s)(#\w+)/g, 1)).toEqual([
      { from: 2, to: 6, value: '#tag' },
      { from: 11, to: 15, value: '#two' }
    ])
  })

  it('places the group where it matched, even when the same text came earlier in the match', () => {
    expect(scanTokens('ab ab', /ab (ab)/g, 1)).toEqual([{ from: 3, to: 5, value: 'ab' }])
  })

  it('skips a match whose group took no part, or is empty', () => {
    expect(scanTokens('x y', /(z)?\w/g, 1)).toEqual([])
    expect(scanTokens('ab', /a()b/g, 1)).toEqual([])
  })

  it('skips a group the pattern does not have instead of throwing', () => {
    expect(scanTokens('https://example.org', URL_RE, 1)).toEqual([])
  })

  it('ends on a pattern that can match nothing', () => {
    expect(scanTokens('abc', /x*/g, 0)).toEqual([])
  })

  it('reads a pattern without the global flag once', () => {
    expect(scanTokens('#a #b', /(#\w)/, 1)).toEqual([{ from: 0, to: 2, value: '#a' }])
  })

  it('starts from the beginning whatever a shared pattern was left at', () => {
    URL_RE.lastIndex = 10
    expect(scanTokens('https://a.b', URL_RE, 0)).toHaveLength(1)
  })

  it('finds nothing in empty text', () => {
    expect(scanTokens('', URL_RE, 0)).toEqual([])
  })
})

const PATTERNS: [RegExp, number][] = [
  [URL_RE, 0],
  [URL_RE, 1],
  [/(?:^|\s)(#[\p{L}\p{N}_\-/]+)/gu, 1],
  [/(?:^|\s)(@\d{4}-\d{2}-\d{2})/g, 1],
  [/\[\^([^\]]+)\]/g, 0],
  [/(z)?\w*/g, 1],
  [/a*/g, 0]
]
const line = fc
  .array(fc.oneof(fc.constantFrom('https://x.org/p', ' ', '#tag', '@2026-11-30', '[^1]', '(', ')', 'z', 'a', 'é'), fc.string({ maxLength: 4 })), {
    maxLength: 20
  })
  .map((parts) => parts.join(''))

describe('scanning, for any line and pattern', () => {
  it('never throws, and every token is a non-empty slice of the line, in order and apart', () => {
    fc.assert(
      fc.property(line, fc.constantFrom(...PATTERNS), (text, [re, group]) => {
        const tokens = scanTokens(text, re, group)
        let end = 0
        for (const token of tokens) {
          expect(token.from).toBeGreaterThanOrEqual(end)
          expect(token.to).toBeGreaterThan(token.from)
          expect(token.to).toBeLessThanOrEqual(text.length)
          expect(text.slice(token.from, token.to)).toBe(token.value)
          end = token.to
        }
      })
    )
  })

  it('finds every web address that stands alone between spaces', () => {
    fc.assert(
      fc.property(fc.array(fc.stringMatching(/^[a-z]{1,6}$/), { minLength: 1, maxLength: 5 }), fc.array(fc.boolean(), { minLength: 5, maxLength: 5 }), (hosts, asUrl) => {
        const words = hosts.map((host, i) => (asUrl[i] ? `https://${host}.org/${i}` : host))
        const found = scanTokens(words.join(' '), URL_RE, 0).map((token) => token.value)
        expect(found).toEqual(words.filter((_, i) => asUrl[i]))
      })
    )
  })
})

describe('scanTokens, with a pattern that already gives indices', () => {
  it('reads it as it is', () => {
    expect(scanTokens('x #a', /(#\w)/dg, 1)).toEqual([{ from: 2, to: 4, value: '#a' }])
  })
})
