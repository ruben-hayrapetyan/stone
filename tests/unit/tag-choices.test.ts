import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { newTagProblem, tagChoices, tagFromAnswer } from '../../src/renderer/src/lib/tag-choices'
import { parseNote } from '../../src/main/vault/parse'

describe('tagChoices', () => {
  it('offers the most used tag first, with how many notes carry it', () => {
    expect(tagChoices([{ tag: 'plants', count: 2 }, { tag: 'outside', count: 5 }])).toEqual([
      '#outside · 5 notes',
      '#plants · 2 notes'
    ])
  })

  it('orders tags used equally often by name', () => {
    expect(tagChoices([{ tag: 'b', count: 1 }, { tag: 'a', count: 1 }])).toEqual(['#a · 1 note', '#b · 1 note'])
  })

  it('offers nothing in a vault without tags', () => {
    expect(tagChoices([])).toEqual([])
  })
})

describe('tagFromAnswer', () => {
  it('takes the tag out of a chosen suggestion', () => {
    expect(tagFromAnswer('#outside · 5 notes')).toBe('outside')
  })

  it('takes a typed tag with or without its #', () => {
    expect(tagFromAnswer('plants')).toBe('plants')
    expect(tagFromAnswer('  #work/admin ')).toBe('work/admin')
  })

  it('gives nothing for a cancelled or empty answer', () => {
    expect(tagFromAnswer(null)).toBeNull()
    expect(tagFromAnswer('   ')).toBeNull()
    expect(tagFromAnswer('#')).toBeNull()
  })
})

describe('a tag’s new name (third audit, files-search 1)', () => {
  it('is taken as typed when it is a tag, with or without its #', () => {
    expect(newTagProblem('flora')).toBeNull()
    expect(newTagProblem(' #work/admin ')).toBeNull()
    expect(newTagProblem('y2026')).toBeNull()
    expect(newTagProblem('café-menu')).toBeNull()
  })

  it('is refused, saying why, when it holds a space: the rename took its first word', () => {
    expect(newTagProblem('my work')).toBe('A tag takes no spaces, as my-work.')
  })

  it('is refused when it is only digits, which no note reads as a tag (decision 364)', () => {
    expect(newTagProblem('2026')).toBe('A tag needs a letter: #2026 is read as a number, not a tag.')
    expect(newTagProblem('12/3')).toBe('A tag needs a letter: #12/3 is read as a number, not a tag.')
  })

  it('is refused when it holds what no tag holds, or nothing', () => {
    expect(newTagProblem('a!b')).toBe('A tag holds only letters, digits, “_”, “-” and “/”.')
    expect(newTagProblem('  ')).toBe('A tag needs a name.')
    expect(newTagProblem('#')).toBe('A tag needs a name.')
  })
})

describe('tagChoices and tagFromAnswer, for any tags', () => {
  const tagName = fc.stringMatching(/^[a-z0-9_/-]{1,12}$/)
  it('give back each tag from its own suggestion', () => {
    fc.assert(
      fc.property(fc.uniqueArray(fc.record({ tag: tagName, count: fc.nat(99) }), { selector: (t) => t.tag }), (tags) => {
        const chosen = tagChoices(tags).map(tagFromAnswer).sort()
        expect(chosen).toEqual(tags.map((t) => t.tag).sort())
      })
    )
  })
})

describe('a tag’s new name, for any text typed (third audit, files-search 1)', () => {
  const STAT = { mtimeMs: 0, birthtimeMs: 0, size: 0 }

  it('is taken exactly when a note written with it carries that tag', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 10, unit: 'grapheme' }), (typed) => {
        const name = typed.trim().replace(/^#/, '')
        const tags = parseNote('N.md', '/v/N.md', `Text #${name}\n`, STAT).meta.tags
        const carried = tags.some((tag) => tag.toLowerCase() === name.toLowerCase())
        expect(newTagProblem(typed) === null).toBe(carried)
      })
    )
  })
})
