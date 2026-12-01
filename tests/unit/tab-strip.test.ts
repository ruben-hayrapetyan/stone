import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { LINE_PX, hiddenSides, wheelAlongStrip } from '../../src/renderer/src/lib/tab-strip'

const PIXELS = 0
const LINES = 1
const PAGES = 2

describe('wheelAlongStrip', () => {
  it('turns an up-and-down wheel into scrolling along the strip, down going right', () => {
    expect(wheelAlongStrip({ deltaX: 0, deltaY: 120, deltaMode: PIXELS }, 600)).toBe(120)
    expect(wheelAlongStrip({ deltaX: 0, deltaY: -40, deltaMode: PIXELS }, 600)).toBe(-40)
  })

  it('counts a wheel that moves in lines or pages in pixels', () => {
    expect(wheelAlongStrip({ deltaX: 0, deltaY: 3, deltaMode: LINES }, 600)).toBe(3 * LINE_PX)
    expect(wheelAlongStrip({ deltaX: 0, deltaY: -1, deltaMode: PAGES }, 600)).toBe(-600)
  })

  it('leaves a sideways swipe to the browser, which already scrolls the strip with it', () => {
    expect(wheelAlongStrip({ deltaX: 30, deltaY: 5, deltaMode: PIXELS }, 600)).toBeNull()
    expect(wheelAlongStrip({ deltaX: -8, deltaY: 8, deltaMode: PIXELS }, 600)).toBeNull()
  })

  it('does nothing for a wheel that did not move', () => {
    expect(wheelAlongStrip({ deltaX: 0, deltaY: 0, deltaMode: PIXELS }, 600)).toBeNull()
  })
})

describe('hiddenSides', () => {
  it('says there are tabs hidden past the right end of a strip scrolled to its start', () => {
    expect(hiddenSides({ scrollLeft: 0, clientWidth: 400, scrollWidth: 1000 })).toEqual({ left: false, right: true })
  })

  it('says there are tabs hidden on both sides of a strip scrolled part way', () => {
    expect(hiddenSides({ scrollLeft: 300, clientWidth: 400, scrollWidth: 1000 })).toEqual({ left: true, right: true })
  })

  it('says only the left hides tabs once scrolled to the end', () => {
    expect(hiddenSides({ scrollLeft: 600, clientWidth: 400, scrollWidth: 1000 })).toEqual({ left: true, right: false })
  })

  it('says nothing is hidden when every tab fits', () => {
    expect(hiddenSides({ scrollLeft: 0, clientWidth: 400, scrollWidth: 400 })).toEqual({ left: false, right: false })
  })

  it('ignores the fraction of a pixel that zoom leaves at either end', () => {
    expect(hiddenSides({ scrollLeft: 0.5, clientWidth: 400, scrollWidth: 1000.4 })).toEqual({ left: false, right: true })
    expect(hiddenSides({ scrollLeft: 599.5, clientWidth: 400, scrollWidth: 1000 })).toEqual({ left: true, right: false })
  })
})

describe('the tab strip, for any wheel or scroll', () => {
  it('moves along the strip by the wheel’s up-and-down amount whenever that is the larger', () => {
    fc.assert(
      fc.property(fc.integer({ min: -500, max: 500 }), fc.integer({ min: -500, max: 500 }), (deltaX, deltaY) => {
        const along = wheelAlongStrip({ deltaX, deltaY, deltaMode: PIXELS }, 600)
        if (deltaY !== 0 && Math.abs(deltaY) > Math.abs(deltaX)) expect(along).toBe(deltaY)
        else expect(along).toBeNull()
      })
    )
  })

  it('never says a side hides tabs when the strip is scrolled hard against it', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 2000 }), fc.integer({ min: 0, max: 3000 }), (clientWidth, extra) => {
        const scrollWidth = clientWidth + extra
        expect(hiddenSides({ scrollLeft: 0, clientWidth, scrollWidth }).left).toBe(false)
        expect(hiddenSides({ scrollLeft: extra, clientWidth, scrollWidth }).right).toBe(false)
        expect(hiddenSides({ scrollLeft: 0, clientWidth, scrollWidth }).right).toBe(extra > 1)
      })
    )
  })
})
