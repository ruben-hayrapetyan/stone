/**
 * A link by name to an imported note the import wrote under another name leads to it (PROGRESS.md decision 498).
 * Where the vault held an "Ideas", the imported one was written as "Ideas 2" (decision 417), and `[[Ideas]]` in the
 * imported notes led to the vault's own note. Such a link now names the imported note's path, keeping its words.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { relinkNotePaths } from '../../src/main/import-paths'

const placed = new Map([
  ['ideas', 'Imported/Ideas 2'],
  ['notes/plan', 'Imported/Notes/Plan'],
  ['a/same', 'Imported/A/Same'],
  ['b/same', 'Imported/B/Same 2']
])

describe('a link by name to an imported note written under another name (decision 498)', () => {
  it('leads to it, keeping its words', () => {
    expect(relinkNotePaths('See [[Ideas]], [[ideas|my ideas]] and [[Ideas.md]].', placed)).toBe(
      'See [[Imported/Ideas 2|Ideas]], [[Imported/Ideas 2|my ideas]] and [[Imported/Ideas 2|Ideas.md]].'
    )
    expect(relinkNotePaths('[[Ideas#Plan]] ![[Ideas]]', placed)).toBe(
      '[[Imported/Ideas 2#Plan|Ideas#Plan]] ![[Imported/Ideas 2]]'
    )
  })

  it('is left as written for a note that kept its name, a name two notes share, and a note not imported', () => {
    const body = 'See [[Plan]], [[Same]] and [[Elsewhere]].'
    expect(relinkNotePaths(body, placed)).toBe(body)
  })
})

describe('a link by name to an imported note, for any name (decision 498)', () => {
  it('leads to the note under the name it was written with', () => {
    const name = fc.stringMatching(/^[A-Za-z][A-Za-z0-9 ]{0,10}[A-Za-z0-9]$/)
    fc.assert(
      fc.property(name, fc.boolean(), (title, renamed) => {
        const written = renamed ? `${title} 2` : title
        const at = new Map([[title.toLowerCase(), `Imported/${written}`]])
        expect(relinkNotePaths(`[[${title}]]`, at)).toBe(renamed ? `[[Imported/${written}|${title}]]` : `[[${title}]]`)
      })
    )
  })
})
