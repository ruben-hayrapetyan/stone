import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'
import { headingsOf, matchHeadings, matchVaultHeadings, parseQuickQuery, shownHeadings } from '../../src/renderer/src/lib/quick-query'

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

  it('reads a name with a line after it as a file to open at that line, as VS Code does (decision 179)', () => {
    expect(parseQuickQuery('Front:4')).toEqual({ kind: 'files', text: 'Front', line: 4 })
    expect(parseQuickQuery(' script.py:12:3 ')).toEqual({ kind: 'files', text: 'script.py', line: 12 })
    expect(parseQuickQuery('beta spec : 2')).toEqual({ kind: 'files', text: 'beta spec', line: 2 })
  })

  it('keeps a colon with no line, or line 0, as part of the name', () => {
    expect(parseQuickQuery('Front:')).toEqual({ kind: 'files', text: 'Front:' })
    expect(parseQuickQuery('Front:0')).toEqual({ kind: 'files', text: 'Front:0' })
    expect(parseQuickQuery('10:30 standup')).toEqual({ kind: 'files', text: '10:30 standup' })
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

  it('skips a %% comment block and the frontmatter, as the index does (decision 247)', () => {
    expect(headingsOf('%%\n# Parked\n%%\n# Kept')).toEqual([{ level: 1, text: 'Kept', line: 3 }])
    expect(headingsOf('---\n# a yaml comment\ntags: x\n---\n# Real')).toEqual([{ level: 1, text: 'Real', line: 4 }])
  })
})

describe('headingsOf, for any note (decision 247)', () => {
  const stat = { mtimeMs: 0, birthtimeMs: 0, size: 0 }
  const line = fc.constantFrom('# One', '## Two', '```', '~~~', '````', '%%', 'text', '#tag', '# ', '# A %%aside%%', '# %%all%%')

  it('lists the headings the index lists', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.array(line, { maxLength: 12 }), (withFrontmatter, lines) => {
        const text = (withFrontmatter ? '---\n# a yaml comment\nkey: 1\n---\n' : '') + lines.join('\n')
        const indexed = parseNote('n.md', '/v/n.md', text, stat).meta.headings
        expect(headingsOf(text)).toEqual(indexed)
      })
    )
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

describe('the words a heading shows (decision 258)', () => {
  const raw = headingsOf('# **Launch** plan\n## The `api_key` and [[Plan|the plan]]\n## Done ^done\n## snake_case')

  it('are what the Outline lists: marks, link markup and a trailing block id off, code kept', () => {
    expect(shownHeadings(raw)).toEqual([
      { level: 1, text: 'Launch plan', line: 0 },
      { level: 2, text: 'The api_key and the plan', line: 1 },
      { level: 2, text: 'Done', line: 2 },
      { level: 2, text: 'snake_case', line: 3 }
    ])
  })

  it('are what the palette shows and matches, in the note and across the vault', () => {
    expect(matchHeadings(raw, '').map((h) => h.text)).toEqual(['Launch plan', 'The api_key and the plan', 'Done', 'snake_case'])
    expect(matchHeadings(raw, 'launch plan').map((h) => h.text)).toEqual(['Launch plan'])
    const notes = [{ relPath: 'Launch.md', headings: [{ level: 2, text: 'See [[Plan|the plan]]', line: 4 }] }]
    expect(matchVaultHeadings(notes, 'the plan', 10).map((h) => h.text)).toEqual(['See the plan'])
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
        if (query.kind === 'files' && query.line !== undefined) {
          expect(query.line).toBeGreaterThan(0)
          expect(raw.trim().startsWith(query.text)).toBe(true)
        }
      })
    )
  })
})
