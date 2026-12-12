/**
 * An imported folder keeps its folders (PROGRESS.md decision 342). Every note went into the import's destination
 * itself, so a vault's `Projects/Website.md` and `Archive/Website.md` came in as `Website` and `Website 2`, and a
 * Notion page's subpages lost the page they sat under.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { importedFolders, relinkNotePaths, stripNotionHash } from '../../src/main/import-paths'

const hash = '0123456789abcdef0123456789abcdef'

describe('a name from a Notion export', () => {
  it('loses the hash Notion appends, before an extension or at the end', () => {
    expect(stripNotionHash(`Trip ${hash}.md`)).toBe('Trip.md')
    expect(stripNotionHash(`Trip ${hash}`)).toBe('Trip')
    expect(stripNotionHash('Trip')).toBe('Trip')
    expect(stripNotionHash(`Trip${hash}`)).toBe(`Trip${hash}`)
  })
})

describe('the folders an imported note goes in (decision 342)', () => {
  it('are none for a note at the top of the export', () => {
    expect(importedFolders('')).toEqual([])
    expect(importedFolders('.')).toEqual([])
  })

  it('are the export’s own', () => {
    expect(importedFolders('Projects/Archive')).toEqual(['Projects', 'Archive'])
  })

  it('lose Notion’s hashes, and what no name may hold', () => {
    expect(importedFolders(`Trip ${hash}/Day one ${hash}`)).toEqual(['Trip', 'Day one'])
    expect(importedFolders('Plans: 2026')).toEqual(['Plans 2026'])
  })
})

describe('the folders an imported note goes in, for any names (decision 342)', () => {
  it('are the export’s, with or without hashes', () => {
    const name = fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 ]{0,10}[A-Za-z0-9]$/)
    fc.assert(
      fc.property(fc.array(fc.tuple(name, fc.boolean()), { minLength: 1, maxLength: 4 }), (parts) => {
        const exportDir = parts.map(([part, hashed]) => (hashed ? `${part} ${hash}` : part)).join('/')
        expect(importedFolders(exportDir)).toEqual(parts.map(([part]) => part.replace(/\s+/g, ' ')))
      })
    )
  })
})

describe('an imported note’s links by path (decision 346)', () => {
  const placed = new Map([
    ['projects/website', 'Imported/Projects/Website'],
    ['archive/website', 'Imported/Archive/Website'],
    ['home', 'Home']
  ])

  it('lead to where the notes went, and read as they did', () => {
    expect(relinkNotePaths('See [[Projects/Website]] and [[archive/website.md#Plan|the old one]].', placed)).toBe(
      'See [[Imported/Projects/Website|Projects/Website]] and [[Imported/Archive/Website#Plan|the old one]].'
    )
  })

  it('embed what they embedded', () => {
    expect(relinkNotePaths('![[Projects/Website]]', placed)).toBe('![[Imported/Projects/Website]]')
  })

  it('are left alone when they name a note by its name, one the export did not hold, or one that stayed put', () => {
    const body = 'See [[Website]], [[Elsewhere/Website]], [[Projects/Website.png]], [[Home]] and [[]].'
    expect(relinkNotePaths(body, placed)).toBe(body)
    expect(relinkNotePaths('[[Notes/Plan]]', new Map([['notes/plan', 'Notes/Plan']]))).toBe('[[Notes/Plan]]')
  })
})

describe('an imported note’s links by path, for any path (decision 346)', () => {
  it('lead to the note under the destination', () => {
    const part = fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 ]{0,8}[A-Za-z0-9]$/)
    fc.assert(
      fc.property(fc.array(part, { minLength: 2, maxLength: 4 }), (parts) => {
        const target = parts.join('/')
        const placedAt = new Map([[target.toLowerCase(), `Imported/${target}`]])
        expect(relinkNotePaths(`[[${target}]]`, placedAt)).toBe(`[[Imported/${target}|${target}]]`)
      })
    )
  })
})
