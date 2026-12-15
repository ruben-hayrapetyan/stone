import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { clearCurve, curveCrosses, curveLowest, curvePath, plainCurve } from '../../src/renderer/src/viz/clear-wire'

/** Boxes.md's figure: `b` in the frame, its object behind the first one, with `c`'s box under `b`. */
const from = { x: 49.6, y: 80 }
const to = { x: 300.6, y: 35 }
const first = { x: 155, y: 22, w: 92, h: 74 }
const c = { x: 21, y: 110, w: 58, h: 28 }

describe('curveCrosses', () => {
  it('sees the plain wire run through the box between its ends', () => {
    expect(curveCrosses(plainCurve(from, to), [first])).toBe(true)
  })

  it('sees nothing in the way when no box is there', () => {
    expect(curveCrosses(plainCurve(from, to), [])).toBe(false)
    expect(curveCrosses(plainCurve(from, to), [{ x: 155, y: 200, w: 92, h: 74 }])).toBe(false)
  })
})

describe('clearCurve', () => {
  it('leaves the plain wire alone when nothing is in its way', () => {
    expect(clearCurve(from, to, [])).toBeNull()
    expect(clearCurve(from, to, [c])).toBeNull()
  })

  it('takes the wire under the box between, clear of the box below its start, to the header it meets', () => {
    const curve = clearCurve(from, to, [first, c])
    expect(curve).not.toBeNull()
    expect(curveCrosses(curve!, [first, c])).toBe(false)
    expect(curve!.to).toEqual(to)
    expect(curve!.c2.y).toBeGreaterThan(to.y)
  })

  it('gives up, leaving the plain wire, when no shape tried gets clear', () => {
    const wall = { x: 100, y: -1000, w: 20, h: 3000 }
    expect(clearCurve(from, to, [wall])).toBeNull()
  })
})

describe('curveLowest', () => {
  it('is the lowest point a wire reaches, for the figure to make room for it', () => {
    expect(curveLowest(plainCurve(from, to))).toBeCloseTo(80, 0)
    expect(curveLowest(clearCurve(from, to, [first, c])!)).toBeGreaterThan(first.y + first.h)
  })
})

describe('clearCurve, for any box in the way', () => {
  it('finds a shape that clears it, or keeps the plain wire, never one that still crosses', () => {
    const box = fc.record({
      x: fc.integer({ min: 80, max: 260 }),
      y: fc.integer({ min: -40, max: 120 }),
      w: fc.integer({ min: 10, max: 80 }),
      h: fc.integer({ min: 10, max: 80 })
    })
    fc.assert(
      fc.property(box, (rect) => {
        const curve = clearCurve(from, to, [rect])
        expect(curve === null || !curveCrosses(curve, [rect])).toBe(true)
      })
    )
  })
})

describe('curvePath', () => {
  it('writes the curve as an SVG path, to two decimals', () => {
    expect(curvePath({ from: { x: 1, y: 2 }, c1: { x: 3.333, y: 4 }, c2: { x: 5, y: 6 }, to: { x: 7, y: 8 } })).toBe(
      'M 1 2 C 3.33 4, 5 6, 7 8'
    )
  })
})
