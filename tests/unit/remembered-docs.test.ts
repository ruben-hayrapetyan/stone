import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { docsToForget } from '../../src/renderer/src/lib/remembered-docs'

describe('docsToForget', () => {
  it('forgets the notes left longest ago once more than the most are remembered', () => {
    expect(docsToForget(['a.md', 'b.md', 'c.md', 'd.md'], new Set(), 2)).toEqual(['a.md', 'b.md'])
  })

  it('forgets nothing while no more than the most are remembered', () => {
    expect(docsToForget(['a.md', 'b.md'], new Set(), 2)).toEqual([])
  })

  it('never forgets a note still open in a tab, however many there are (decision 650)', () => {
    const open = new Set(['a.md', 'b.md', 'c.md'])
    expect(docsToForget(['a.md', 'b.md', 'c.md', 'd.md', 'e.md'], open, 1)).toEqual(['d.md'])
    expect(docsToForget(['a.md', 'b.md', 'c.md'], open, 0)).toEqual([])
  })
})

describe('docsToForget, for any order of notes and any of them open', () => {
  it('keeps every open note and the most recent closed ones, up to the most', () => {
    const names = fc.uniqueArray(fc.constantFrom(...'abcdefghij'.split('').map((c) => `${c}.md`)), { maxLength: 10 })
    fc.assert(
      fc.property(names, fc.array(fc.boolean(), { minLength: 10, maxLength: 10 }), fc.nat(6), (order, flags, most) => {
        const open = new Set(order.filter((_, i) => flags[i]))
        const forgotten = docsToForget(order, open, most)
        const closedKept = order.filter((key) => !open.has(key) && !forgotten.includes(key))
        const closed = order.filter((key) => !open.has(key))
        expect(forgotten.every((key) => !open.has(key))).toBe(true)
        expect(closedKept.length).toBe(Math.min(most, closed.length))
        // Every note forgotten was left before every closed note kept.
        const lastForgotten = Math.max(-1, ...forgotten.map((key) => order.indexOf(key)))
        const firstKept = Math.min(order.length, ...closedKept.map((key) => order.indexOf(key)))
        expect(lastForgotten).toBeLessThan(firstKept)
      })
    )
  })
})
