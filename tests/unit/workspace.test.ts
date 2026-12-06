import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { layoutToRestore, layoutToSave, panelToRestore, panelToSave } from '../../src/renderer/src/lib/workspace'
import type { Pane } from '../../src/renderer/src/store'

let seq = 0
const newId = (prefix: string): string => `${prefix}-${++seq}`
const tab = (relPath: string, preview = false) => ({ id: newId('tab'), relPath, history: [{ relPath: 'Elsewhere.md', line: 4 }, { relPath, line: null }], index: 1, preview })
const pane = (tabs: ReturnType<typeof tab>[], active: number, size = 1): Pane => ({ id: newId('pane'), tabs, active, size })
const all = (): boolean => true

describe('layoutToSave', () => {
  it('keeps each pane’s notes, which one is in front, its width, and which pane is active', () => {
    const panes = [pane([tab('A.md'), tab('B.md', true)], 1, 1.2), pane([tab('C.md')], 0, 0.8)]
    expect(layoutToSave(panes, 1)).toEqual({
      version: 1,
      activePane: 1,
      panes: [
        { size: 1.2, active: 1, tabs: [{ relPath: 'A.md', preview: false }, { relPath: 'B.md', preview: true }] },
        { size: 0.8, active: 0, tabs: [{ relPath: 'C.md', preview: false }] }
      ]
    })
  })

  it('leaves out an empty pane, which is only a place to say nothing is open', () => {
    expect(layoutToSave([pane([], 0)], 0)).toEqual({ version: 1, activePane: 0, panes: [] })
  })

  it('keeps which panes are stacked in one column and their heights, and which tabs are pinned', () => {
    const top = { ...pane([{ ...tab('A.md'), pinned: true }, tab('B.md')], 0), height: 1.5 }
    const below = { ...pane([tab('C.md')], 0), column: top.id, height: 0.5 }
    const beside = pane([tab('D.md')], 0)
    expect(layoutToSave([top, below, beside], 0).panes).toEqual([
      { size: 1, active: 0, column: 0, height: 1.5, tabs: [{ relPath: 'A.md', preview: false, pinned: true }, { relPath: 'B.md', preview: false }] },
      { size: 1, active: 0, column: 0, height: 0.5, tabs: [{ relPath: 'C.md', preview: false }] },
      { size: 1, active: 0, tabs: [{ relPath: 'D.md', preview: false }] }
    ])
  })
})

