/**
 * A link finds a heading by its slug too, `#meeting-with-john` as GitHub and VS Code write a link to "Meeting with
 * John" (PROGRESS.md decision 367, answering the open question). Such a link opened the note at its top.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { headingIndex, headingSlugs, sliceSection } from '../../src/shared/sections'

describe('a heading’s slug (decision 367)', () => {
  it('is its words in lower case, a space a dash, and other marks dropped', () => {
    expect(headingSlugs(['Meeting with John', 'Q&A, part 2', '**Launch** plan', 'my_var', 'Café au lait'])).toEqual([
      'meeting-with-john', 'qa-part-2', 'launch-plan', 'my_var', 'café-au-lait'
    ])
  })

  it('numbers a repeat, as GitHub does, so a link can name the second', () => {
    expect(headingSlugs(['Notes', 'Notes', 'Notes-1', 'Notes'])).toEqual(['notes', 'notes-1', 'notes-1-1', 'notes-2'])
  })
})

describe('the heading a link names (decision 367)', () => {
  it('is the one it names by its words, or else by its slug', () => {
    expect(headingIndex(['Intro', 'Meeting with John'], 'meeting-with-john')).toBe(1)
    expect(headingIndex(['Intro', 'Meeting with John'], 'Meeting with John')).toBe(1)
    expect(headingIndex(['Notes', 'Notes'], 'notes-1')).toBe(1)
  })

  it('is one it names by its words before one it names by its slug', () => {
    expect(headingIndex(['A b', 'a-b'], 'a-b')).toBe(1)
  })

  it('is none when nothing answers, and an empty name is no slug', () => {
    expect(headingIndex(['Intro'], 'outro')).toBe(-1)
    expect(headingIndex(['!!!'], ' ')).toBe(-1)
  })

  it('gives a section for an embed or a preview', () => {
    const note = '# Plan\n\n## Meeting with John\n\nNotes.\n\n## Other\n'
    expect(sliceSection(note, 'meeting-with-john', null)).toBe('## Meeting with John\n\nNotes.')
    expect(sliceSection(note, 'plan#meeting-with-john', null)).toBe('## Meeting with John\n\nNotes.')
  })
})

describe('the heading a slug names, for any headings (decision 367)', () => {
  const word = fc.stringMatching(/^[a-zA-Z0-9]{1,4}$/)
  const heading = fc.array(word, { minLength: 1, maxLength: 3 }).map((words) => words.join(' '))

  it('is the heading the slug was made from', () => {
    fc.assert(
      fc.property(fc.array(heading, { minLength: 1, maxLength: 6 }), fc.nat(), (texts, pick) => {
        const at = pick % texts.length
        expect(headingIndex(texts, headingSlugs(texts)[at])).toBe(at)
      })
    )
  })
})
