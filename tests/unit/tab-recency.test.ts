import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { byRecency, firstHighlight, RECENT_LIMIT, touchRecent } from '../../src/renderer/src/lib/tab-recency'

const tabs = (...ids: string[]): { id: string }[] => ids.map((id) => ({ id }))
const ids = (list: { id: string }[]): string[] => list.map((t) => t.id)

describe('touchRecent', () => {
  it('puts a tab first when it is focused', () => {
    expect(touchRecent(['a', 'b'], 'c')).toEqual(['c', 'a', 'b'])
  })

  it('moves a tab already in the list to the front, keeping it once', () => {
    expect(touchRecent(['a', 'b', 'c'], 'c')).toEqual(['c', 'a', 'b'])
  })

  it('changes nothing for the tab already first', () => {
    expect(touchRecent(['a', 'b'], 'a')).toEqual(['a', 'b'])
  })

  it('forgets the oldest past the limit', () => {
    expect(touchRecent(['a', 'b', 'c'], 'd', 3)).toEqual(['d', 'a', 'b'])
    expect(touchRecent([], 'a').length).toBe(1)
    expect(RECENT_LIMIT).toBeGreaterThan(9)
  })
})

describe('byRecency', () => {
  it('orders a pane’s tabs by when they were last focused, most recent first', () => {
    expect(ids(byRecency(tabs('a', 'b', 'c'), ['c', 'a', 'b']))).toEqual(['c', 'a', 'b'])
  })

  it('puts tabs never focused after the rest, in their order on the strip', () => {
    expect(ids(byRecency(tabs('a', 'b', 'c', 'd'), ['c']))).toEqual(['c', 'a', 'b', 'd'])
  })

  it('ignores remembered tabs that are closed or in another pane', () => {
    expect(ids(byRecency(tabs('a', 'b'), ['x', 'b', 'y', 'a']))).toEqual(['b', 'a'])
  })

  it('gives nothing for a pane with no tabs', () => {
    expect(byRecency([], ['a'])).toEqual([])
  })

  it('keeps each tab’s own object, so its note can be read from it', () => {
    const list = [{ id: 'a', relPath: 'A.md' }, { id: 'b', relPath: 'B.md' }]
    expect(byRecency(list, ['b'])[0]).toBe(list[1])
  })
})

describe('firstHighlight', () => {
  it('starts on the tab used before this one going forward, so a quick Ctrl+Tab flips between two', () => {
    expect(firstHighlight(3, 1)).toBe(1)
    expect(firstHighlight(2, 1)).toBe(1)
  })

  it('starts on the least recent going back', () => {
    expect(firstHighlight(3, -1)).toBe(2)
    expect(firstHighlight(2, -1)).toBe(1)
  })

  it('stays on the only tab, or on nothing', () => {
    expect(firstHighlight(1, 1)).toBe(0)
    expect(firstHighlight(1, -1)).toBe(0)
    expect(firstHighlight(0, 1)).toBe(0)
  })
})

describe('tab recency, for any focusing and any tabs', () => {
  const id = fc.constantFrom('a', 'b', 'c', 'd', 'e', 'f', 'g')

  it('keeps each tab once, the last focused first, and never more than the limit', () => {
    fc.assert(
      fc.property(fc.array(id, { maxLength: 40 }), fc.integer({ min: 1, max: 8 }), (focused, limit) => {
        let order: string[] = []
        for (const tab of focused) order = touchRecent(order, tab, limit)
        expect(new Set(order).size).toBe(order.length)
        expect(order.length).toBeLessThanOrEqual(limit)
        if (focused.length > 0) expect(order[0]).toBe(focused.at(-1))
        // The order is the distinct tabs by their last focus, newest first.
        const lastSeen = [...new Set([...focused].reverse())].slice(0, limit)
        expect(order).toEqual(lastSeen)
      })
    )
  })

  it('lists exactly the pane’s tabs, the remembered ones first in recency order', () => {
    fc.assert(
      fc.property(fc.uniqueArray(id), fc.uniqueArray(id), (strip, order) => {
        const result = ids(byRecency(tabs(...strip), order))
        expect([...result].sort()).toEqual([...strip].sort())
        const remembered = order.filter((t) => strip.includes(t))
        expect(result.slice(0, remembered.length)).toEqual(remembered)
        expect(result.slice(remembered.length)).toEqual(strip.filter((t) => !order.includes(t)))
      })
    )
  })

  it('starts the highlight inside the list, and off the current tab whenever there is another', () => {
    fc.assert(
      fc.property(fc.nat(30), fc.constantFrom<1 | -1>(1, -1), (count, step) => {
        const at = firstHighlight(count, step)
        expect(at).toBeGreaterThanOrEqual(0)
        expect(at).toBeLessThan(Math.max(count, 1))
        if (count > 1) expect(at).not.toBe(0)
      })
    )
  })
})
