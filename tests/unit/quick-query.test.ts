import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { headingsOf, matchHeadings, matchVaultHeadings, parseQuickQuery } from '../../src/renderer/src/lib/quick-query'

describe('parseQuickQuery', () => {
  it('reads plain text as a search for files', () => {
    expect(parseQuickQuery('  proj beta ')).toEqual({ kind: 'files', text: 'proj beta' })
    expect(parseQuickQuery('')).toEqual({ kind: 'files', text: '' })
  })

  it('reads @ as a search for a heading in the note', () => {
    expect(parseQuickQuery('@ setup ')).toEqual({ kind: 'heading', text: 'setup' })
    expect(parseQuickQuery('@')).toEqual({ kind: 'heading', text: '' })
  })

  it('reads # as a search for headings across the vault', () => {
    expect(parseQuickQuery('#  inst ')).toEqual({ kind: 'symbol', text: 'inst' })
  })

  it('reads : as a line number, counted from 1', () => {
    expect(parseQuickQuery(':12')).toEqual({ kind: 'line', line: 12 })
    expect(parseQuickQuery(': 7 ')).toEqual({ kind: 'line', line: 7 })
    expect(parseQuickQuery(':12:4')).toEqual({ kind: 'line', line: 12 })
  })

  it('has no line yet for : alone, : with no digits, or line 0', () => {
    expect(parseQuickQuery(':')).toEqual({ kind: 'line', line: null })
    expect(parseQuickQuery(':abc')).toEqual({ kind: 'line', line: null })
    expect(parseQuickQuery(':0')).toEqual({ kind: 'line', line: null })
  })
})

describe('headingsOf', () => {
  it('lists headings with their level and line, from 0', () => {
    expect(headingsOf('# Title\ntext\n## Setup\n### Deep  \n')).toEqual([
      { level: 1, text: 'Title', line: 0 },
      { level: 2, text: 'Setup', line: 2 },
      { level: 3, text: 'Deep', line: 3 }
    ])
  })

  it('skips lines in code blocks, and # with no space or no words', () => {
    expect(headingsOf('```\n# not\n```\n#tag\n#\n~~~\n## also not\n~~~\n## Yes')).toEqual([{ level: 2, text: 'Yes', line: 8 }])
  })
})

describe('matchHeadings', () => {
  const headings = headingsOf('# Install\n## Setup the server\n## Usage\n### Server flags')

  it('lists every heading in order when nothing is typed', () => {
    expect(matchHeadings(headings, '').map((h) => h.text)).toEqual(['Install', 'Setup the server', 'Usage', 'Server flags'])
  })

  it('keeps headings that match, best first, with the letters that matched', () => {
    const found = matchHeadings(headings, 'server')
    expect(found.map((h) => h.text)).toEqual(['Server flags', 'Setup the server'])
    expect(found[0].ranges).toEqual([[0, 6]])
  })

  it('keeps the order of the note among equal matches', () => {
    const same = headingsOf('## Alpha\n## Alpha')
    expect(matchHeadings(same, 'alpha').map((h) => h.line)).toEqual([0, 1])
  })
})

describe('matchVaultHeadings', () => {
  const notes = [
    { relPath: 'Guide.md', headings: [{ level: 1, text: 'Install', line: 0 }, { level: 2, text: 'Usage', line: 9 }] },
    { relPath: 'Ops/Server.md', headings: [{ level: 2, text: 'Install the server', line: 4 }] }
  ]

  it('finds headings in every note, best first, each with its note and line', () => {
    expect(matchVaultHeadings(notes, 'install', 10)).toEqual([
      { relPath: 'Guide.md', level: 1, text: 'Install', line: 0, ranges: [[0, 7]] },
      { relPath: 'Ops/Server.md', level: 2, text: 'Install the server', line: 4, ranges: [[0, 7]] }
    ])
  })

  it('lists nothing until something is typed, and keeps to the limit', () => {
    expect(matchVaultHeadings(notes, '', 10)).toEqual([])
    expect(matchVaultHeadings(notes, 's', 1)).toHaveLength(1)
  })
})

describe('parseQuickQuery, for any text', () => {
  it('reads a heading search from @ and a line from : and files otherwise', () => {
    fc.assert(
      fc.property(fc.string(), (raw) => {
        const query = parseQuickQuery(raw)
        const lead = raw.trim()[0]
        expect(query.kind).toBe(lead === '@' ? 'heading' : lead === '#' ? 'symbol' : lead === ':' ? 'line' : 'files')
        if (query.kind === 'line' && query.line !== null) expect(query.line).toBeGreaterThan(0)
      })
    )
  })
})
