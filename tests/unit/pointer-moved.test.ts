import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { pointerMoved } from '../../src/renderer/src/lib/pointer-moved'

describe('pointerMoved', () => {
  it('is false for the first event, which may be rows arriving under a pointer at rest', () => {
    expect(pointerMoved(null, { x: 300, y: 200 })).toBe(false)
  })

  it('is false when the pointer is where it was, as when the rows under it change', () => {
    expect(pointerMoved({ x: 300, y: 200 }, { x: 300, y: 200 })).toBe(false)
  })

  it('is true once the pointer has moved, however little', () => {
    expect(pointerMoved({ x: 300, y: 200 }, { x: 301, y: 200 })).toBe(true)
    expect(pointerMoved({ x: 300, y: 200 }, { x: 300, y: 199 })).toBe(true)
  })
})

describe('pointerMoved, for any two points', () => {
  it('is true exactly when they differ', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 50 }), fc.integer({ min: 0, max: 50 }), fc.integer({ min: 0, max: 50 }), fc.integer({ min: 0, max: 50 }), (x1, y1, x2, y2) => {
        expect(pointerMoved({ x: x1, y: y1 }, { x: x2, y: y2 })).toBe(x1 !== x2 || y1 !== y2)
      })
    )
  })
})
