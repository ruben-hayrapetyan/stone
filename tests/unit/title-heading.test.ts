/**
 * Renaming a note from its title renames a first heading that was exactly its old name (PROGRESS.md decision 512).
 * Such a heading is hidden under the title, which says it (decision 32); after the rename the two differed, so the old
 * name appeared under the new one. A heading that says anything else is the note's own and stays.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { renamedHeading } from '../../src/shared/title-heading'

/** The note's text once the heading's change, if any, is made. */
function renamed(text: string, oldName: string, newName: string): string {
  const change = renamedHeading(text, oldName, newName)
  return change ? text.slice(0, change.from) + change.insert + text.slice(change.to) : text
}

describe('a first heading underlined with `=`, renamed with its note (third audit, editor 12)', () => {
  it('is renamed as one written with `#` is, its underline left as it is', () => {
    expect(renamed('Setext Title\n===\n\nBody.', 'Setext Title', 'Setext New')).toBe('Setext New\n===\n\nBody.')
    expect(renamed('---\na: 1\n---\nOld\r\n=====\r\nBody.', 'Old', 'New')).toBe('---\na: 1\n---\nNew\r\n=====\r\nBody.')
  })

  it('is left when it is a second-level heading, says something else, or has no underline', () => {
    for (const text of ['Old\n---\nBody.', 'Old plans\n===\n', 'Old\nBody.', 'Old']) {
      expect(renamedHeading(text, 'Old', 'New')).toBeNull()
    }
  })
})

describe('a first heading renamed with its note (decision 512)', () => {
  it('is the note’s first line, when it is exactly the old name', () => {
    expect(renamed('# Old\n\nBody.\n', 'Old', 'New')).toBe('# New\n\nBody.\n')
    expect(renamedHeading('# Old\n\nBody.\n', 'Old', 'New')).toEqual({ from: 2, to: 5, insert: 'New' })
  })

  it('is the first line below the frontmatter, and keeps its closing hashes and line ending', () => {
    expect(renamed('---\ntags: [a]\n---\n# Old\nBody.', 'Old', 'New')).toBe('---\ntags: [a]\n---\n# New\nBody.')
    expect(renamed('#   Old ##\nBody.', 'Old', 'New')).toBe('#   New ##\nBody.')
    expect(renamed('# Old\r\nBody.', 'Old', 'New')).toBe('# New\r\nBody.')
    expect(renamed('# Old', 'Old', 'New')).toBe('# New')
  })

  it('is left when it says anything else: other case, other words, other marks', () => {
    for (const heading of ['# old', '# Old plans', '# **Old**', '# Old %%draft%%', '## Old', '#Old']) {
      expect(renamedHeading(`${heading}\n\nBody.`, 'Old', 'New')).toBeNull()
    }
  })

  it('is none when the note starts with something else, or the name is unchanged', () => {
    expect(renamedHeading('Body.\n# Old', 'Old', 'New')).toBeNull()
    expect(renamedHeading('\n# Old', 'Old', 'New')).toBeNull()
    expect(renamedHeading('', 'Old', 'New')).toBeNull()
    expect(renamedHeading('# Old', 'Old', 'Old')).toBeNull()
  })
})

describe('a first heading renamed with its note, for any names (decision 512)', () => {
  const name = fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 .,'()-]{0,20}[A-Za-z0-9]$/)

  it('becomes the new name when it was the old one, and the rest of the note is unchanged', () => {
    fc.assert(
      fc.property(name, name, fc.string({ maxLength: 40 }), (oldName, newName, body) => {
        fc.pre(oldName !== newName)
        expect(renamed(`# ${oldName}\n${body}`, oldName, newName)).toBe(`# ${newName}\n${body}`)
      })
    )
  })

  it('is left when it was another name', () => {
    fc.assert(
      fc.property(name, name, name, (heading, oldName, newName) => {
        fc.pre(heading !== oldName)
        expect(renamedHeading(`# ${heading}\nBody.`, oldName, newName)).toBeNull()
      })
    )
  })
})
