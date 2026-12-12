/**
 * A canvas arrow's label is drawn halfway along it, as Obsidian draws it (PROGRESS.md decision 318). The label was
 * read with the arrow and never shown, so "yes" and "no" vanished from a flowchart. The arrow's curve moved here
 * from the canvas view unchanged.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { anchor, bestSides, edgeCurve, edgeMiddle, edgePath } from '../../src/renderer/src/lib/canvas-edges'
import type { CanvasNode } from '../../src/shared/types'

const card = (x: number, y: number, width = 100, height = 50): CanvasNode =>
  ({ id: `${x},${y}`, type: 'text', text: '', x, y, width, height }) as CanvasNode

describe('where a canvas arrow runs', () => {
  it('meets a card at the middle of a side', () => {
    const one = card(0, 0)
    expect(['top', 'right', 'bottom', 'left'].map((side) => anchor(one, side as 'top'))).toEqual([
      { x: 50, y: 0 },
      { x: 100, y: 25 },
      { x: 50, y: 50 },
      { x: 0, y: 25 }
    ])
  })

  it('leaves and meets by the sides that face each other', () => {
    expect(bestSides(card(0, 0), card(300, 0))).toEqual({ from: 'right', to: 'left' })
    expect(bestSides(card(300, 0), card(0, 0))).toEqual({ from: 'left', to: 'right' })
    expect(bestSides(card(0, 0), card(0, 300))).toEqual({ from: 'bottom', to: 'top' })
    expect(bestSides(card(0, 300), card(0, 0))).toEqual({ from: 'top', to: 'bottom' })
  })

  it('curves out of each side and into the other', () => {
    expect(edgePath({ x: 0, y: 0 }, { x: 200, y: 0 }, 'right', 'left')).toBe('M 0 0 C 80 0, 120 0, 200 0')
    expect(edgeCurve({ x: 0, y: 0 }, { x: 0, y: 10 }, 'top', 'bottom')).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: -40 },
      { x: 0, y: 50 },
      { x: 0, y: 10 }
    ])
  })
})

describe('the place of a canvas arrow’s label (decision 318)', () => {
  it('is halfway along the curve', () => {
    expect(edgeMiddle({ x: 0, y: 0 }, { x: 200, y: 0 }, 'right', 'left')).toEqual({ x: 100, y: 0 })
    expect(edgeMiddle({ x: 0, y: 0 }, { x: 0, y: 300 }, 'bottom', 'top')).toEqual({ x: 0, y: 150 })
    expect(edgeMiddle({ x: 0, y: 0 }, { x: 200, y: 100 }, 'right', 'left')).toEqual({ x: 100, y: 50 })
  })
})

describe('the place of a canvas arrow’s label, for any two cards (decision 318)', () => {
  const place = fc.record({ x: fc.integer({ min: -2000, max: 2000 }), y: fc.integer({ min: -2000, max: 2000 }) })
  const side = fc.constantFrom('top', 'right', 'bottom', 'left') as fc.Arbitrary<'top'>

  it('lies within the curve’s points', () => {
    fc.assert(
      fc.property(place, place, side, side, (from, to, fromSide, toSide) => {
        const points = edgeCurve(from, to, fromSide, toSide)
        const middle = edgeMiddle(from, to, fromSide, toSide)
        expect(middle.x).toBeGreaterThanOrEqual(Math.min(...points.map((p) => p.x)) - 1e-9)
        expect(middle.x).toBeLessThanOrEqual(Math.max(...points.map((p) => p.x)) + 1e-9)
        expect(middle.y).toBeGreaterThanOrEqual(Math.min(...points.map((p) => p.y)) - 1e-9)
        expect(middle.y).toBeLessThanOrEqual(Math.max(...points.map((p) => p.y)) + 1e-9)
      })
    )
  })

  it('is as far along from each end', () => {
    fc.assert(
      fc.property(place, place, side, side, (from, to, fromSide, toSide) => {
        const there = edgeMiddle(from, to, fromSide, toSide)
        const back = edgeMiddle(to, from, toSide, fromSide)
        expect(back.x).toBeCloseTo(there.x, 6)
        expect(back.y).toBeCloseTo(there.y, 6)
      })
    )
  })
})
