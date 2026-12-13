import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { MIN_ZOOM, openingView, type Box } from '../../src/renderer/src/lib/canvas-place'

const screen = { width: 1000, height: 600 }

/** Where a card lands on the screen in a view. */
const onScreen = (card: Box, view: { x: number; y: number; zoom: number }): Box => ({
  x: card.x * view.zoom + view.x,
  y: card.y * view.zoom + view.y,
  width: card.width * view.zoom,
  height: card.height * view.zoom
})

describe('openingView, where a board opens (decision 431)', () => {
  it('opens an empty board at the origin, at full size', () => {
    expect(openingView([], screen)).toEqual({ x: 0, y: 0, zoom: 1 })
  })

  it('opens a board that shows whole at the origin as it always has', () => {
    const cards = [
      { x: 0, y: 0, width: 260, height: 180 },
      { x: 340, y: 0, width: 300, height: 200 }
    ]
    expect(openingView(cards, screen)).toEqual({ x: 0, y: 0, zoom: 1 })
  })

  it('takes a card touching the screen’s far edges as shown', () => {
    expect(openingView([{ x: 0, y: 0, width: 1000, height: 600 }], screen)).toEqual({ x: 0, y: 0, zoom: 1 })
  })

  it('centres on cards above and left of the origin, at full size when they fit', () => {
    const card = { x: -1500, y: -800, width: 200, height: 100 }
    const view = openingView([card], screen)
    expect(view).toEqual({ x: 1900, y: 1050, zoom: 1 })
    expect(onScreen(card, view)).toEqual({ x: 400, y: 250, width: 200, height: 100 })
  })

  it('centres on a card reaching only part way past the screen', () => {
    expect(openingView([{ x: 900, y: 100, width: 200, height: 100 }], screen)).toEqual({ x: -500, y: 150, zoom: 1 })
  })

  it('zooms out to fit a board wider than the screen, with a margin', () => {
    const cards = [
      { x: 0, y: 0, width: 100, height: 100 },
      { x: 1900, y: 0, width: 100, height: 100 }
    ]
    const view = openingView(cards, screen)
    expect(view.zoom).toBeCloseTo(0.46)
    expect(view.x).toBeCloseTo(40)
    expect(view.y).toBeCloseTo(277)
  })

  it('zooms out to fit a board taller than the screen', () => {
    const cards = [
      { x: 0, y: -1000, width: 100, height: 100 },
      { x: 0, y: 1000, width: 100, height: 100 }
    ]
    expect(openingView(cards, screen).zoom).toBeCloseTo(520 / 2100)
  })

  it('zooms out no further than the canvas allows, centred on the middle of the board', () => {
    const cards = [
      { x: -50000, y: 0, width: 100, height: 100 },
      { x: 50000, y: 0, width: 100, height: 100 }
    ]
    const view = openingView(cards, screen)
    expect(view.zoom).toBe(MIN_ZOOM)
    expect(onScreen({ x: 0, y: 0, width: 100, height: 100 }, view).x).toBeCloseTo(490)
  })
})

describe('openingView, for any board and screen', () => {
  const card = fc.record({
    x: fc.integer({ min: -20000, max: 20000 }),
    y: fc.integer({ min: -20000, max: 20000 }),
    width: fc.integer({ min: 1, max: 2000 }),
    height: fc.integer({ min: 1, max: 2000 })
  })
  const size = fc.record({ width: fc.integer({ min: 200, max: 4000 }), height: fc.integer({ min: 200, max: 3000 }) })

  it('never zooms in past full size, nor out past the least zoom', () => {
    fc.assert(
      fc.property(fc.array(card, { maxLength: 8 }), size, (cards, screenSize) => {
        const { zoom } = openingView(cards, screenSize)
        expect(zoom).toBeLessThanOrEqual(1)
        expect(zoom).toBeGreaterThanOrEqual(MIN_ZOOM)
      })
    )
  })

  it('shows every card whenever the board fits above the least zoom', () => {
    fc.assert(
      fc.property(fc.array(card, { minLength: 1, maxLength: 8 }), size, (cards, screenSize) => {
        const view = openingView(cards, screenSize)
        fc.pre(view.zoom > MIN_ZOOM)
        for (const box of cards.map((c) => onScreen(c, view))) {
          expect(box.x).toBeGreaterThanOrEqual(-1e-6)
          expect(box.y).toBeGreaterThanOrEqual(-1e-6)
          expect(box.x + box.width).toBeLessThanOrEqual(screenSize.width + 1e-6)
          expect(box.y + box.height).toBeLessThanOrEqual(screenSize.height + 1e-6)
        }
      })
    )
  })
})
