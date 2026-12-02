import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { selectLines } from '../../src/renderer/src/lib/line-select'

const TEXT = 'alpha\nbeta\ngamma\n'
const pick = (from: number, to: number): string => {
  const [a, b] = selectLines(TEXT, from, to)
  return TEXT.slice(a, b)
}

describe('selectLines', () => {
  it('selects the caret’s line with its line break', () => {
    expect(pick(2, 2)).toBe('alpha\n')
    expect(pick(8, 8)).toBe('beta\n')
  })

  it('takes in the next line when the selection is already whole lines, as pressing Mod+L again does in VS Code', () => {
    expect(pick(0, 6)).toBe('alpha\nbeta\n')
    expect(pick(0, 11)).toBe('alpha\nbeta\ngamma\n')
  })

  it('stops at the end of the text', () => {
    expect(pick(0, TEXT.length)).toBe(TEXT)
    expect(selectLines('last', 1, 1)).toEqual([0, 4])
    expect(selectLines('last', 0, 4)).toEqual([0, 4])
  })

  it('widens a selection that ends mid-line to the whole of the lines it touches', () => {
    expect(pick(2, 8)).toBe('alpha\nbeta\n')
    expect(pick(7, 7)).toBe('beta\n')
  })

  it('selects an empty line', () => {
    expect(selectLines('a\n\nb', 2, 2)).toEqual([2, 3])
  })

  it('selects an empty first line from a caret at the very start', () => {
    expect(selectLines('\nb', 0, 0)).toEqual([0, 1])
  })
})

describe('selectLines, for any text and selection', () => {
  const text = fc.stringMatching(/^[ab\n]{0,30}$/)
  const withRange = text.chain((t) =>
    fc.tuple(fc.constant(t), fc.nat(t.length), fc.nat(t.length)).map(([s, x, y]) => [s, Math.min(x, y), Math.max(x, y)] as const)
  )

  it('covers what was selected, starting at a line start and ending after a line break or at the end', () => {
    fc.assert(
      fc.property(withRange, ([t, from, to]) => {
        const [a, b] = selectLines(t, from, to)
        expect(a).toBeLessThanOrEqual(from)
        expect(b).toBeGreaterThanOrEqual(to)
        expect(a === 0 || t[a - 1] === '\n').toBe(true)
        expect(b === t.length || t[b - 1] === '\n').toBe(true)
      })
    )
  })

  it('keeps growing when pressed again, until it reaches the end', () => {
    fc.assert(
      fc.property(withRange, ([t, from, to]) => {
        const once = selectLines(t, from, to)
        const twice = selectLines(t, once[0], once[1])
        expect(twice[0]).toBe(once[0])
        if (once[1] < t.length) expect(twice[1]).toBeGreaterThan(once[1])
        else expect(twice[1]).toBe(t.length)
      })
    )
  })
})
