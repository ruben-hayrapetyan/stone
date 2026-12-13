/**
 * A table cell's editor starts with the value as the cell shows it (PROGRESS.md decision 424). It started with what
 * String() gives, and YAML reads `due: 2026-12-20` as a date: a date cell's field opened empty, since a date field
 * can't show "Sun Dec 20 2026 …", and clicking away wrote that text into the note, the day before on a clock behind
 * UTC. A mapping's cell wrote "[object Object]" in place of the mapping.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { cellDraft } from '../../src/shared/properties'

describe("a table cell's editor (decision 424)", () => {
  it('starts with a date as its day', () => {
    expect(cellDraft(new Date('2026-12-20'))).toBe('2026-12-20')
    expect(cellDraft([new Date('2026-01-05'), new Date('2026-02-01')])).toBe('2026-01-05, 2026-02-01')
  })

  it('starts with a mapping as its data', () => {
    expect(cellDraft({ city: 'Oslo' })).toBe('{"city":"Oslo"}')
  })

  it("starts with a list's items, its blank ones left out", () => {
    expect(cellDraft(['work', null, 'q4', ''])).toBe('work, q4')
  })

  it('starts with words, numbers and ticks as before, and empty for no value', () => {
    expect([cellDraft('active'), cellDraft(1200), cellDraft(300.5), cellDraft(true), cellDraft(false)]).toEqual([
      'active',
      '1200',
      '300.5',
      'true',
      'false'
    ])
    expect([cellDraft(null), cellDraft(undefined), cellDraft('')]).toEqual(['', '', ''])
  })
})

describe("a table cell's editor, for any day (decision 424)", () => {
  it('starts with that day, as a date field takes it', () => {
    fc.assert(
      fc.property(fc.date({ min: new Date('1900-01-01'), max: new Date('2999-12-31'), noInvalidDate: true }), (day) => {
        const iso = day.toISOString().slice(0, 10)
        expect(cellDraft(new Date(iso))).toBe(iso)
      })
    )
  })
})
