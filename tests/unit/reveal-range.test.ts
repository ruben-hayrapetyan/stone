import fc from 'fast-check'
import { Text } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { revealRange } from '../../src/renderer/src/lib/reveal-range'

const doc = Text.of(['# Spec', '', 'Spec body with section 15 in it.', 'Last line.'])
const slice = (range: { anchor: number; head: number }): string => doc.sliceString(range.anchor, range.head)

describe('revealRange', () => {
  it('selects the text a search matched on its line', () => {
    expect(slice(revealRange(doc, 2, { from: 15, to: 25 }))).toBe('section 15')
  })

  it('puts the caret at the start of the line when nothing was matched', () => {
    expect(revealRange(doc, 3)).toEqual({ anchor: doc.line(4).from, head: doc.line(4).from })
    expect(revealRange(doc, 3, null)).toEqual({ anchor: doc.line(4).from, head: doc.line(4).from })
  })

  it('keeps a match that runs past its line inside the line, as the note may have changed since the search', () => {
    expect(slice(revealRange(doc, 3, { from: 5, to: 99 }))).toBe('line.')
  })

  it('reads a match given back to front from its start', () => {
    expect(slice(revealRange(doc, 2, { from: 25, to: 15 }))).toBe('section 15')
  })

  it('lands on the last line for a line past the end, and the first for one before it', () => {
    expect(revealRange(doc, 40)).toEqual({ anchor: doc.line(4).from, head: doc.line(4).from })
    expect(revealRange(doc, -3)).toEqual({ anchor: 0, head: 0 })
  })
})

describe('revealRange, for any line and match', () => {
  it('stays inside the line it lands on, start first', () => {
    fc.assert(
      fc.property(fc.integer({ min: -5, max: 10 }), fc.integer({ min: -5, max: 60 }), fc.integer({ min: -5, max: 60 }), (line, from, to) => {
        const range = revealRange(doc, line, { from, to })
        const landed = doc.line(Math.min(Math.max(line + 1, 1), doc.lines))
        expect(range.anchor).toBeLessThanOrEqual(range.head)
        expect(range.anchor).toBeGreaterThanOrEqual(landed.from)
        expect(range.head).toBeLessThanOrEqual(landed.to)
      })
    )
  })
})
