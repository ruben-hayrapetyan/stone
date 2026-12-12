/**
 * Frontmatter tags written as a string with spaces between them are each a tag: `tags: work home` is #work and
 * #home, as a tag never holds a space (PROGRESS.md decision 328). Only commas parted them, so it was one tag, "work
 * home", that no `#` in the text could match, and renaming #work passed it by. A list's entries stay whole, as
 * decision 215 keeps them.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { frontmatterTags, renameTagIn } from '../../src/shared/note-tags'

describe('frontmatter tags parted by spaces (decision 328)', () => {
  it('are each a tag, with or without commas and hashes', () => {
    expect(frontmatterTags('work home')).toEqual(['work', 'home'])
    expect(frontmatterTags('#work  #home')).toEqual(['work', 'home'])
    expect(frontmatterTags('work, home garden')).toEqual(['work', 'home', 'garden'])
  })

  it('leave a comma list, nesting and a list’s entries as they were', () => {
    expect(frontmatterTags('work, home')).toEqual(['work', 'home'])
    expect(frontmatterTags(['garden party', 'tools'])).toEqual(['garden party', 'tools'])
    expect(frontmatterTags(['proj/alpha', ' x '])).toEqual(['proj/alpha', 'x'])
    expect(frontmatterTags('  ')).toEqual([])
  })

  it('are renamed one at a time', () => {
    expect(renameTagIn('---\ntags: work home\n---\nText', 'work', 'job')).toBe('---\ntags: job home\n---\nText')
    expect(renameTagIn('---\ntags: "#work #home"\n---\n', 'home', 'house')).toBe('---\ntags: "#work #house"\n---\n')
    expect(renameTagIn('---\ntags: [garden party]\n---\n', 'garden', 'yard')).toBe('---\ntags: [garden party]\n---\n')
    expect(renameTagIn('---\ntags: workshop home\n---\n', 'work', 'job')).toBe('---\ntags: workshop home\n---\n')
  })
})

describe('frontmatter tags parted by spaces, for any tags (decision 328)', () => {
  const tag = fc.stringMatching(/^[a-z][a-z0-9_-]{0,8}$/)
  const gap = fc.constantFrom(' ', '  ', ', ', ',', ' , ')

  it('read back as the tags written', () => {
    fc.assert(
      fc.property(fc.array(tag, { minLength: 1, maxLength: 5 }), gap, (tags, between) => {
        expect(frontmatterTags(tags.join(between))).toEqual(tags)
      })
    )
  })
})
