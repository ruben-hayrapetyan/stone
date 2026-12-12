/**
 * The inline pass leaves alone what a block drawn in place covers, and nothing more (PROGRESS.md decision 297). It
 * skipped every node that began on such a block's line, and the whole note begins on line 1, so a note that opened
 * with a table, math or a contents block showed all its markdown raw.
 */
import { Text } from '@codemirror/state'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { onlyClaimed } from '../../src/renderer/src/editor/claimed-lines'

const NOTE = Text.of(['| a | b |', '|---|---|', '| 1 | 2 |', '', 'Intro **strong**.', '', '$$', 'x', '$$'])
const claimed = new Set([1, 2, 3, 7, 8, 9])
const lines = (first: number, last: number): [number, number] => [NOTE.line(first).from, NOTE.line(last).to]

describe('onlyClaimed (decision 297)', () => {
  it('is true for what lies on blocks’ lines alone: a table, or math', () => {
    expect(onlyClaimed(NOTE, claimed, ...lines(1, 3))).toBe(true)
    expect(onlyClaimed(NOTE, claimed, ...lines(7, 9))).toBe(true)
    expect(onlyClaimed(NOTE, claimed, NOTE.line(2).from + 1, NOTE.line(2).from + 3)).toBe(true)
  })

  it('is false for the whole note when it begins with a block, and when it begins and ends with one', () => {
    expect(onlyClaimed(NOTE, claimed, 0, NOTE.length)).toBe(false)
    expect(onlyClaimed(NOTE, new Set([1, 2, 3]), 0, NOTE.length)).toBe(false)
  })

  it('is false for what begins on a block’s line and runs past it, and for anything with no block at all', () => {
    expect(onlyClaimed(NOTE, claimed, ...lines(3, 5))).toBe(false)
    expect(onlyClaimed(NOTE, claimed, ...lines(5, 5))).toBe(false)
    expect(onlyClaimed(NOTE, new Set(), 0, 0)).toBe(false)
  })
})

describe('onlyClaimed, for any note and claimed lines', () => {
  it('is true exactly when every line the range touches is claimed', () => {
    fc.assert(
      fc.property(
        fc.array(fc.string({ unit: fc.constantFrom('a', '|', '$'), maxLength: 4 }), { minLength: 1, maxLength: 12 }),
        fc.array(fc.integer({ min: 1, max: 12 })),
        fc.nat(),
        fc.nat(),
        (rows, picked, a, b) => {
          const doc = Text.of(rows)
          const [from, to] = [a % (doc.length + 1), b % (doc.length + 1)].sort((x, y) => x - y)
          const marked = new Set(picked.filter((n) => n <= doc.lines))
          const touched = Array.from({ length: doc.lineAt(to).number - doc.lineAt(from).number + 1 }, (_, i) => doc.lineAt(from).number + i)
          expect(onlyClaimed(doc, marked, from, to)).toBe(touched.every((n) => marked.has(n)))
        }
      )
    )
  })
})
