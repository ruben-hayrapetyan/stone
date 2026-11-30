import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { aimPoints, intersect, visiblePart, type Rect } from '../../src/shared/control-geometry'

const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height })
const WINDOW = rect(0, 0, 1280, 820)

describe('intersect', () => {
  it('gives the overlap of two rectangles', () => {
    expect(intersect(rect(0, 0, 100, 100), rect(50, 60, 100, 100))).toEqual(rect(50, 60, 50, 40))
  })

  it('gives nothing when they only touch or do not meet', () => {
    expect(intersect(rect(0, 0, 10, 10), rect(10, 0, 10, 10))).toBeNull()
    expect(intersect(rect(0, 0, 10, 10), rect(30, 30, 10, 10))).toBeNull()
  })

  it('gives nothing for an overlap thinner than a pixel, which no pointer can hit', () => {
    expect(intersect(rect(0, 0, 10, 10), rect(9.5, 0, 10, 10))).toBeNull()
  })
})

describe('visiblePart', () => {
  it('cuts a row down to the part its scrolling list shows', () => {
    const list = rect(0, 100, 240, 400)
    expect(visiblePart(rect(0, 480, 240, 28), [WINDOW, list])).toEqual(rect(0, 480, 240, 20))
  })

  it('gives nothing for a row scrolled out of its list, even inside the window', () => {
    const list = rect(0, 100, 240, 400)
    expect(visiblePart(rect(0, 640, 240, 28), [WINDOW, list])).toBeNull()
  })

  it('is the whole rectangle when nothing clips it', () => {
    expect(visiblePart(rect(5, 5, 10, 10), [])).toEqual(rect(5, 5, 10, 10))
  })
})

describe('aimPoints', () => {
  it('aims at the middle of a link that fits on one line', () => {
    const box = rect(100, 100, 80, 20)
    expect(aimPoints(box, [box], [WINDOW], 'center')).toEqual([{ x: 140, y: 110 }])
  })

  it('aims at each line of a link that wraps, before the empty middle of its box', () => {
    // "a long link" wraps from the end of one line to the start of the next, so
    // the middle of its bounding box lies in neither part.
    const lines = [rect(300, 100, 100, 20), rect(0, 120, 60, 20)]
    const box = rect(0, 100, 400, 40)
    expect(aimPoints(box, lines, [WINDOW], 'center')).toEqual([
      { x: 350, y: 110 },
      { x: 30, y: 130 },
      { x: 200, y: 120 }
    ])
  })

  it('skips lines that are clipped away', () => {
    const lines = [rect(0, 100, 100, 20), rect(0, 120, 100, 20)]
    const panel = rect(0, 120, 500, 500)
    expect(aimPoints(rect(0, 100, 100, 40), lines, [WINDOW, panel], 'center')[0]).toEqual({ x: 50, y: 130 })
  })

  it('aims at the edges of the visible part, for drops that read the pointer position', () => {
    const box = rect(0, 100, 200, 40)
    expect(aimPoints(box, [box], [WINDOW], 'top')).toEqual([{ x: 100, y: 104 }])
    expect(aimPoints(box, [box], [WINDOW], 'bottom')).toEqual([{ x: 100, y: 136 }])
  })

  it('gives no points for an element no one can see', () => {
    expect(aimPoints(rect(0, 900, 100, 20), [rect(0, 900, 100, 20)], [WINDOW], 'center')).toEqual([])
    expect(aimPoints(rect(0, 0, 0, 0), [], [WINDOW], 'center')).toEqual([])
  })

  it('uses the box when the element reports no line boxes', () => {
    expect(aimPoints(rect(0, 0, 10, 10), [], [WINDOW], 'center')).toEqual([{ x: 5, y: 5 }])
  })
})

const coord = fc.integer({ min: -2000, max: 3000 })
const size = fc.integer({ min: 0, max: 1500 })
const anyRect = fc.record({ x: coord, y: coord, width: size, height: size })
const aim = fc.constantFrom('center', 'top', 'bottom', 'left', 'right') as fc.Arbitrary<'center' | 'top' | 'bottom' | 'left' | 'right'>

const inside = (p: { x: number; y: number }, r: Rect): boolean =>
  p.x >= r.x - 0.5 && p.x <= r.x + r.width + 0.5 && p.y >= r.y - 0.5 && p.y <= r.y + r.height + 0.5

describe('geometry, for any rectangles', () => {
  it('intersects symmetrically, inside both rectangles', () => {
    fc.assert(
      fc.property(anyRect, anyRect, (a, b) => {
        const ab = intersect(a, b)
        expect(ab).toEqual(intersect(b, a))
        if (ab) {
          expect(ab.width).toBeGreaterThanOrEqual(1)
          expect(ab.height).toBeGreaterThanOrEqual(1)
          for (const r of [a, b]) {
            expect(ab.x).toBeGreaterThanOrEqual(r.x)
            expect(ab.y).toBeGreaterThanOrEqual(r.y)
            expect(ab.x + ab.width).toBeLessThanOrEqual(r.x + r.width)
            expect(ab.y + ab.height).toBeLessThanOrEqual(r.y + r.height)
          }
        }
      })
    )
  })

  it('aims only at points inside the element and inside every clip', () => {
    fc.assert(
      fc.property(anyRect, fc.array(anyRect, { maxLength: 3 }), fc.array(anyRect, { maxLength: 3 }), aim, (box, lines, clips, how) => {
        for (const p of aimPoints(box, lines, clips, how)) {
          expect(inside(p, box) || lines.some((line) => inside(p, line))).toBe(true)
          for (const clip of clips) expect(inside(p, clip)).toBe(true)
        }
      })
    )
  })

  it('finds a point whenever any part of the box can be seen', () => {
    fc.assert(
      fc.property(anyRect, fc.array(anyRect, { maxLength: 3 }), aim, (box, clips, how) => {
        expect(aimPoints(box, [], clips, how).length > 0).toBe(visiblePart(box, clips) !== null)
      })
    )
  })

  it('never offers the same point twice', () => {
    fc.assert(
      fc.property(anyRect, fc.array(anyRect, { maxLength: 4 }), fc.array(anyRect, { maxLength: 2 }), (box, lines, clips) => {
        const points = aimPoints(box, lines, clips, 'center').map((p) => `${p.x},${p.y}`)
        expect(new Set(points).size).toBe(points.length)
      })
    )
  })
})