describe('layoutToRestore', () => {
  const saved = {
    version: 1,
    activePane: 1,
    panes: [
      { size: 1.2, active: 1, tabs: [{ relPath: 'A.md', preview: false }, { relPath: 'B.md', preview: true }] },
      { size: 0.8, active: 0, tabs: [{ relPath: 'C.md', preview: false }] }
    ]
  }

  it('brings back the panes and tabs as they were, with fresh ids and each tab’s history starting at its note', () => {
    const restored = layoutToRestore(saved, all, newId)!
    expect(restored.activePane).toBe(1)
    expect(restored.panes.map((p) => ({ size: p.size, active: p.active, tabs: p.tabs.map((t) => [t.relPath, t.preview]) }))).toEqual([
      { size: 1.2, active: 1, tabs: [['A.md', false], ['B.md', true]] },
      { size: 0.8, active: 0, tabs: [['C.md', false]] }
    ])
    expect(restored.panes[0].tabs[0]).toMatchObject({ history: [{ relPath: 'A.md', line: null }], index: 0 })
    const ids = restored.panes.flatMap((p) => [p.id, ...p.tabs.map((t) => t.id)])
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('leaves out notes that are gone, keeping the note that was in front in front', () => {
    const restored = layoutToRestore(saved, (relPath) => relPath !== 'A.md', newId)!
    expect(restored.panes[0].tabs.map((t) => t.relPath)).toEqual(['B.md'])
    expect(restored.panes[0].active).toBe(0)
  })

  it('moves to the nearest tab when the one in front is gone', () => {
    const restored = layoutToRestore(saved, (relPath) => relPath !== 'B.md', newId)!
    expect(restored.panes[0].tabs.map((t) => t.relPath)).toEqual(['A.md'])
    expect(restored.panes[0].active).toBe(0)
  })

  it('closes a split whose notes are all gone, and its width goes to the rest', () => {
    const restored = layoutToRestore(saved, (relPath) => relPath !== 'C.md', newId)!
    expect(restored.panes).toHaveLength(1)
    expect(restored.panes[0].size).toBe(1)
    expect(restored.activePane).toBe(0)
  })

  it('gives a stacked pane with no height, or a height that is not a number, an even share', () => {
    const top = pane([tab('A.md')], 0)
    const below = { ...pane([tab('B.md')], 0), column: top.id }
    expect(layoutToSave([top, below], 0).panes.map((p) => p.height)).toEqual([1, 1])
    const restored = layoutToRestore(
      {
        version: 1,
        activePane: 0,
        panes: [
          { size: 1, active: 0, column: 0, height: 'tall', tabs: [{ relPath: 'A.md', preview: false }] },
          { size: 1, active: 0, column: 0, height: 3, tabs: [{ relPath: 'B.md', preview: false }] }
        ]
      },
      all,
      newId
    )!
    expect(restored.panes.map((p) => p.height)).toEqual([0.5, 1.5])
  })

  it('brings back a column of stacked panes, their heights, and pinned tabs', () => {
    const restored = layoutToRestore(
      {
        version: 1,
        activePane: 2,
        panes: [
          { size: 1, active: 0, column: 0, height: 1.5, tabs: [{ relPath: 'A.md', preview: false, pinned: true }] },
          { size: 1, active: 0, tabs: [{ relPath: 'D.md', preview: false }] },
          { size: 1, active: 0, column: 0, height: 0.5, tabs: [{ relPath: 'C.md', preview: false }] }
        ]
      },
      all,
      newId
    )!
    const names = restored.panes.map((p) => p.tabs[0].relPath)
    expect(names).toEqual(['A.md', 'C.md', 'D.md'])
    expect(restored.panes[0].column).toBe(restored.panes[1].column)
    expect(restored.panes[2].column).not.toBe(restored.panes[0].column)
    expect(restored.panes.map((p) => p.height)).toEqual([1.5, 0.5, 1])
    expect(restored.panes[0].tabs[0].pinned).toBe(true)
    expect(restored.panes[restored.activePane].tabs[0].relPath).toBe('C.md')
  })

  it('restores nothing when every note is gone', () => {
    expect(layoutToRestore(saved, () => false, newId)).toBeNull()
  })

  it('restores nothing from a saved layout that is missing, from another version, or not one at all', () => {
    for (const raw of [null, undefined, 'tabs', 3, [], {}, { version: 2, activePane: 0, panes: saved.panes }, { version: 1, activePane: 0, panes: 'x' }]) {
      expect(layoutToRestore(raw, all, newId)).toBeNull()
    }
  })

  it('skips a pane or tab that is not the right shape, keeping the rest', () => {
    const restored = layoutToRestore(
      {
        version: 1,
        activePane: 0,
        panes: [
          'nonsense',
          { size: 1, active: 0, tabs: [{ relPath: 7 }, null, { relPath: 'A.md', preview: 'yes' }, { relPath: 'B.md', preview: false }] },
          { size: 1, active: 0, tabs: 'none' }
        ]
      },
      all,
      newId
    )!
    expect(restored.panes).toHaveLength(1)
    expect(restored.panes[0].tabs.map((t) => [t.relPath, t.preview])).toEqual([['A.md', false], ['B.md', false]])
  })

  it('keeps at most one preview tab in a pane', () => {
    const restored = layoutToRestore(
      { version: 1, activePane: 0, panes: [{ size: 1, active: 1, tabs: [{ relPath: 'A.md', preview: true }, { relPath: 'B.md', preview: true }] }] },
      all,
      newId
    )!
    expect(restored.panes[0].tabs.map((t) => t.preview)).toEqual([false, true])
  })

  it('puts an out-of-range or odd index or width back in range', () => {
    const restored = layoutToRestore(
      {
        version: 1,
        activePane: 9,
        panes: [
          { size: -3, active: 5, tabs: [{ relPath: 'A.md', preview: false }] },
          { size: 'wide', active: -2, tabs: [{ relPath: 'B.md', preview: false }, { relPath: 'C.md', preview: false }] }
        ]
      },
      all,
      newId
    )!
    expect(restored.activePane).toBe(1)
    expect(restored.panes.map((p) => p.active)).toEqual([0, 0])
    expect(restored.panes.map((p) => p.size)).toEqual([1, 1])
  })

  it('reads an index that is not a whole number as the first', () => {
    const restored = layoutToRestore(
      { version: 1, activePane: 0.5, panes: [{ size: 1, active: 1.5, tabs: [{ relPath: 'A.md', preview: false }, { relPath: 'B.md', preview: false }] }] },
      all,
      newId
    )!
    expect(restored.activePane).toBe(0)
    expect(restored.panes[0].active).toBe(0)
  })

  it('makes the pane nearest the active one active when the active one closes, the one after it first', () => {
    const three = {
      version: 1,
      activePane: 1,
      panes: ['A.md', 'B.md', 'C.md'].map((relPath) => ({ size: 1, active: 0, tabs: [{ relPath, preview: false }] }))
    }
    const restored = layoutToRestore(three, (relPath) => relPath !== 'B.md', newId)!
    expect(restored.panes[restored.activePane].tabs[0].relPath).toBe('C.md')
  })
})

describe('saving and restoring, for any layout', () => {
  const relPath = fc.constantFrom('A.md', 'B.md', 'Plans/C.md', 'D.md', 'E.md')
  const savedPane = fc.record({
    size: fc.double({ min: 0.1, max: 3, noNaN: true }),
    tabs: fc.uniqueArray(relPath, { minLength: 1, maxLength: 5 }),
    previewAt: fc.integer({ min: -1, max: 4 })
  })

  it('gives back what was saved when every note is still there', () => {
    fc.assert(
      fc.property(fc.array(savedPane, { minLength: 1, maxLength: 4 }), fc.nat(), fc.nat(), (shapes, activePick, frontPick) => {
        const panes = shapes.map((s, i) => pane(s.tabs.map((p, j) => tab(p, j === s.previewAt)), (frontPick + i) % s.tabs.length, s.size))
        const activePane = activePick % panes.length
        const restored = layoutToRestore(JSON.parse(JSON.stringify(layoutToSave(panes, activePane))), all, newId)!
        expect(layoutToSave(restored.panes, restored.activePane)).toEqual(
          layoutToSave(
            panes.map((p) => ({ ...p, size: (p.size / panes.reduce((sum, q) => sum + q.size, 0)) * panes.length })),
            activePane
          )
        )
      })
    )
  })

  it('only ever restores notes that exist, in panes with something in them and in-range indexes', () => {
    fc.assert(
      fc.property(fc.array(savedPane, { minLength: 1, maxLength: 4 }), fc.subarray(['A.md', 'B.md', 'Plans/C.md', 'D.md', 'E.md']), (shapes, present) => {
        const saved = layoutToSave(shapes.map((s) => pane(s.tabs.map((p) => tab(p)), 0, s.size)), 0)
        const restored = layoutToRestore(saved, (p) => present.includes(p), newId)
        if (!restored) {
          expect(shapes.every((s) => s.tabs.every((p) => !present.includes(p)))).toBe(true)
          return
        }
        expect(restored.activePane).toBeLessThan(restored.panes.length)
        for (const p of restored.panes) {
          expect(p.tabs.length).toBeGreaterThan(0)
          expect(p.active).toBeLessThan(p.tabs.length)
          expect(p.tabs.every((t) => present.includes(t.relPath))).toBe(true)
        }
        expect(restored.panes.reduce((sum, p) => sum + p.size, 0)).toBeCloseTo(restored.panes.length)
      })
    )
  })
})

describe('the side panel', () => {
  it('is saved as it is, open or closed', () => {
    expect(panelToSave(true, 'comments')).toEqual({ open: true, which: 'comments' })
    expect(panelToSave(false, 'outline')).toEqual({ open: false, which: 'outline' })
  })

  it('comes back as it was saved, beside the tabs', () => {
    expect(panelToRestore({ version: 1, panes: [], panel: { open: true, which: 'history' } })).toEqual({ open: true, which: 'history' })
  })

  it('comes back as nothing from a layout saved before panels were, or written badly', () => {
    expect(panelToRestore({ version: 1, panes: [] })).toBeNull()
    expect(panelToRestore(null)).toBeNull()
    expect(panelToRestore({ panel: { open: 'yes', which: 'outline' } })).toBeNull()
    expect(panelToRestore({ panel: { open: true, which: 'a panel since removed' } })).toBeNull()
  })
})
