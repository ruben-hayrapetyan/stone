import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { Pane, Tab } from '../../src/renderer/src/store'
import {
  CLOSED_TAB_LIMIT, closedTabs, cycleIndex, indexForNumber, rememberClosed, reopenInto, takeReopenable, type ClosedTab
} from '../../src/renderer/src/lib/tab-moves'

const tab = (relPath: string, extra: Partial<Tab> = {}): Tab => ({
  id: `t-${relPath}`, relPath, history: [relPath], index: 0, preview: false, ...extra
})
const pane = (id: string, paths: string[], active = 0): Pane => ({ id, tabs: paths.map((p) => tab(p)), active, size: 1 })
const closed = (relPath: string, paneId = 'p1', index = 0): ClosedTab => ({ relPath, paneId, index, history: [relPath], historyIndex: 0 })
let ids = 0
const newId = (): string => `new-${++ids}`

describe('closedTabs', () => {
  it('records each closing tab with its pane, its place and its history', () => {
    const p: Pane = { id: 'p1', tabs: [tab('a.md'), tab('b.md', { history: ['x.md', 'b.md'], index: 1 }), tab('c.md')], active: 0, size: 1 }
    expect(closedTabs(p, ['t-b.md'])).toEqual([{ relPath: 'b.md', paneId: 'p1', index: 1, history: ['x.md', 'b.md'], historyIndex: 1 }])
  })

  it('lists several in the order they sit, and ignores ids that are not there', () => {
    expect(closedTabs(pane('p1', ['a.md', 'b.md', 'c.md']), ['t-c.md', 'gone', 't-a.md']).map((c) => c.relPath)).toEqual(['a.md', 'c.md'])
  })
})

describe('rememberClosed', () => {
  it('puts the newest last, so it comes back first', () => {
    expect(rememberClosed([closed('a.md')], [closed('b.md')]).map((c) => c.relPath)).toEqual(['a.md', 'b.md'])
  })

  it('keeps one entry per note, the latest', () => {
    const stack = rememberClosed([closed('a.md', 'p1', 3), closed('b.md')], [closed('a.md', 'p2', 0)])
    expect(stack).toEqual([closed('b.md'), closed('a.md', 'p2', 0)])
  })

  it('keeps one entry when the same note closes twice at once, as from two panes', () => {
    expect(rememberClosed([], [closed('a.md', 'p1'), closed('a.md', 'p2')])).toEqual([closed('a.md', 'p2')])
  })

  it(`forgets the oldest past ${CLOSED_TAB_LIMIT}`, () => {
    const many = Array.from({ length: CLOSED_TAB_LIMIT + 5 }, (_, i) => closed(`${i}.md`))
    const stack = rememberClosed([], many)
    expect(stack).toHaveLength(CLOSED_TAB_LIMIT)
    expect(stack[0].relPath).toBe('5.md')
  })
})

describe('takeReopenable', () => {
  it('takes the most recent', () => {
    const { entry, rest } = takeReopenable([closed('a.md'), closed('b.md')], () => true)
    expect(entry?.relPath).toBe('b.md')
    expect(rest).toEqual([closed('a.md')])
  })

  it('passes over, and drops, notes that no longer exist', () => {
    const { entry, rest } = takeReopenable([closed('a.md'), closed('gone.md')], (p) => p !== 'gone.md')
    expect(entry?.relPath).toBe('a.md')
    expect(rest).toEqual([])
  })

  it('has nothing to take from an empty or all-gone stack', () => {
    expect(takeReopenable([], () => true)).toEqual({ entry: null, rest: [] })
    expect(takeReopenable([closed('gone.md')], () => false)).toEqual({ entry: null, rest: [] })
  })
})

describe('reopenInto', () => {
  it('puts the tab back in its pane, at its place, with its history, and focuses it', () => {
    const panes = [pane('p1', ['a.md', 'c.md'], 1), pane('p2', ['z.md'])]
    const entry: ClosedTab = { relPath: 'b.md', paneId: 'p1', index: 1, history: ['x.md', 'b.md'], historyIndex: 1 }
    const result = reopenInto(panes, 1, entry, newId)
    expect(result.activePane).toBe(0)
    expect(result.panes[0].tabs.map((t) => t.relPath)).toEqual(['a.md', 'b.md', 'c.md'])
    expect(result.panes[0].active).toBe(1)
    expect(result.panes[0].tabs[1]).toMatchObject({ history: ['x.md', 'b.md'], index: 1, preview: false })
    expect(result.panes[1]).toBe(panes[1])
  })

  it('puts it at the end when its place is past the tabs there now', () => {
    const result = reopenInto([pane('p1', ['a.md'])], 0, closed('b.md', 'p1', 5), newId)
    expect(result.panes[0].tabs.map((t) => t.relPath)).toEqual(['a.md', 'b.md'])
    expect(result.panes[0].active).toBe(1)
  })

  it('opens it in the active pane when its own pane has closed', () => {
    const result = reopenInto([pane('p1', ['a.md']), pane('p3', ['c.md'])], 1, closed('b.md', 'p2', 0), newId)
    expect(result.activePane).toBe(1)
    expect(result.panes[1].tabs.map((t) => t.relPath)).toEqual(['b.md', 'c.md'])
  })

  it('focuses the tab instead of opening a second one when the note is open there already', () => {
    const panes = [pane('p1', ['a.md', 'b.md'], 0)]
    const result = reopenInto(panes, 0, closed('b.md', 'p1', 0), newId)
    expect(result.panes[0].tabs).toEqual(panes[0].tabs)
    expect(result.panes[0].active).toBe(1)
  })

  it('fills an empty window', () => {
    const result = reopenInto([pane('p1', [])], 0, closed('b.md', 'p1', 2), newId)
    expect(result.panes[0].tabs.map((t) => t.relPath)).toEqual(['b.md'])
  })
})

