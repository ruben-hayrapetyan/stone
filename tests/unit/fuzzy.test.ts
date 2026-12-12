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

const hits = (text: string, ranges: [number, number][]): string[] =>
  highlight(text, ranges)
    .filter((chunk) => chunk.hit)
    .map((chunk) => chunk.text)

describe('a name in either Unicode form (decision 283)', () => {
  it('is found by a query typed in the other, its accents highlighted with their letters', () => {
    const found = fuzzyMatch('caf\u00e9', 'cafe\u0301 notes')
    expect(found?.ranges).toEqual([[0, 5]])
    expect(fuzzyMatch('cafe\u0301', 'caf\u00e9')?.ranges).toEqual([[0, 4]])
    expect(fuzzyMatch('caf\u00e9', 'cafe\u0301 notes')?.score).toBe(fuzzyMatch('caf\u00e9', 'caf\u00e9 notes')?.score)
  })

  it('finds a Korean name whose syllables are written as their letters', () => {
    const name = '\ud55c\uae00 \uba54\ubaa8'.normalize('NFD')
    const found = fuzzyMatch('\uba54\ubaa8', name)
    expect(hits(name, found!.ranges)).toEqual(['\uba54\ubaa8'.normalize('NFD')])
  })

  it('highlights a whole letter when one of its parts matched apart', () => {
    const name = 'cafe\u0301 q\u0301\u0302'
    expect(fuzzyMatch('q\u0302', name)?.ranges).toEqual([[6, 9]])
  })
})

describe('a name in either Unicode form, for any name and query', () => {
  it('matches as the composed name does, and a highlight never cuts a letter of the name as written', () => {
    const accented = fc.constantFrom('\u00e9', '\u00d1', '\u1ebf', '\ud55c', '\uae00', 'q\u0301', '\u00c5', 'a', ' ')
    const letter = fc.oneof(accented, fc.string({ unit: 'grapheme', minLength: 1, maxLength: 1 }))
    const nameAndQuery = fc.array(letter, { maxLength: 10 }).chain((letters) => fc.tuple(fc.constant(letters.join('')), fc.subarray(letters).map((some) => some.join(''))))
    fc.assert(
      fc.property(nameAndQuery, ([name, query]) => {
        const written = name.normalize('NFD')
        const plain = fuzzyMatch(query, name.normalize('NFC'))
        const found = fuzzyMatch(query, written)
        expect(found?.score).toEqual(plain?.score)
        if (!found || !plain) return
        expect(highlight(written, found.ranges).map((chunk) => chunk.text).join('')).toBe(written)
        const cutsNoLetter = (at: number): boolean =>
          written.slice(0, at).normalize('NFC') + written.slice(at).normalize('NFC') === written.normalize('NFC')
        if (written !== written.normalize('NFC')) expect(found.ranges.flat().every(cutsNoLetter)).toBe(true)
      })
    )
  })
})

describe('a name with a dotted capital I (decision 287)', () => {
  it('highlights the letters typed, though the I lowercases to two characters', () => {
    expect(hits('\u0130zmir', fuzzyMatch('izm', '\u0130zmir')!.ranges)).toEqual(['\u0130zm'])
    expect(hits('\u0130zmir', fuzzyMatch('\u0130z', '\u0130zmir')!.ranges)).toEqual(['\u0130z'])
    expect(hits('\u0130stanbul notlar\u0131', fuzzyMatch('notl', '\u0130stanbul notlar\u0131')!.ranges)).toEqual(['n', 'otl'])
  })

  it('matches a character beyond the basic plane whole, not by its halves', () => {
    expect(fuzzyMatch('\u{1F400}', '\u{1F600}x\u{1F400}')?.ranges).toEqual([[3, 5]])
  })

  it('scores as the same name with a plain I', () => {
    expect(fuzzyMatch('zmir', '\u0130zmir')?.score).toBe(fuzzyMatch('zmir', 'Izmir')?.score)
  })
})

describe('a name with a dotted capital I, for any name and query', () => {
  it('highlights letters that, read in order, hold the query', () => {
    const letter = fc.oneof(fc.constantFrom('\u0130', 'I', 'i', 'z', ' ', '\u00e9', 'e\u0301'), fc.string({ unit: 'grapheme', minLength: 1, maxLength: 1 }))
    const nameAndQuery = fc.array(letter, { maxLength: 10 }).chain((letters) => fc.tuple(fc.constant(letters.join('')), fc.subarray(letters).map((some) => some.join(''))))
    const folded = (text: string): string => text.normalize('NFC').toLowerCase()
    fc.assert(
      fc.property(nameAndQuery, ([name, query]) => {
        const found = fuzzyMatch(query, name)
        if (!found) return
        const shown = folded(hits(name, found.ranges).join(''))
        let at = 0
        const held = [...folded(query)].every((char) => {
          const next = shown.indexOf(char, at)
          at = next + char.length
          return next !== -1
        })
        expect(held).toBe(true)
      })
    )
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
