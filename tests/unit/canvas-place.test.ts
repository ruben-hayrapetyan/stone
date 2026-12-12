import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { freeSpot, type Box } from '../../src/renderer/src/lib/canvas-place'

const covers = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

describe('freeSpot, where a new card goes on a canvas (decision 200)', () => {
  it('keeps the spot asked for when nothing is there', () => {
    expect(freeSpot([], { x: 500, y: 300, width: 250, height: 100 }, 40)).toEqual({ x: 500, y: 300 })
  })

  it('moves down and right a step at a time until it covers no card', () => {
    const note = { x: 500, y: 280, width: 280, height: 160 }
    expect(freeSpot([note], { x: 500, y: 300, width: 250, height: 100 }, 40)).toEqual({ x: 660, y: 460 })
  })

  it('steps past a run of cards added the same way', () => {
    const first = { x: 0, y: 0, width: 100, height: 100 }
    const second = { x: 100, y: 100, width: 100, height: 100 }
    expect(freeSpot([first, second], { x: 0, y: 0, width: 100, height: 100 }, 50)).toEqual({ x: 200, y: 200 })
  })

  it('takes a card that only touches another as not covering it', () => {
    expect(freeSpot([{ x: 0, y: 0, width: 100, height: 100 }], { x: 100, y: 0, width: 100, height: 100 }, 40)).toEqual({ x: 100, y: 0 })
  })

  it('keeps the spot asked for when no step nearby is free', () => {
    const everywhere = { x: -1e6, y: -1e6, width: 2e6, height: 2e6 }
    expect(freeSpot([everywhere], { x: 0, y: 0, width: 100, height: 100 }, 40)).toEqual({ x: 0, y: 0 })
  })
})

describe('freeSpot, for any cards already on the canvas', () => {
  it('finds a spot down and right of the one asked for that covers none of them', () => {
    const box = fc.record({
      x: fc.integer({ min: -500, max: 500 }),
      y: fc.integer({ min: -500, max: 500 }),
      width: fc.integer({ min: 1, max: 300 }),
      height: fc.integer({ min: 1, max: 300 })
    })
    fc.assert(
      fc.property(fc.array(box, { maxLength: 8 }), box, (cards, wanted) => {
        const spot = freeSpot(cards, wanted, 20)
        const steps = (spot.x - wanted.x) / 20
        expect(spot.y - wanted.y).toBe(spot.x - wanted.x)
        expect(Number.isInteger(steps) && steps >= 0).toBe(true)
        expect(cards.some((card) => covers({ ...wanted, ...spot }, card))).toBe(false)
      })
    )
  })
})
