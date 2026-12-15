import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { CASCADE_STEP, placeNewWindow } from '../../src/main/window-place'
import { windowTitle } from '../../src/shared/window-title'

/**
 * A window says which note and vault it shows, and a new one opens where it does not hide the last (PROGRESS.md
 * decision 667, the fourth audit's tabs-windows 14). Every window was titled "Stone", so two read the same in the
 * Window menu, Mission Control and ⌘`; and every window was made from the one saved place, so File › New window opened
 * exactly over the first. Full screen was not remembered.
 */
describe('a window’s title (decision 667)', () => {
  it('names the note, then the vault, as VS Code and Obsidian do', () => {
    expect(windowTitle('Plans', 'Work')).toBe('Plans — Work')
  })

  it('names the vault alone with no note in front, and Stone with no vault', () => {
    expect(windowTitle(null, 'Work')).toBe('Work')
    expect(windowTitle(null, null)).toBe('Stone')
    expect(windowTitle('', '')).toBe('Stone')
  })
})

describe('where a new window opens (decision 667)', () => {
  const saved = { x: 100, y: 80, width: 1200, height: 800, maximized: false, fullScreen: true }

  it('opens where the last window was saved, full screen if it was, when none is open', () => {
    expect(placeNewWindow(saved, null)).toEqual(saved)
  })

  it('opens a step down and right of a window already open, at the saved size, never full screen', () => {
    expect(placeNewWindow(saved, { x: 300, y: 200 })).toEqual({
      x: 300 + CASCADE_STEP, y: 200 + CASCADE_STEP, width: 1200, height: 800, maximized: false, fullScreen: false
    })
  })
})

describe('where a new window opens, for any window open', () => {
  it('never opens exactly over it', () => {
    const point = fc.integer({ min: -3000, max: 3000 })
    fc.assert(
      fc.property(point, point, (x, y) => {
        const placed = placeNewWindow({ width: 900, height: 700 }, { x, y })
        expect([placed.x, placed.y]).not.toEqual([x, y])
        expect(placed.fullScreen).toBe(false)
      })
    )
  })
})
