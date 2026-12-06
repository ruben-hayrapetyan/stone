import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { outsideDisplays, overlaps } from '../../src/main/control/placement'

const laptop = { x: 0, y: 0, width: 1728, height: 1117 }
const size = { width: 1280, height: 820 }

describe('outsideDisplays', () => {
  it('puts the window to the left of the only display, clear of it', () => {
    expect(outsideDisplays([laptop], size)).toEqual({ x: -1380, y: 0 })
  })

  it('clears a display to the left of the main one, and starts level with the highest', () => {
    const left = { x: -2560, y: -300, width: 2560, height: 1440 }
    expect(outsideDisplays([laptop, left], size)).toEqual({ x: -3940, y: -300 })
  })

  it('works with no display reported', () => {
    expect(outsideDisplays([], size)).toEqual({ x: -1380, y: 0 })
  })
})

describe('overlaps', () => {
  it('is true for rectangles that share any area', () => {
    expect(overlaps({ x: 0, y: 0, width: 10, height: 10 }, { x: 9, y: 9, width: 10, height: 10 })).toBe(true)
  })

  it('is false for rectangles that only touch at an edge, or lie apart', () => {
    expect(overlaps({ x: 0, y: 0, width: 10, height: 10 }, { x: 10, y: 0, width: 10, height: 10 })).toBe(false)
    expect(overlaps({ x: 0, y: 0, width: 10, height: 10 }, { x: 0, y: 30, width: 10, height: 10 })).toBe(false)
  })
})

describe('outsideDisplays, for any set of displays', () => {
  const rect = fc.record({
    x: fc.integer({ min: -10_000, max: 10_000 }),
    y: fc.integer({ min: -10_000, max: 10_000 }),
    width: fc.integer({ min: 1, max: 8000 }),
    height: fc.integer({ min: 1, max: 8000 })
  })
  const windowSize = fc.record({ width: fc.integer({ min: 1, max: 4000 }), height: fc.integer({ min: 1, max: 4000 }) })

  it('places the window where it overlaps none of them, so the pointer never reaches it', () => {
    fc.assert(
      fc.property(fc.array(rect, { maxLength: 6 }), windowSize, (displays, size) => {
        const at = outsideDisplays(displays, size)
        const placed = { ...at, ...size }
        expect(displays.some((display) => overlaps(display, placed))).toBe(false)
      })
    )
  })
})
