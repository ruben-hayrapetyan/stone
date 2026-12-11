import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { countLabel, expandReplacement, keepCase, matchIndex } from '@shared/find-in-note'

describe('keepCase', () => {
  it('writes the replacement in capitals for a match in capitals', () => {
    expect(keepCase('QUOKKA', 'wallaby')).toBe('WALLABY')
  })

  it('writes it in small letters for a match in small letters', () => {
    expect(keepCase('quokka', 'Wallaby')).toBe('wallaby')
  })

  it('starts it with a capital for a match that starts with one', () => {
    expect(keepCase('Quokka', 'wallaby')).toBe('Wallaby')
    expect(keepCase('QuokkaBox', 'wallabyPen')).toBe('WallabyPen')
  })

  it('keeps the case of each part of a hyphenated or underscored name, when both have as many parts', () => {
    expect(keepCase('Quokka-BOX', 'wallaby-pen')).toBe('Wallaby-PEN')
    expect(keepCase('quokka_Box', 'WALLABY_pen')).toBe('wallaby_Pen')
  })

  it('reads the whole match when the parts do not line up', () => {
    expect(keepCase('Quokka-box', 'wallaby')).toBe('Wallaby')
  })

  it('leaves the replacement as typed when the match has no letters, or mixed case not starting with a capital', () => {
    expect(keepCase('123', 'wallaby')).toBe('wallaby')
    expect(keepCase('qUOKKA', 'wallaby')).toBe('wallaby')
    expect(keepCase('quokka', '')).toBe('')
  })
})

describe('matchIndex', () => {
  const matches = [
    { from: 0, to: 3 },
    { from: 10, to: 13 },
    { from: 20, to: 23 }
  ]

  it('says which match is selected', () => {
    expect(matchIndex(matches, 10, 13)).toBe(1)
  })

  it('says none is when the selection is not exactly a match', () => {
    expect(matchIndex(matches, 10, 12)).toBeNull()
    expect(matchIndex([], 0, 0)).toBeNull()
  })
})

describe('countLabel', () => {
  it('says which of how many, or how many, or none', () => {
    expect(countLabel(1, 3, false)).toBe('2 of 3')
    expect(countLabel(null, 3, false)).toBe('3 results')
    expect(countLabel(null, 1, false)).toBe('1 result')
    expect(countLabel(null, 0, false)).toBe('No results')
  })

  it('says when it stopped counting', () => {
    expect(countLabel(null, 2000, true)).toBe('2000+ results')
    expect(countLabel(4, 2000, true)).toBe('5 of 2000+')
  })
})

/** A match as a regular expression gives it, with its groups. */
const matched = (pattern: string, text: string): RegExpExecArray => new RegExp(pattern, 'u').exec(text)!

describe('expandReplacement', () => {
  it('puts in the whole match for $&, and a group by its number or name', () => {
    expect(expandReplacement('[$&]', matched('a(b)c', 'abc'))).toBe('[abc]')
    expect(expandReplacement('$2-$1', matched('(\\w+) (\\w+)', 'hello world'))).toBe('world-hello')
    expect(expandReplacement('<$<word>>', matched('(?<word>\\d+)', 'x42'))).toBe('<42>')
  })

  it('reads two digits as one group when there are that many, and as a group and a digit when not', () => {
    const twelve = matched('(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)(k)(l)', 'abcdefghijkl')
    expect(expandReplacement('$12', twelve)).toBe('l')
    expect(expandReplacement('$13', twelve)).toBe('a3')
  })

  it('puts in nothing for a group that matched nothing', () => {
    expect(expandReplacement('[$1]', matched('a(x)?', 'a'))).toBe('[]')
    expect(expandReplacement('[$<n>]', matched('a(?<n>x)?', 'a'))).toBe('[]')
  })

  it('leaves a $ that names no group as it is, and writes $$ as one $', () => {
    expect(expandReplacement('$5 and $<none> and $', matched('(a)', 'a'))).toBe('$5 and $<none> and $')
    expect(expandReplacement('cost $$1', matched('(a)', 'a'))).toBe('cost $1')
    expect(expandReplacement('$0', matched('(a)', 'a'))).toBe('$0')
  })

  it('writes \\n as a line break, \\t as a tab and \\\\ as one backslash, as VS Code does', () => {
    expect(expandReplacement('a\\nb\\tc\\\\d', matched('x', 'x'))).toBe('a\nb\tc\\d')
    expect(expandReplacement('\\q', matched('x', 'x'))).toBe('\\q')
  })
})

describe('expandReplacement, for any replacement without $ or a backslash', () => {
  it('is the replacement as typed', () => {
    fc.assert(
      fc.property(fc.string().filter((text) => !/[$\\]/.test(text)), (template) => {
        expect(expandReplacement(template, matched('a', 'a'))).toBe(template)
      })
    )
  })
})

describe('keepCase, for any match and replacement', () => {
  const word = fc.stringMatching(/^[A-Za-z][A-Za-z_-]{0,8}$/)

  it('changes only the case of the replacement', () => {
    fc.assert(
      fc.property(word, word, (match, replacement) => {
        expect(keepCase(match, replacement).toLowerCase()).toBe(replacement.toLowerCase())
      })
    )
  })

  it('gives a match in one case a replacement in that case', () => {
    fc.assert(
      fc.property(word, word, (match, replacement) => {
        expect(keepCase(match.toUpperCase(), replacement)).toBe(replacement.toUpperCase())
        expect(keepCase(match.toLowerCase(), replacement)).toBe(replacement.toLowerCase())
      })
    )
  })
})
