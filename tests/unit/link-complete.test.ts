import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  insideOpenLink,
  linkInsertion,
  linkSectionTyped,
  sectionOptions
} from '../../src/renderer/src/lib/link-complete'

describe('linkInsertion', () => {
  it('uses the brackets typing [[ already closed, and puts the caret after them', () => {
    expect(linkInsertion('Long note', ']] and more')).toEqual({ insert: 'Long note', caret: 11 })
  })

  it('closes a link that has no closing brackets yet', () => {
    expect(linkInsertion('Long note', '')).toEqual({ insert: 'Long note]]', caret: 11 })
    expect(linkInsertion('Long note', ' after')).toEqual({ insert: 'Long note]]', caret: 11 })
  })

  it('adds the one bracket missing from a half-closed link', () => {
    expect(linkInsertion('Long note', '] after')).toEqual({ insert: 'Long note]', caret: 11 })
  })
})

describe('linkInsertion, for any name and text after', () => {
  it('always leaves the link closed with the caret straight after the brackets', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[A-Za-z0-9 ]{1,15}$/), fc.stringMatching(/^[\] a-z]{0,6}$/), (label, after) => {
        const { insert, caret } = linkInsertion(label, after)
        const result = `[[${insert}${after}`
        expect(result.startsWith(`[[${label}]]`)).toBe(true)
        expect(caret).toBe(label.length + 2)
      })
    )
  })
})

describe('linkSectionTyped (third audit, editor 14)', () => {
  it('reads a heading being typed after the note’s name and `#`, and where it starts', () => {
    expect(linkSectionTyped('Target#')).toEqual({ name: 'Target', kind: 'heading', at: 7 })
    expect(linkSectionTyped('Target#Sec')).toEqual({ name: 'Target', kind: 'heading', at: 7 })
    expect(linkSectionTyped('Folder/Target note#Sec')).toEqual({ name: 'Folder/Target note', kind: 'heading', at: 19 })
  })

  it('reads a block being typed after `#^`', () => {
    expect(linkSectionTyped('Target#^')).toEqual({ name: 'Target', kind: 'block', at: 8 })
    expect(linkSectionTyped('Target#^ab-1')).toEqual({ name: 'Target', kind: 'block', at: 8 })
  })

  it('reads a heading of this note when no name is written', () => {
    expect(linkSectionTyped('#Intro')).toEqual({ name: '', kind: 'heading', at: 1 })
    expect(linkSectionTyped('#^')).toEqual({ name: '', kind: 'block', at: 2 })
  })

  it('reads nothing while the name is typed, or once an alias is', () => {
    expect(linkSectionTyped('Target')).toBeNull()
    expect(linkSectionTyped('Target#Sec|shown')).toBeNull()
    expect(linkSectionTyped('Target|a#b')).toBeNull()
  })
})

describe('sectionOptions (third audit, editor 14)', () => {
  const note = {
    headings: [
      { level: 1, text: 'Target', line: 0 },
      { level: 2, text: 'Section one', line: 2 }
    ],
    blocks: [{ id: 'ab-1', line: 4, text: 'A paragraph worth pointing at.' }]
  }

  it('offers a note’s headings, writing each as it reads', () => {
    expect(sectionOptions(note, 'heading')).toEqual([
      { label: 'Target', detail: 'H1', insert: 'Target' },
      { label: 'Section one', detail: 'H2', insert: 'Section one' }
    ])
  })

  it('offers its blocks by id, with their words beside them', () => {
    expect(sectionOptions(note, 'block')).toEqual([
      { label: 'ab-1', detail: 'A paragraph worth pointing at.', insert: 'ab-1' }
    ])
  })

  it('cuts a long block’s words to a line', () => {
    const long = { headings: [], blocks: [{ id: 'x', line: 0, text: 'word '.repeat(30).trim() }] }
    const [option] = sectionOptions(long, 'block')
    expect(option.detail.length).toBeLessThanOrEqual(61)
    expect(option.detail.endsWith('…')).toBe(true)
  })
})

describe('insideOpenLink (third audit, editor 14)', () => {
  it('is true while a `[[link` is open before the caret, so `#` in it is no tag', () => {
    expect(insideOpenLink('See [[Target#')).toBe(true)
    expect(insideOpenLink('See [[Target]] and #')).toBe(false)
    expect(insideOpenLink('See #')).toBe(false)
  })
})
