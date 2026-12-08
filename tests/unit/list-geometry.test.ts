import fc from 'fast-check'
import { EditorSelection, Text } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { listGeometry, revealedPrefixes } from '../../src/renderer/src/editor/bullets'

/**
 * How deeply each list item is nested, for the lines on screen. A list's depth
 * comes from the items above it, so the whole note was read for every
 * keystroke; a span is now read from the last line that starts at the margin
 * above it, where any list there starts again (PROGRESS.md decision 128).
 */

const doc = (...lines: string[]): Text => Text.of(lines)
const depths = (geometry: Map<number, { depth: number }>): Array<[number, number]> =>
  [...geometry].map(([line, item]) => [line, item.depth])

/** A note that counts the lines read from it. */
function counted(text: Text): { doc: Text; reads: () => number } {
  let reads = 0
  const proxy = new Proxy(text, {
    get(target, key) {
      if (key === 'line') return (n: number) => (reads++, target.line(n))
      if (key === 'iterLines' || key === 'iter' || key === 'toString' || key === 'sliceString') {
        return (...args: unknown[]) => {
          reads += target.lines
          return (target[key] as (...a: unknown[]) => unknown).apply(target, args)
        }
      }
      const value = Reflect.get(target, key, target)
      return typeof value === 'function' ? value.bind(target) : value
    }
  })
  return { doc: proxy, reads: () => reads }
}

describe('listGeometry', () => {
  it('nests by what the item above used, whatever the number of spaces', () => {
    const geometry = listGeometry(doc('- a', '   - b', '      - c', '   - d', '- e'), 2)
    expect(depths(geometry)).toEqual([
      [1, 0],
      [2, 1],
      [3, 2],
      [4, 1],
      [5, 0]
    ])
  })

  it('reads the marker, an ordered item and a task', () => {
    const geometry = listGeometry(doc('1. one', '- [x] done', '* star'), 2)
    expect(geometry.get(1)).toEqual({ depth: 0, prefix: 3, marker: '1.', ordered: true, task: false })
    expect(geometry.get(2)).toMatchObject({ marker: '-', ordered: false, task: true, prefix: 6 })
    expect(geometry.get(3)).toMatchObject({ marker: '*', task: false })
  })

  it('keeps a list open over a blank line and a paragraph indented under an item', () => {
    expect(depths(listGeometry(doc('- a', '', '  more of a', '  - b'), 2))).toEqual([
      [1, 0],
      [4, 1]
    ])
  })

  it('ends a list at a line at the margin, so the next item starts again', () => {
    expect(depths(listGeometry(doc('- a', '  - b', 'prose', '  - c'), 2))).toEqual([
      [1, 0],
      [2, 1],
      [4, 0]
    ])
  })

  it('reads a line it is told is code as text, not as an item', () => {
    const geometry = listGeometry(doc('- a', '- flag', 'b'), 2, (n) => n === 2)
    expect([...geometry.keys()]).toEqual([1])
  })

  it('counts a tab as reaching the next tab stop', () => {
    expect(depths(listGeometry(doc('- a', '\t- b'), 4))).toEqual([
      [1, 0],
      [2, 1]
    ])
  })
})

describe('listGeometry over a span', () => {
  it('gives the depths of the lines asked about, from items far above them', () => {
    const lines = ['- top', ...Array.from({ length: 50 }, (_, i) => `  - child ${i}`)]
    const geometry = listGeometry(doc(...lines), 2, undefined, { from: 40, to: 42 })
    expect(depths(geometry)).toEqual([
      [40, 1],
      [41, 1],
      [42, 1]
    ])
  })

  it('reads from the last line at the margin above the span, not from the top', () => {
    const lines = Array.from({ length: 3000 }, (_, i) => (i % 10 === 0 ? `Paragraph ${i}` : `  - item ${i}`))
    const note = counted(Text.of(lines))
    const geometry = listGeometry(note.doc, 2, undefined, { from: 2905, to: 2908 })
    expect([...geometry.keys()]).toEqual([2905, 2906, 2907, 2908])
    expect(note.reads()).toBeLessThanOrEqual(15)
  })
})

describe('listGeometry over a span, for any note', () => {
  const line = fc.constantFrom('- a', '  - b', '    - c', '\t- t', '1. one', '   2) two', '- [ ] task', 'prose', '  indented prose', '', '```', '#  heading', ' - odd')
  const note = fc.array(line, { minLength: 1, maxLength: 40 }).map((lines) => Text.of(lines))

  it('agrees with the whole note’s geometry on every line of the span', () => {
    fc.assert(
      fc.property(note, fc.nat(), fc.nat(), fc.constantFrom(2, 4), fc.integer(), (text, a, b, unit, seed) => {
        const from = 1 + (a % text.lines)
        const to = from + (b % (text.lines - from + 1))
        const isCode = (n: number): boolean => ((n * 7919) ^ seed) % 5 === 0
        const whole = listGeometry(text, unit, isCode)
        const expected = new Map([...whole].filter(([n]) => n >= from && n <= to))
        expect(listGeometry(text, unit, isCode, { from, to })).toEqual(expected)
      }),
      { numRuns: 500 }
    )
  })
})

describe('revealedPrefixes', () => {
  const text = doc('- one', '  - two', 'prose')
  const geometry = listGeometry(text, 2)

  it('shows the marker of an item the caret is inside', () => {
    expect([...revealedPrefixes(EditorSelection.create([EditorSelection.cursor(1)]), text, geometry)]).toEqual([1])
  })

  it('keeps the marker hidden with the caret at the start of the item’s text', () => {
    expect(revealedPrefixes(EditorSelection.create([EditorSelection.cursor(2)]), text, geometry).size).toBe(0)
  })

  it('shows every item a selection reaches into, and no line that is not an item', () => {
    const selection = EditorSelection.create([EditorSelection.range(0, text.length)])
    expect([...revealedPrefixes(selection, text, geometry)]).toEqual([1, 2])
  })
})
