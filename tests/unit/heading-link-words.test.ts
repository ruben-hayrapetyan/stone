/**
 * A link names a heading by its words, as the Outline shows them: `[[Meetings#Meeting with John]]` finds
 * `## Meeting with [[John]]` (PROGRESS.md decision 304). Links compared a heading with its links and escapes still
 * written out, so a link written as the Outline reads was reported missing and opened the note at its top.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'
import { noteProblems, problemLookup } from '../../src/shared/problems'
import { headingKey, sliceSection } from '../../src/shared/sections'

const stat = { mtimeMs: 0, birthtimeMs: 0, size: 0 }
const NOTE = '# Meetings\n\n## Meeting with [[John]]\n\nNotes.\n\n## See [the plan](Plan.md)\n\nLinked.\n\n## Call with [[Ann|Annie]]\n\nCalled.\n'
const lookup = problemLookup([parseNote('Meetings.md', '/v/Meetings.md', NOTE, stat).meta], [])

describe('a link to a heading (decision 304)', () => {
  it('names a heading that holds a link by the link’s words', () => {
    expect(sliceSection(NOTE, 'Meeting with John', null)).toBe('## Meeting with [[John]]\n\nNotes.')
    expect(sliceSection(NOTE, 'See the plan', null)).toBe('## See [the plan](Plan.md)\n\nLinked.')
    expect(sliceSection(NOTE, 'Call with Annie', null)).toBe('## Call with [[Ann|Annie]]\n\nCalled.')
  })

  it('is no problem when it names the heading so', () => {
    expect(noteProblems('[[Meetings#Meeting with John]] [[Meetings#See the plan]] [[Meetings#Call with Annie]]', lookup)).toEqual([])
    expect(noteProblems('[[Meetings#Meeting with Jane]]', lookup).map((problem) => problem.code)).toEqual(['missing-heading'])
  })

  it('compares as before: marks, a block id and case aside, and an escape as its mark', () => {
    expect(headingKey('The **plan** ^plan')).toBe('the plan')
    expect(headingKey('A \\[draft\\]')).toBe('a [draft]')
  })
})

describe('a link to a heading, for any words and note name (decision 304)', () => {
  const words = fc.stringMatching(/^[a-z][a-z ]{0,8}[a-z]$/)

  it('finds a heading that ends in a wikilink by its words', () => {
    fc.assert(
      fc.property(words, fc.stringMatching(/^[A-Z][a-z]{0,6}$/), (start, name) => {
        expect(headingKey(`${start} [[${name}]]`)).toBe(headingKey(`${start} ${name}`))
      })
    )
  })
})
