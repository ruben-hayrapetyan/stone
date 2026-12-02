import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { closableIds, pinTab, settlePins, unpinTab, type PinnableTab } from '../../src/renderer/src/lib/tab-pins'

const tab = (id: string, pinned = false, preview = false): PinnableTab => ({ id, pinned, preview })
const order = (tabs: PinnableTab[]): string => tabs.map((t) => (t.pinned ? `${t.id}*` : t.id)).join(',')

describe('pinTab', () => {
  it('moves the tab to the end of the pinned ones, and keeps it', () => {
    const tabs = [tab('a', true), tab('b'), tab('c', false, true)]
    expect(order(pinTab(tabs, 'c'))).toBe('a*,c*,b')
    expect(pinTab(tabs, 'c').find((t) => t.id === 'c')!.preview).toBe(false)
  })

  it('leaves a pinned tab or a missing one alone', () => {
    const tabs = [tab('a', true), tab('b')]
    expect(pinTab(tabs, 'a')).toBe(tabs)
    expect(pinTab(tabs, 'zz')).toBe(tabs)
  })
})

describe('unpinTab', () => {
  it('moves the tab to the first place after the pinned ones', () => {
    expect(order(unpinTab([tab('a', true), tab('b', true), tab('c')], 'a'))).toBe('b*,a,c')
  })

  it('leaves an unpinned tab or a missing one alone', () => {
    const tabs = [tab('a', true), tab('b')]
    expect(unpinTab(tabs, 'b')).toBe(tabs)
    expect(unpinTab(tabs, 'zz')).toBe(tabs)
  })
})

describe('settlePins', () => {
  it('puts pinned tabs first, keeping the order within each group', () => {
    expect(order(settlePins([tab('a'), tab('b', true), tab('c'), tab('d', true)]))).toBe('b*,d*,a,c')
  })

  it('returns the same list when already in order', () => {
    const tabs = [tab('a', true), tab('b')]
    expect(settlePins(tabs)).toBe(tabs)
  })
})

describe('closableIds', () => {
  const tabs = [tab('a', true), tab('b'), tab('c'), tab('d', true), tab('e')]

  it('closes the others but never a pinned one, nor the one kept', () => {
    expect(closableIds(tabs, 'others', 'c')).toEqual(['b', 'e'])
  })

  it('closes those to the right, and every unpinned one', () => {
    expect(closableIds(tabs, 'right', 'b')).toEqual(['c', 'e'])
    expect(closableIds(tabs, 'all', 'b')).toEqual(['b', 'c', 'e'])
  })

  it('closes nothing for a tab that is not there', () => {
    expect(closableIds(tabs, 'right', 'zz')).toEqual([])
  })
})

describe('pins, for any tabs', () => {
  it('keep every tab, pinned ones first, after any pin or unpin', () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { maxLength: 10 }), fc.array(fc.tuple(fc.nat(), fc.boolean()), { maxLength: 10 }), (pins, steps) => {
        let tabs = settlePins(pins.map((pinned, i) => tab(`t${i}`, pinned)))
        for (const [at, pin] of steps) {
          if (tabs.length === 0) break
          const id = tabs[at % tabs.length].id
          tabs = pin ? pinTab(tabs, id) : unpinTab(tabs, id)
        }
        expect(tabs.map((t) => t.id).sort()).toEqual(pins.map((_, i) => `t${i}`).sort())
        const firstLoose = tabs.findIndex((t) => !t.pinned)
        if (firstLoose !== -1) expect(tabs.slice(firstLoose).some((t) => t.pinned)).toBe(false)
      })
    )
  })
})
