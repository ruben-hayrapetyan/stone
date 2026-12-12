/**
 * An empty entry in a note's aliases is no alias (PROGRESS.md decision 329). Each entry was turned to text as it
 * was, so a list item left empty, `aliases:` then a bare `-`, was the alias "null": `[[null]]` opened the note, and
 * every "null" in a note about code was listed as an unlinked mention of it.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'

const aliasesOf = (frontmatter: string): string[] =>
  parseNote('Plan.md', '/vault/Plan.md', `---\n${frontmatter}\n---\n# Plan\n`, { mtimeMs: 0, birthtimeMs: 0, size: 0 }).meta.aliases

describe('a note’s aliases (decision 329)', () => {
  it('leave out an entry left empty or null', () => {
    expect(aliasesOf('aliases:\n  - Plan B\n  -')).toEqual(['Plan B'])
    expect(aliasesOf("aliases: [Plan B, ~, '', null]")).toEqual(['Plan B'])
  })

  it('are trimmed, and read from a string or the singular key as before', () => {
    expect(aliasesOf('aliases:\n  - "  Spaced  "')).toEqual(['Spaced'])
    expect(aliasesOf('aliases: Plan B, Plan C')).toEqual(['Plan B', 'Plan C'])
    expect(aliasesOf('alias: Solo')).toEqual(['Solo'])
    expect(aliasesOf('aliases: [2024]')).toEqual(['2024'])
  })
})

describe('a note’s aliases, for any list with empty entries (decision 329)', () => {
  const name = fc.stringMatching(/^[A-Za-z][A-Za-z0-9 ]{0,10}[A-Za-z0-9]$/)
  const entry = fc.oneof(name, fc.constantFrom('~', 'null', "''", ''))

  it('are the named entries alone, in order', () => {
    fc.assert(
      fc.property(fc.array(entry, { maxLength: 6 }), (entries) => {
        const listed = entries.map((one) => `  - ${one}`).join('\n')
        const named = entries.filter((one) => !['~', 'null', "''", ''].includes(one))
        expect(aliasesOf(entries.length ? `aliases:\n${listed}` : 'aliases: []')).toEqual(named)
      })
    )
  })
})
