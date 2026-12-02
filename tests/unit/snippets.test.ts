import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { matchingSnippets, snippetProblems, toTemplate, type Snippet } from '../../src/renderer/src/lib/snippets'

describe('toTemplate', () => {
  it('turns VS Code tab stops into the editor’s fields, with $0 last', () => {
    expect(toTemplate('for $1 in $2:\n\t$0')).toBe('for ${1} in ${2}:\n\t${3}')
  })

  it('keeps placeholder text', () => {
    expect(toTemplate('Dear ${1:name},')).toBe('Dear ${1:name},')
  })

  it('keeps a written $ that is not a tab stop, and an escaped one', () => {
    expect(toTemplate('costs $ 5 or \\$1')).toBe('costs $ 5 or $1')
  })

  it('escapes braces that would otherwise start a field', () => {
    expect(toTemplate('#{tag} {x}')).toBe('#\\{tag\\} \\{x\\}')
  })

  it('puts the end at the close when $0 is missing', () => {
    expect(toTemplate('plain')).toBe('plain')
  })
})

describe('snippetProblems', () => {
  it('names an empty prefix or body, a prefix with spaces, and a repeated prefix', () => {
    const list: Snippet[] = [
      { prefix: '', body: 'x' },
      { prefix: 'a b', body: 'x' },
      { prefix: 'ok', body: '' },
      { prefix: 'dup', body: 'x' },
      { prefix: 'DUP', body: 'y' }
    ]
    expect(snippetProblems(list)).toEqual([
      { index: 0, problem: 'Give it a prefix.' },
      { index: 1, problem: 'A prefix has no spaces.' },
      { index: 2, problem: 'Give it some text.' },
      { index: 4, problem: '“DUP” is already a prefix.' }
    ])
  })

  it('finds nothing wrong with a good list', () => {
    expect(snippetProblems([{ prefix: 'sig', body: '— R' }])).toEqual([])
  })
})

describe('matchingSnippets', () => {
  const list: Snippet[] = [
    { prefix: 'todo', body: '- [ ] $1' },
    { prefix: 'today', body: 'x' },
    { prefix: 'sig', body: 'y' },
    { prefix: '', body: 'z' }
  ]

  it('offers the snippets whose prefix starts with the word typed, whatever its case', () => {
    expect(matchingSnippets(list, 'TO').map((s) => s.prefix)).toEqual(['todo', 'today'])
  })

  it('offers nothing for no word, and skips a snippet with no prefix', () => {
    expect(matchingSnippets(list, '')).toEqual([])
  })
})

describe('toTemplate, for any text without tab stops', () => {
  it('reads back as the same text once escapes are undone', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z #{}]{0,20}$/), (text) => {
        expect(toTemplate(text).replace(/\\([{}])/g, '$1')).toBe(text)
      })
    )
  })
})
