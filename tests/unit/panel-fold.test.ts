import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { EDITOR_ROOM, foldForWidth, panelFits } from '../../src/renderer/src/lib/panel-fold'

describe('panelFits', () => {
  it('fits when the window holds the sidebar, the panel and room to write', () => {
    expect(panelFits({ window: 1280, sidebar: 240, panel: 300 })).toBe(true)
    expect(panelFits({ window: 240 + 300 + EDITOR_ROOM, sidebar: 240, panel: 300 })).toBe(true)
  })

  it('does not fit when the editor would be left narrower than its room', () => {
    expect(panelFits({ window: 600, sidebar: 240, panel: 300 })).toBe(false)
    expect(panelFits({ window: 240 + 300 + EDITOR_ROOM - 1, sidebar: 240, panel: 300 })).toBe(false)
  })

  it('counts a hidden sidebar as no width at all', () => {
    expect(panelFits({ window: 300 + EDITOR_ROOM, sidebar: 0, panel: 300 })).toBe(true)
  })
})

describe('foldForWidth', () => {
  const open = { open: true, foldedForWidth: false }
  const closed = { open: false, foldedForWidth: false }
  const folded = { open: false, foldedForWidth: true }

  it('folds an open panel when the window gets too narrow for it, and remembers why', () => {
    expect(foldForWidth(open, false)).toEqual(folded)
  })

  it('opens a panel it folded once there is room again', () => {
    expect(foldForWidth(folded, true)).toEqual(open)
  })

  it('leaves a panel the person closed closed, however wide the window', () => {
    expect(foldForWidth(closed, true)).toBe(closed)
    expect(foldForWidth(closed, false)).toBe(closed)
  })

  it('leaves an open panel open while it fits, and a folded one folded while it does not', () => {
    expect(foldForWidth(open, true)).toBe(open)
    expect(foldForWidth(folded, false)).toBe(folded)
  })
})

describe('foldForWidth, for any sequence of window widths', () => {
  it('shows the panel exactly when the person wants it and it fits', () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { maxLength: 30 }), (fits) => {
        let state = { open: true, foldedForWidth: false }
        for (const room of fits) {
          state = foldForWidth(state, room)
          expect(state.open).toBe(room)
          expect(state.foldedForWidth).toBe(!room)
        }
      })
    )
  })
})
