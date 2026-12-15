import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { Pane, Tab } from '../../src/renderer/src/store'
import {
  CLOSED_TAB_LIMIT, closeInPane, closedTabs, cycleIndex, indexForNumber, rememberClosed, reopenInto, tabForNumber, takeReopenable, type ClosedTab
} from '../../src/renderer/src/lib/tab-moves'

const tab = (relPath: string, extra: Partial<Tab> = {}): Tab => ({
  id: `t-${relPath}`, relPath, history: [{ relPath, line: null }], index: 0, preview: false, ...extra
})
const pane = (id: string, paths: string[], active = 0): Pane => ({ id, tabs: paths.map((p) => tab(p)), active, size: 1 })
const closed = (relPath: string, paneId = 'p1', index = 0): ClosedTab => ({ relPath, paneId, index, history: [{ relPath, line: null }], historyIndex: 0 })
let ids = 0
const newId = (): string => `new-${++ids}`

describe('closedTabs', () => {
  it('records each closing tab with its pane, its place and its history', () => {
    const p: Pane = { id: 'p1', tabs: [tab('a.md'), tab('b.md', { history: [{ relPath: 'x.md', line: 3 }, { relPath: 'b.md', line: null }], index: 1 }), tab('c.md')], active: 0, size: 1 }
    expect(closedTabs(p, ['t-b.md'])).toEqual([{ relPath: 'b.md', paneId: 'p1', index: 1, history: [{ relPath: 'x.md', line: 3 }, { relPath: 'b.md', line: null }], historyIndex: 1 }])
  })

  it('lists several right to left, so they come back left to right, and ignores ids that are not there', () => {
    const listed = closedTabs(pane('p1', ['a.md', 'b.md', 'c.md']), ['t-c.md', 'gone', 't-a.md'])
    expect(listed.map((c) => c.relPath)).toEqual(['c.md', 'a.md'])
  })

  it('brings tabs closed together back as they stood (decision 666)', () => {
    const notes = ['01.md', '02.md', '03.md', '04.md', '05.md']
    const strip = pane('p1', notes)
    let stack = rememberClosed([], closedTabs(strip, ['t-03.md', 't-04.md', 't-05.md']))
    let panes = [{ ...strip, tabs: strip.tabs.slice(0, 2) }]
    for (let n = 0; n < 3; n++) {
      const { entry, rest } = takeReopenable(stack, () => true)
      stack = rest
      panes = reopenInto(panes, 0, entry!, () => `new-${n}`).panes
    }
    expect(panes[0].tabs.map((t) => t.relPath)).toEqual(notes)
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
    const entry: ClosedTab = { relPath: 'b.md', paneId: 'p1', index: 1, history: [{ relPath: 'x.md', line: 3 }, { relPath: 'b.md', line: null }], historyIndex: 1 }
    const result = reopenInto(panes, 1, entry, newId)
    expect(result.activePane).toBe(0)
    expect(result.panes[0].tabs.map((t) => t.relPath)).toEqual(['a.md', 'b.md', 'c.md'])
    expect(result.panes[0].active).toBe(1)
    expect(result.panes[0].tabs[1]).toMatchObject({ history: [{ relPath: 'x.md', line: 3 }, { relPath: 'b.md', line: null }], index: 1, preview: false })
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

describe('tabForNumber (decision 176)', () => {
  it('picks the tab with that number for 1 to 8, as indexForNumber does', () => {
    expect(tabForNumber(3, 2)).toBe(1)
    expect(tabForNumber(3, 5)).toBeNull()
    expect(tabForNumber(12, 8)).toBe(7)
  })

  it('picks the last tab for 9, however many there are, as VS Code does', () => {
    expect(tabForNumber(3, 9)).toBe(2)
    expect(tabForNumber(12, 9)).toBe(11)
    expect(tabForNumber(1, 9)).toBe(0)
  })

  it('gives nothing for 9 with no tabs', () => {
    expect(tabForNumber(0, 9)).toBeNull()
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

describe('closeInPane', () => {
  const shown = (p: Pane): string => p.tabs[p.active]?.relPath ?? 'none'
  const paths = (p: Pane): string[] => p.tabs.map((t) => t.relPath)

  it('keeps the note being read when a tab to its left closes', () => {
    const after = closeInPane(pane('p1', ['a.md', 'b.md', 'c.md'], 2), ['t-a.md'])
    expect(paths(after)).toEqual(['b.md', 'c.md'])
    expect(shown(after)).toBe('c.md')
  })

  it('keeps the note being read when a tab to its right closes', () => {
    expect(shown(closeInPane(pane('p1', ['a.md', 'b.md', 'c.md'], 0), ['t-c.md']))).toBe('a.md')
  })

  it('shows the tab to the right of a closed active tab, or the one to its left at the end', () => {
    expect(shown(closeInPane(pane('p1', ['a.md', 'b.md', 'c.md'], 1), ['t-b.md']))).toBe('c.md')
    expect(shown(closeInPane(pane('p1', ['a.md', 'b.md', 'c.md'], 2), ['t-c.md']))).toBe('b.md')
  })

  it('shows the one tab kept by Close others, wherever the active tab was', () => {
    const after = closeInPane(pane('p1', ['a.md', 'b.md', 'c.md'], 2), ['t-a.md', 't-c.md'])
    expect(paths(after)).toEqual(['b.md'])
    expect(shown(after)).toBe('b.md')
  })

  it('shows the tab Close to the right was chosen on, when the active tab was among those closed', () => {
    expect(shown(closeInPane(pane('p1', ['a.md', 'b.md', 'c.md', 'd.md'], 3), ['t-c.md', 't-d.md']))).toBe('b.md')
  })

  it('leaves an empty pane when every tab closes, and the pane as it was for ids that are not there', () => {
    expect(closeInPane(pane('p1', ['a.md'], 0), ['t-a.md'])).toEqual({ id: 'p1', tabs: [], active: 0, size: 1 })
    const before = pane('p1', ['a.md', 'b.md'], 1)
    expect(closeInPane(before, ['gone'])).toEqual(before)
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

  it('reopens tabs closed together, however many and wherever they sat, until the pane is as it started', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.constantFrom('a.md', 'b.md', 'c.md', 'd.md', 'e.md', 'f.md'), { minLength: 1 }),
        fc.array(fc.boolean(), { minLength: 6, maxLength: 6 }),
        (paths, closing) => {
          const start = pane('p1', paths)
          const ids = start.tabs.filter((_, at) => closing[at]).map((t) => t.id)
          let stack = rememberClosed([], closedTabs(start, ids))
          let panes = [{ ...start, tabs: start.tabs.filter((t) => !ids.includes(t.id)) }]
          while (stack.length > 0) {
            const { entry, rest } = takeReopenable(stack, () => true)
            stack = rest
            panes = reopenInto(panes, 0, entry!, newId).panes
          }
          expect(panes[0].tabs.map((t) => t.relPath)).toEqual(paths)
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

describe('closeInPane, for any tabs and any set closed', () => {
  const setup = fc
    .integer({ min: 1, max: 8 })
    .chain((n) => fc.tuple(fc.constant(n), fc.integer({ min: 0, max: n - 1 }), fc.subarray([...Array(n).keys()])))

  it('keeps every other tab in order, and shows the active tab while it is open, else its nearest neighbour', () => {
    fc.assert(
      fc.property(setup, ([n, active, closing]) => {
        const all = [...Array(n).keys()].map((i) => `${i}.md`)
        const before = pane('p1', all, active)
        const after = closeInPane(before, closing.map((i) => `t-${i}.md`))
        const left = all.filter((_, i) => !closing.includes(i))
        expect(after.tabs.map((t) => t.relPath)).toEqual(left)
        if (left.length === 0) return
        const showing = after.tabs[after.active].relPath
        if (!closing.includes(active)) expect(showing).toBe(`${active}.md`)
        else {
          const right = left.find((p) => Number.parseInt(p) > active)
          expect(showing).toBe(right ?? left[left.length - 1])
        }
      })
    )
  })
})
