import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { MAX_ROWS, lineMatches } from '../../src/shared/search-lines'

describe('lineMatches', () => {
  it('gives each match on a line its own row, with its own place', () => {
    const rows = lineMatches('Ship the search feature. The search must be fast.', /search/i)
    expect(rows.map(({ line, from, to, matched }) => ({ line, from, to, matched }))).toEqual([
      { line: 0, from: 9, to: 15, matched: 'search' },
      { line: 0, from: 29, to: 35, matched: 'search' }
    ])
  })

  it('lists every matching line of a long note, not the first few', () => {
    const long = Array.from({ length: 40 }, () => 'maybe maybe maybe maybe').join('\n')
    const rows = lineMatches(long, /maybe/i)
    expect(rows).toHaveLength(160)
    expect(rows.at(-1)).toMatchObject({ line: 39, from: 18 })
  })

  it('shows an indented line without its indent, and says how much was taken off', () => {
    const [row] = lineMatches('intro\n    - find the search here  ', /search/i)
    expect(row).toEqual({ line: 1, text: '- find the search here', indent: 4, from: 15, to: 21, matched: 'search' })
  })

  it('skips matches of nothing, without looping on them', () => {
    expect(lineMatches('axb', /x*/).map((row) => row.matched)).toEqual(['x'])
  })

  it('stops at a limit, so one huge note cannot swamp the list', () => {
    const many = Array.from({ length: MAX_ROWS + 5 }, () => 'a').join('\n')
    expect(lineMatches(many, /a/)).toHaveLength(MAX_ROWS)
  })

  it('stops at the limit partway through a line as well', () => {
    expect(lineMatches('a'.repeat(MAX_ROWS + 5), /a/)).toHaveLength(MAX_ROWS)
  })

  it('works with a matcher that is already global, and leaves it as it was', () => {
    const matcher = /b/g
    matcher.lastIndex = 2
    expect(lineMatches('abab', matcher).map((row) => row.from)).toEqual([1, 3])
    expect(matcher.lastIndex).toBe(2)
  })

  it('cuts a very long line for display, keeping the raw offsets for replacing', () => {
    const line = `${'x'.repeat(300)}needle`
    const [row] = lineMatches(line, /needle/)
    expect(row.text).toHaveLength(240)
    expect(row.from).toBe(300)
  })
})

describe('lineMatches, for any note and word', () => {
  const word = fc.stringMatching(/^[a-z]{1,4}$/)
  const note = fc.array(fc.stringMatching(/^[ a-z]{0,30}$/), { maxLength: 12 }).map((lines) => lines.join('\n'))

  it('finds each occurrence of the word, at the place it sits in its line', () => {
    fc.assert(
      fc.property(note, word, (text, needle) => {
        const lines = text.split('\n')
        const rows = lineMatches(text, new RegExp(needle))
        const expected = lines.reduce((sum, line) => sum + (line.match(new RegExp(needle, 'g'))?.length ?? 0), 0)
        expect(rows).toHaveLength(expected)
        for (const row of rows) {
          expect(lines[row.line].slice(row.from, row.to)).toBe(needle)
          expect(lines[row.line].slice(row.indent).trim().startsWith(row.text.slice(0, 1))).toBe(true)
        }
      })
    )
  })
})

describe('rows for matches in a line’s spaces (decision 591)', () => {
  const twoSpaces = /  /g

  it('keep the spaces inside a line as written', () => {
    const [row] = lineMatches('Two  spaces here.', twoSpaces)
    expect(row.text).toBe('Two  spaces here.')
    expect(row.text.slice(row.from - row.indent, row.to - row.indent)).toBe('  ')
  })

  it('show the indentation from where a match in it starts, so it is marked', () => {
    const rows = lineMatches('    x = 1', twoSpaces)
    expect(rows.map((row) => [row.text, row.from - row.indent, row.to - row.indent])).toEqual([
      ['    x = 1', 0, 2],
      ['  x = 1', 0, 2]
    ])
  })

  it('show trailing spaces a match runs into', () => {
    const [row] = lineMatches('end  ', /d  $/g)
    expect(row.text).toBe('end  ')
    expect(row.text.slice(row.from - row.indent, row.to - row.indent)).toBe('d  ')
  })

  it('still drop the indentation and trailing spaces of a match in the words', () => {
    const [row] = lineMatches('    value = 1  ', /value/g)
    expect([row.text, row.indent]).toEqual(['value = 1', 4])
  })
})
