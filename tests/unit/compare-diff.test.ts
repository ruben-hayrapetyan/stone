import fc from 'fast-check'
import { Chunk, getChunks, unifiedMergeView } from '@codemirror/merge'
import { EditorState, Text } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { lineDiff } from '../../src/shared/line-changes'
import { lineAlignedChanges } from '../../src/renderer/src/editor/compare-diff'

const chunksOf = (a: string, b: string): readonly Chunk[] =>
  Chunk.build(Text.of(a.split('\n')), Text.of(b.split('\n')), { override: lineAlignedChanges })

/** Builds `b` from `a` and the changes, which holds only when every stretch between them is the same in both. */
function apply(a: string, b: string): string {
  let out = ''
  let at = 0
  for (const change of lineAlignedChanges(a, b)) {
    out += a.slice(at, change.fromA) + b.slice(change.fromB, change.toB)
    at = change.toA
  }
  return out + a.slice(at)
}

describe('the comparison’s changes, as the gutter counts them (decision 174)', () => {
  it('counts the changes the gutter marks where blank lines match', () => {
    expect(chunksOf('alpha beta\ngamma\n', '\n')).toHaveLength(lineDiff('alpha beta\ngamma\n', '\n').length)
    expect(chunksOf('gamma!\nbeta\ngamma!\n', 'beta\ndelta\ngamma\nbeta\n')).toHaveLength(2)
  })

  it('marks the words that changed inside a line, not the whole line', () => {
    const changes = lineAlignedChanges('one two\n', 'one three\n')
    expect(changes.length).toBeGreaterThan(0)
    for (const change of changes) {
      expect(change.fromA).toBeGreaterThanOrEqual(4)
      expect(change.toA).toBeLessThanOrEqual(7)
    }
  })

  it('takes in the newline before lines added or removed at the very end', () => {
    expect(apply('x', 'x\ny')).toBe('x\ny')
    expect(apply('x\ny', 'x')).toBe('x')
    expect(apply('', '\ny')).toBe('\ny')
  })

  it('has nothing to say of two texts the same', () => {
    expect(lineAlignedChanges('same\n', 'same\n')).toEqual([])
  })
})

describe('lineAlignedChanges, for any two texts', () => {
  const line = fc.constantFrom('alpha', 'beta', 'gamma', 'alpha beta', '', 'gamma!')
  const text = fc.array(line, { maxLength: 7 }).map((lines) => lines.join('\n'))

  it('turns the one into the other', () => {
    fc.assert(
      fc.property(text, text, (a, b) => {
        expect(apply(a, b)).toBe(b)
      }),
      { numRuns: 2000 }
    )
  })

  it('never shows more changes than the gutter marks, joining only ones a line or so apart for reading', () => {
    fc.assert(
      fc.property(text, text, (a, b) => {
        const shown = chunksOf(`${a}\n`, `${b}\n`).length
        const marked = lineDiff(`${a}\n`, `${b}\n`).length
        expect(shown).toBeLessThanOrEqual(marked)
        expect(shown === 0).toBe(marked === 0)
      }),
      { numRuns: 2000 }
    )
  })

  it('shows as one two changes the gutter marks apart when only a blank line is between them', () => {
    expect(lineDiff('x\n\ny\n', 'X\n\nY\n')).toHaveLength(2)
    expect(chunksOf('x\n\ny\n', 'X\n\nY\n')).toHaveLength(1)
    expect(chunksOf('x\nK\ny\n', 'X\nK\nY\n')).toHaveLength(2)
  })

  it('keeps to the same changes while the note is edited during a comparison as it would find afresh', () => {
    const edit = fc.record({ at: fc.nat(), lines: fc.array(line, { maxLength: 2 }), drop: fc.nat({ max: 2 }) })
    fc.assert(
      fc.property(text, text, edit, (a, b, { at, lines, drop }) => {
        const original = `${a}\n`
        let state = EditorState.create({ doc: `${b}\n`, extensions: unifiedMergeView({ original, diffConfig: { override: lineAlignedChanges } }) })
        const docLines = state.doc.lines
        const from = state.doc.line((at % docLines) + 1).from
        const to = state.doc.line(Math.min(docLines, (at % docLines) + 1 + drop)).from
        state = state.update({ changes: { from, to, insert: lines.map((l) => `${l}\n`).join('') } }).state
        const shown = (getChunks(state)?.chunks ?? []).map((c) => [c.fromA, c.toA, c.fromB, c.toB])
        const fresh = chunksOf(original, state.doc.toString()).map((c) => [c.fromA, c.toA, c.fromB, c.toB])
        expect(shown).toEqual(fresh)
      }),
      { numRuns: 1000 }
    )
  })
})
