import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { byRecent, parseRecent, remember } from '../../src/renderer/src/lib/recent-list'

describe('remember', () => {
  it('puts what was just used first, once', () => {
    expect(remember(['a', 'b', 'c'], 'c')).toEqual(['c', 'a', 'b'])
    expect(remember([], 'a')).toEqual(['a'])
  })

  it('keeps no more than the limit', () => {
    expect(remember(['a', 'b', 'c'], 'd', 3)).toEqual(['d', 'a', 'b'])
  })
})

describe('parseRecent', () => {
  it('reads a stored list of names', () => {
    expect(parseRecent('["a","b"]')).toEqual(['a', 'b'])
  })

  it('reads nothing stored, or anything that is not a list of names, as an empty list', () => {
    expect(parseRecent(null)).toEqual([])
    expect(parseRecent('not json')).toEqual([])
    expect(parseRecent('{"a":1}')).toEqual([])
    expect(parseRecent('["a",2]')).toEqual([])
  })
})

describe('byRecent', () => {
  const items = ['x', 'y', 'z', 'w'].map((id) => ({ id }))

  it('puts recently used items first, most recent first, and the rest in their order', () => {
    expect(byRecent(items, (i) => i.id, ['z', 'gone', 'x']).map((i) => i.id)).toEqual(['z', 'x', 'y', 'w'])
  })

  it('leaves the order alone with nothing used', () => {
    expect(byRecent(items, (i) => i.id, []).map((i) => i.id)).toEqual(['x', 'y', 'z', 'w'])
  })
})

describe('recent lists, for any uses', () => {
  it('never repeat a name, and keep every item once when ordered', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom('a', 'b', 'c', 'd', 'e'), { maxLength: 30 }), fc.integer({ min: 1, max: 6 }), (uses, limit) => {
        let list: string[] = []
        for (const use of uses) list = remember(list, use, limit)
        expect(new Set(list).size).toBe(list.length)
        expect(list.length).toBeLessThanOrEqual(limit)
        if (uses.length) expect(list[0]).toBe(uses.at(-1))
        expect(parseRecent(JSON.stringify(list))).toEqual(list)
        const items = ['a', 'b', 'c', 'd', 'e']
        expect([...byRecent(items, (i) => i, list)].sort()).toEqual(items)
      })
    )
  })
})
