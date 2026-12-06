import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { tagChoices, tagFromAnswer } from '../../src/renderer/src/lib/tag-choices'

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
