import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { overviewMarks } from '../../src/renderer/src/lib/overview'

describe('overviewMarks', () => {
  it('places each mark at its share of the page, on the track', () => {
    expect(overviewMarks([{ kind: 'heading', top: 500 }], 1000, 200)).toEqual([{ kind: 'heading', at: 100 }])
  })

  it('keeps marks on the track at both ends', () => {
    expect(overviewMarks([{ kind: 'hit', top: -10 }, { kind: 'hit', top: 5000 }], 1000, 200)).toEqual([
      { kind: 'hit', at: 0 },
      { kind: 'hit', at: 198 }
    ])
  })

  it('draws marks of one kind that would overlap once', () => {
    const marks = overviewMarks(
      [{ kind: 'hit', top: 100 }, { kind: 'hit', top: 101 }, { kind: 'heading', top: 101 }, { kind: 'hit', top: 600 }],
      1000,
      200
    )
    expect(marks).toEqual([
      { kind: 'hit', at: 20 },
      { kind: 'heading', at: 20.2 },
      { kind: 'hit', at: 120 }
    ])
  })

  it('keeps what else each item carries', () => {
    expect(overviewMarks([{ kind: 'heading', top: 0, line: 7 }], 100, 100)).toEqual([{ kind: 'heading', line: 7, at: 0 }])
  })

  it('draws nothing for a page with no height', () => {
    expect(overviewMarks([{ kind: 'hit', top: 0 }], 0, 200)).toEqual([])
  })
})

describe('overviewMarks, for any marks', () => {
  it('keeps every mark on the track, in order, and never two of a kind closer than the gap', () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({ kind: fc.constantFrom('hit', 'heading', 'caret'), top: fc.integer({ min: -100, max: 5000 }) }), { maxLength: 40 }),
        fc.integer({ min: 1, max: 5000 }),
        fc.integer({ min: 10, max: 900 }),
        (items, height, track) => {
          const marks = overviewMarks(items, height, track)
          const last = new Map<string, number>()
          let previous = -Infinity
          for (const mark of marks) {
            expect(mark.at).toBeGreaterThanOrEqual(0)
            expect(mark.at).toBeLessThanOrEqual(track - 2)
            expect(mark.at).toBeGreaterThanOrEqual(previous)
            previous = mark.at
            if (last.has(mark.kind)) expect(mark.at - last.get(mark.kind)!).toBeGreaterThanOrEqual(2)
            last.set(mark.kind, mark.at)
          }
        }
      )
    )
  })
})
