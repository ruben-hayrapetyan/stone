import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { outputRevealDelta, type Span } from '../../src/renderer/src/lib/output-reveal'

const view: Span = { top: 100, bottom: 800 }

describe('outputRevealDelta', () => {
  it('scrolls down just far enough to show output that ends below the window', () => {
    expect(outputRevealDelta(view, { top: 700, bottom: 730 }, { top: 730, bottom: 900 })).toBe(100)
  })

  it('stops with the block’s bar at the top when the output is taller than the room under it', () => {
    expect(outputRevealDelta(view, { top: 700, bottom: 730 }, { top: 730, bottom: 2000 })).toBe(600)
  })

  it('stays put when the output is already in sight', () => {
    expect(outputRevealDelta(view, { top: 300, bottom: 330 }, { top: 330, bottom: 600 })).toBe(0)
  })

  it('stays put when the block is out of sight, so a run does not pull the page back to it', () => {
    expect(outputRevealDelta(view, { top: 40, bottom: 70 }, { top: 70, bottom: 900 })).toBe(0)
    expect(outputRevealDelta(view, { top: 820, bottom: 850 }, { top: 850, bottom: 900 })).toBe(0)
  })
})

describe('outputRevealDelta, for any block in sight', () => {
  it('never scrolls up or the bar out of sight, and shows all of output that fits', () => {
    fc.assert(
      fc.property(fc.integer({ min: 100, max: 799 }), fc.integer({ min: 1, max: 60 }), fc.nat(3000), (barTop, barHeight, outHeight) => {
        const bar = { top: barTop, bottom: barTop + barHeight }
        const output = { top: bar.bottom, bottom: bar.bottom + outHeight }
        const delta = outputRevealDelta(view, bar, output)
        expect(delta).toBeGreaterThanOrEqual(0)
        expect(bar.top - delta).toBeGreaterThanOrEqual(view.top)
        if (output.bottom - bar.top <= view.bottom - view.top) expect(output.bottom - delta).toBeLessThanOrEqual(view.bottom)
      })
    )
  })
})
