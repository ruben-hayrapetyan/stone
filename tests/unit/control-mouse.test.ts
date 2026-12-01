import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { clickEvents, dragMoves, straightPath, HOLD_BEAT_MS, holdBeats } from '../../src/main/control/mouse'

const at = { x: 10, y: 20 }

describe('clickEvents', () => {
  it('moves to the point, then presses and releases the left button once', () => {
    expect(clickEvents(at)).toEqual([
      { type: 'mouseMoved', x: 10, y: 20, modifiers: 0 },
      { type: 'mousePressed', x: 10, y: 20, button: 'left', buttons: 1, clickCount: 1, modifiers: 0 },
      { type: 'mouseReleased', x: 10, y: 20, button: 'left', buttons: 0, clickCount: 1, modifiers: 0 }
    ])
  })

  it('counts up through a triple click, as a browser counts', () => {
    const presses = clickEvents(at, { count: 3 }).filter((e) => e.type === 'mousePressed')
    expect(presses.map((e) => e.clickCount)).toEqual([1, 2, 3])
  })

  it('holds the middle button with its own bit', () => {
    const [, press] = clickEvents(at, { button: 'middle' })
    expect(press).toMatchObject({ button: 'middle', buttons: 4 })
  })

  it('holds the right button with its own bit', () => {
    const [, press] = clickEvents(at, { button: 'right' })
    expect(press).toMatchObject({ button: 'right', buttons: 2 })
  })

  it('carries the modifiers on every event', () => {
    for (const event of clickEvents(at, { modifiers: 9 })) expect(event.modifiers).toBe(9)
  })

  it('refuses a click count below one or a fraction', () => {
    expect(() => clickEvents(at, { count: 0 })).toThrow('A click count is a whole number from 1')
    expect(() => clickEvents(at, { count: 1.5 })).toThrow('A click count is a whole number from 1')
  })
})

describe('straightPath', () => {
  it('walks in equal steps and ends exactly on the target', () => {
    expect(straightPath({ x: 0, y: 0 }, { x: 40, y: 20 }, 4)).toEqual([
      { x: 10, y: 5 },
      { x: 20, y: 10 },
      { x: 30, y: 15 },
      { x: 40, y: 20 }
    ])
  })

  it('takes one step when asked for none or a nonsense number', () => {
    expect(straightPath(at, { x: 50, y: 50 }, 0)).toEqual([{ x: 50, y: 50 }])
    expect(straightPath(at, { x: 50, y: 50 }, Number.NaN)).toEqual([{ x: 50, y: 50 }])
  })
})

describe('dragMoves', () => {
  it('presses, nudges past the drag threshold, walks to the target and releases there', () => {
    const events = dragMoves({ x: 0, y: 0 }, { x: 26, y: 6 }, 2, 0)
    expect(events.map((e) => [e.type, e.x, e.y, e.buttons])).toEqual([
      ['mouseMoved', 0, 0, 0],
      ['mousePressed', 0, 0, 1],
      ['mouseMoved', 6, 6, 1],
      ['mouseMoved', 16, 6, 1],
      ['mouseMoved', 26, 6, 1],
      ['mouseReleased', 26, 6, 0]
    ])
  })

  it('holds the modifiers through the whole drag, for column selection and copying', () => {
    for (const event of dragMoves({ x: 0, y: 0 }, { x: 100, y: 0 }, 5, 1)) expect(event.modifiers).toBe(1)
  })
})

const point = fc.record({ x: fc.integer({ min: 0, max: 4000 }), y: fc.integer({ min: 0, max: 4000 }) })

describe('mouse input, for any points and counts', () => {
  it('clicks with one press and one release per count, always in pairs at the same spot', () => {
    fc.assert(
      fc.property(point, fc.integer({ min: 1, max: 5 }), fc.constantFrom('left', 'right', 'middle') as fc.Arbitrary<'left' | 'right' | 'middle'>, fc.integer({ min: 0, max: 15 }), (p, count, button, modifiers) => {
        const events = clickEvents(p, { count, button, modifiers })
        expect(events).toHaveLength(1 + 2 * count)
        for (let n = 0; n < count; n++) {
          const [press, release] = events.slice(1 + 2 * n, 3 + 2 * n)
          expect(press.type).toBe('mousePressed')
          expect(release.type).toBe('mouseReleased')
          expect(press.clickCount).toBe(n + 1)
          expect(release.buttons).toBe(0)
        }
        for (const e of events) expect([e.x, e.y]).toEqual([p.x, p.y])
      })
    )
  })

  it('walks a path of the length asked, ending on the target, never overshooting', () => {
    fc.assert(
      fc.property(point, point, fc.integer({ min: 1, max: 50 }), (from, to, steps) => {
        const path = straightPath(from, to, steps)
        expect(path).toHaveLength(steps)
        expect(path.at(-1)).toEqual(to)
        for (const p of path) {
          expect(p.x).toBeGreaterThanOrEqual(Math.min(from.x, to.x))
          expect(p.x).toBeLessThanOrEqual(Math.max(from.x, to.x))
          expect(p.y).toBeGreaterThanOrEqual(Math.min(from.y, to.y))
          expect(p.y).toBeLessThanOrEqual(Math.max(from.y, to.y))
        }
      })
    )
  })

  it('drags with the button held from press to release, and nowhere else', () => {
    fc.assert(
      fc.property(point, point, fc.integer({ min: 1, max: 20 }), (from, to, steps) => {
        const events = dragMoves(from, to, steps, 0)
        expect(events[0].buttons).toBe(0)
        expect(events.at(-1)).toMatchObject({ type: 'mouseReleased', x: to.x, y: to.y, buttons: 0 })
        for (const e of events.slice(1, -1)) expect(e.buttons).toBe(1)
        expect(events.filter((e) => e.type === 'mousePressed')).toHaveLength(1)
      })
    )
  })
})

describe('holdBeats', () => {
  it('holds over the drop target for the pause asked, in beats of dragOver as a held hand sends them', () => {
    expect(holdBeats(600)).toBe(12)
    expect(holdBeats(620)).toBe(13)
    expect(holdBeats(50)).toBe(1)
  })

  it('holds not at all without a pause, or for one that makes no sense', () => {
    expect(holdBeats(undefined)).toBe(0)
    expect(holdBeats(0)).toBe(0)
    expect(holdBeats(-100)).toBe(0)
    expect(holdBeats(Number.NaN)).toBe(0)
  })

  it('covers at least the pause asked, and less than a beat more, for any pause', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 10_000 }), (pause) => {
        const beats = holdBeats(pause)
        expect(beats * HOLD_BEAT_MS).toBeGreaterThanOrEqual(pause)
        expect(beats * HOLD_BEAT_MS - pause).toBeLessThan(HOLD_BEAT_MS)
      })
    )
  })
})
