import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { createTabPlaces, tabPlaceKey } from '../../src/renderer/src/lib/tab-places'

describe('where each tab left each file (decisions 625 and 626)', () => {
  it('is nowhere for a tab that has not shown the file yet', () => {
    const places = createTabPlaces<number>()
    expect(places.get(tabPlaceKey('tab-new', 'doc:/papers/spec.pdf'))).toBeNull()
  })

  it('is the place it was last left at', () => {
    const places = createTabPlaces<{ page: number; zoom: number }>()
    const key = tabPlaceKey('tab-1', 'doc:/papers/spec.pdf')
    places.keep(key, { page: 2, zoom: 1 })
    places.keep(key, { page: 3, zoom: 1.5 })
    expect(places.get(key)).toEqual({ page: 3, zoom: 1.5 })
  })

  it('is kept apart for each tab, and for each file a tab has shown', () => {
    const places = createTabPlaces<number>()
    places.keep(tabPlaceKey('tab-2', 'Notes/A.md'), 400)
    places.keep(tabPlaceKey('tab-3', 'Notes/A.md'), 700)
    places.keep(tabPlaceKey('tab-2', 'Notes/B.md'), 900)
    expect(places.get(tabPlaceKey('tab-2', 'Notes/A.md'))).toBe(400)
    expect(places.get(tabPlaceKey('tab-3', 'Notes/A.md'))).toBe(700)
    expect(places.get(tabPlaceKey('tab-2', 'Notes/B.md'))).toBe(900)
  })

  it('is kept apart for each kind of place', () => {
    const pages = createTabPlaces<number>()
    const tops = createTabPlaces<number>()
    pages.keep(tabPlaceKey('tab-4', 'x'), 3)
    expect(tops.get(tabPlaceKey('tab-4', 'x'))).toBeNull()
  })

  it('lets the place left longest ago go first once 64 are kept', () => {
    const places = createTabPlaces<number>()
    const key = (n: number): string => tabPlaceKey(`tab-${n}`, 'Notes/Many.md')
    for (let n = 0; n < 64; n++) places.keep(key(n), n)
    // Left again, so it is the newest.
    places.keep(key(0), 0)
    places.keep(key(64), 64)
    expect(places.get(key(0))).toBe(0)
    expect(places.get(key(1))).toBeNull()
    expect(places.get(key(64))).toBe(64)
  })
})

describe('where each tab left each file, for any tabs and files', () => {
  it('gives back for each the last place kept, while 64 or fewer are kept', () => {
    const tabs = fc.constantFrom('t1', 't2', 't3')
    const files = fc.constantFrom('doc:/a.pdf', 'Notes/b c.md', 'ü.md')
    fc.assert(
      fc.property(fc.array(fc.tuple(tabs, files, fc.integer({ min: 0, max: 50_000 })), { maxLength: 20 }), (kept) => {
        const places = createTabPlaces<number>()
        const last = new Map<string, number>()
        for (const [tab, file, top] of kept) {
          places.keep(tabPlaceKey(tab, file), top)
          last.set(tabPlaceKey(tab, file), top)
        }
        for (const [key, top] of last) expect(places.get(key)).toBe(top)
      })
    )
  })
})
