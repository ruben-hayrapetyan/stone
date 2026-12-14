/**
 * Moving a group on a canvas carries the cards inside it, as Obsidian does, and cards moved together keep their
 * places beside each other (PROGRESS.md decision 326). Only the group's frame moved, so the cards a layout made in
 * Obsidian kept in it were left behind; and each moved card snapped to the grid on its own, so cards off the grid
 * shifted against each other by up to half a step.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { carried, movedTo, placesMoved } from '../../src/renderer/src/lib/canvas-groups'
import type { CanvasNode } from '../../src/shared/types'

const card = (id: string, x: number, y: number, width = 100, height = 60): CanvasNode =>
  ({ id, type: 'text', text: id, x, y, width, height }) as CanvasNode
const group = (id: string, x: number, y: number, width: number, height: number): CanvasNode =>
  ({ id, type: 'group', label: id, x, y, width, height }) as CanvasNode

const BOARD = [
  group('plan', 0, 0, 400, 300),
  card('inside', 40, 60),
  card('edge', 300, 240, 100, 60),
  card('across', 350, 100),
  card('away', 600, 0)
]

describe('the cards a move carries (decision 326)', () => {
  it('are those held and every card wholly inside a group held', () => {
    expect(carried(['plan'], BOARD)).toEqual(['plan', 'inside', 'edge'])
  })

  it('are only those held when no group is held', () => {
    expect(carried(['inside'], BOARD)).toEqual(['inside'])
    expect(carried(['away', 'across'], BOARD)).toEqual(['away', 'across'])
  })

  it('take each card once, and a group inside a group with what it holds', () => {
    expect(carried(['plan', 'inside'], BOARD)).toEqual(['plan', 'inside', 'edge'])
    const nested = [group('outer', 0, 0, 800, 600), group('inner', 100, 100, 300, 200), card('deep', 150, 150)]
    expect(carried(['outer'], nested)).toEqual(['outer', 'inner', 'deep'])
    expect(carried(['inner'], nested)).toEqual(['inner', 'deep'])
  })
})

describe('where a moved card goes (decision 326)', () => {
  it('is its place shifted as far as the held card moved, the held card landing on the grid', () => {
    expect(movedTo({ x: 0, y: 0 }, { x: 0, y: 0 }, 25, 0, 20)).toEqual({ x: 20, y: 0 })
    expect(movedTo({ x: 13, y: 27 }, { x: 0, y: 0 }, 25, 0, 20)).toEqual({ x: 33, y: 27 })
    expect(movedTo({ x: -345, y: 12 }, { x: 5, y: 5 }, 30, 0, 20)).toEqual({ x: -310, y: 7 })
  })
})

describe('whether a press on the cards moved them (third audit, canvas-views 6)', () => {
  const origins = new Map([['a', { x: 0, y: 0 }], ['b', { x: 40, y: 20 }]])

  it('is no when every card is where it started, as after a click, so the board is not written', () => {
    const after = [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 40, y: 20 }, { id: 'c', x: 9, y: 9 }]
    expect(placesMoved(origins, after)).toBe(false)
  })

  it('is yes when a card it carried stands elsewhere', () => {
    expect(placesMoved(origins, [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 60, y: 20 }])).toBe(true)
    expect(placesMoved(origins, [{ id: 'a', x: 0, y: 20 }])).toBe(true)
  })
})

describe('where moved cards go, for any places and any move (decision 326)', () => {
  const place = fc.record({ x: fc.integer({ min: -3000, max: 3000 }), y: fc.integer({ min: -3000, max: 3000 }) })
  const step = fc.integer({ min: -2000, max: 2000 })

  it('keeps each card where it was beside the held one, which lands on the grid', () => {
    fc.assert(
      fc.property(place, place, step, step, (other, lead, dx, dy) => {
        const led = movedTo(lead, lead, dx, dy, 20)
        const went = movedTo(other, lead, dx, dy, 20)
        expect([Math.abs(led.x % 20), Math.abs(led.y % 20)]).toEqual([0, 0])
        expect({ x: went.x - led.x, y: went.y - led.y }).toEqual({ x: other.x - lead.x, y: other.y - lead.y })
      })
    )
  })

  it('carries what lies wholly inside a held group and nothing that does not', () => {
    fc.assert(
      fc.property(fc.array(place, { maxLength: 8 }), (spots) => {
        const nodes = [group('g', 0, 0, 500, 400), ...spots.map((spot, i) => card(`c${i}`, spot.x, spot.y))]
        const fits = (at: { x: number; y: number }): boolean =>
          at.x >= 0 && at.y >= 0 && at.x + 100 <= 500 && at.y + 60 <= 400
        const inside = spots.flatMap((spot, i) => (fits(spot) ? [`c${i}`] : []))
        expect(carried(['g'], nodes)).toEqual(['g', ...inside])
      })
    )
  })
})
