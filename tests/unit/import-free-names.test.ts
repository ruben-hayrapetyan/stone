/**
 * The name each imported note is written under (PROGRESS.md decision 417). An import writes a note under its title,
 * or the title and ` 2` where the folder already holds that name, but planned each link to the title alone, so a
 * second Evernote notebook's links led to the first notebook's notes of the same titles. The names are now worked out
 * before any note is written, and the links planned to them.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { freeNames } from '../../src/main/import-paths'

describe('the name each imported note is written under (decision 417)', () => {
  it('is its own where the folder holds no note of it', () => {
    expect(freeNames(['Plan', 'Ideas'], ['Other'])).toEqual(['Plan', 'Ideas'])
  })

  it('has 2, 3 and on after it where the folder or a note before it has it, as a file is named', () => {
    expect(freeNames(['Ideas', 'Ideas', 'Plan'], ['Ideas', 'ideas 2'])).toEqual(['Ideas 3', 'Ideas 4', 'Plan'])
  })

  it('is told apart from another in any case, as a Mac’s disk tells them', () => {
    expect(freeNames(['Note', 'note'], [])).toEqual(['Note', 'note 2'])
  })
})

describe('the names imported notes are written under, for any names (decision 417)', () => {
  it('are each free, and each its own or its own and a number', () => {
    const name = fc.constantFrom('A', 'a', 'B', 'A 2', 'b 3')
    fc.assert(
      fc.property(fc.array(name, { maxLength: 6 }), fc.array(name, { maxLength: 4 }), (bases, taken) => {
        const names = freeNames(bases, taken)
        const folded = names.map((written) => written.toLowerCase())
        expect(new Set(folded).size).toBe(names.length)
        expect(folded.filter((written) => taken.some((other) => other.toLowerCase() === written))).toEqual([])
        names.forEach((written, index) => expect(written).toMatch(new RegExp(`^${bases[index]}(?: \\d+)?$`)))
      })
    )
  })
})
