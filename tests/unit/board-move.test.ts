/**
 * A card dragged between a board's columns, when the board groups by a list (third audit, canvas-views 1). A board
 * puts a note in a column for each value of its list, and a move wrote the column dropped on as the whole list:
 * `[design, research]` dragged from "design" to "ops" became `[ops]`, and "research" was gone.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { movedList } from '@shared/board-move'

describe('a list after its card moves between columns (third audit, canvas-views 1)', () => {
  it('swaps the value moved, where it stood, and keeps the rest', () => {
    expect(movedList(['design', 'research'], 'design', 'ops')).toEqual(['ops', 'research'])
    expect(movedList(['design', 'research'], 'research', 'ops')).toEqual(['design', 'ops'])
  })

  it('keeps one of a value the note already held', () => {
    expect(movedList(['design', 'research'], 'design', 'research')).toEqual(['research'])
  })

  it('takes only the value moved out, dropped on "No value"', () => {
    expect(movedList(['design', 'research'], 'design', '')).toEqual(['research'])
    expect(movedList(['design'], 'design', '')).toEqual([])
  })

  it('gives the column’s value to a note that had none', () => {
    expect(movedList([], '', 'ops')).toEqual(['ops'])
  })

  it('leaves the list as it was, dropped back on its own column', () => {
    expect(movedList(['design', 'research'], 'design', 'design')).toEqual(['design', 'research'])
  })
})

describe('a list after its card moves, for any list and any two columns', () => {
  const value = fc.constantFrom('a', 'b', 'c', 'd', 'e')

  it('holds the column dropped on, not the one left, every other value once, and nothing else', () => {
    fc.assert(
      fc.property(fc.uniqueArray(value, { maxLength: 4 }), fc.option(value, { nil: '' }), (values, to) => {
        fc.pre(values.length > 0)
        const from = values[0]
        const moved = movedList(values, from, to)
        expect(new Set(moved).size).toBe(moved.length)
        if (to) expect(moved).toContain(to)
        if (from !== to) expect(moved).not.toContain(from)
        for (const kept of values.slice(1)) expect(moved).toContain(kept)
        expect(moved.every((each) => values.includes(each) || each === to)).toBe(true)
      })
    )
  })
})