describe('cycleIndex', () => {
  it('steps to the next and previous tab, wrapping at either end', () => {
    expect(cycleIndex(3, 0, 1)).toBe(1)
    expect(cycleIndex(3, 2, 1)).toBe(0)
    expect(cycleIndex(3, 0, -1)).toBe(2)
  })

  it('stays put with one tab or none', () => {
    expect(cycleIndex(1, 0, 1)).toBe(0)
    expect(cycleIndex(0, 0, -1)).toBe(0)
  })
})

describe('indexForNumber', () => {
  it('turns the number on a key into a place, counting from 1', () => {
    expect(indexForNumber(3, 1)).toBe(0)
    expect(indexForNumber(3, 2)).toBe(1)
    expect(indexForNumber(3, 3)).toBe(2)
  })

  it('gives nothing for a number past the end, so the key does nothing', () => {
    expect(indexForNumber(3, 4)).toBeNull()
    expect(indexForNumber(1, 9)).toBeNull()
  })

  it('gives nothing when there is nothing to pick', () => {
    expect(indexForNumber(0, 1)).toBeNull()
  })

  it('gives nothing for zero, a negative or a fraction', () => {
    expect(indexForNumber(5, 0)).toBeNull()
    expect(indexForNumber(5, -1)).toBeNull()
    expect(indexForNumber(5, 1.5)).toBeNull()
    expect(indexForNumber(5, Number.NaN)).toBeNull()
  })
})

describe('tab moves, for any tabs and any closing and reopening', () => {
  it('picks a place only for a whole number from 1 to the count, and then exactly one below it', () => {
    fc.assert(
      fc.property(fc.nat(40), fc.oneof(fc.integer({ min: -5, max: 50 }), fc.double()), (count, number) => {
        const index = indexForNumber(count, number)
        const valid = Number.isInteger(number) && number >= 1 && number <= count
        expect(index).toBe(valid ? number - 1 : null)
      })
    )
  })

  it('cycles within range, comes back after a full turn, and a step back undoes a step forward', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 30 }), fc.nat(), fc.constantFrom(1, -1), (count, at, step) => {
        const active = at % count
        const next = cycleIndex(count, active, step)
        expect(next).toBeGreaterThanOrEqual(0)
        expect(next).toBeLessThan(count)
        expect(cycleIndex(count, next, -step)).toBe(active)
        let walk = active
        for (let i = 0; i < count; i++) walk = cycleIndex(count, walk, step)
        expect(walk).toBe(active)
      })
    )
  })

  it('reopens closed tabs newest first, each back where it was, until the pane is as it started', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.constantFrom('a.md', 'b.md', 'c.md', 'd.md', 'e.md', 'f.md'), { minLength: 1 }),
        fc.array(fc.nat(), { minLength: 1, maxLength: 6 }),
        (paths, picks) => {
          const start = [pane('p1', paths)]
          let panes = start
          let stack: ClosedTab[] = []
          for (const pick of picks) {
            const p = panes[0]
            if (p.tabs.length === 0) break
            const victim = p.tabs[pick % p.tabs.length]
            stack = rememberClosed(stack, closedTabs(p, [victim.id]))
            panes = [{ ...p, tabs: p.tabs.filter((t) => t.id !== victim.id) }]
          }
          while (stack.length > 0) {
            const { entry, rest } = takeReopenable(stack, () => true)
            stack = rest
            panes = reopenInto(panes, 0, entry!, newId).panes
          }
          expect(panes[0].tabs.map((t) => t.relPath)).toEqual(paths)
          expect(stack.length).toBeLessThanOrEqual(CLOSED_TAB_LIMIT)
        }
      )
    )
  })

  it('never keeps more than the limit, nor the same note twice', () => {
    fc.assert(
      fc.property(fc.array(fc.array(fc.integer({ min: 0, max: 40 }).map((n) => closed(`${n}.md`)), { maxLength: 8 }), { maxLength: 10 }), (batches) => {
        let stack: ClosedTab[] = []
        for (const batch of batches) stack = rememberClosed(stack, batch)
        expect(stack.length).toBeLessThanOrEqual(CLOSED_TAB_LIMIT)
        expect(new Set(stack.map((c) => c.relPath)).size).toBe(stack.length)
      })
    )
  })
})
