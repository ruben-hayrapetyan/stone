import { describe, expect, it } from 'vitest'
import { parseTarget, parseTargetChain } from '../../src/renderer/src/control/target'
import { formatNode } from '../../src/renderer/src/control/format'
import { pointIn } from '../../src/shared/control-geometry'

describe('parseTarget', () => {
  it('reads a snapshot reference', () => {
    expect(parseTarget('e12')).toEqual({ kind: 'ref', ref: 'e12' })
  })

  it('reads exact and partial text', () => {
    expect(parseTarget('text=New note')).toEqual({ kind: 'text', text: 'New note', partial: false })
    expect(parseTarget('has=note')).toEqual({ kind: 'text', text: 'note', partial: true })
  })

  it('reads a bare word as exact text, the common case', () => {
    expect(parseTarget('Projects')).toEqual({ kind: 'text', text: 'Projects', partial: false })
  })

  it('reads a CSS selector and a label', () => {
    expect(parseTarget('css=.cm-content')).toEqual({ kind: 'css', selector: '.cm-content' })
    expect(parseTarget('label=Close tab')).toEqual({ kind: 'label', label: 'Close tab' })
  })

  it('reads a point in the window', () => {
    expect(parseTarget('120,340')).toEqual({ kind: 'point', x: 120, y: 340 })
  })

  it('refuses an empty target', () => {
    expect(() => parseTarget('  ')).toThrow(/empty/)
    expect(() => parseTarget('text=')).toThrow(/empty/)
  })
})

describe('parseTargetChain', () => {
  it('reads a chain, each target searched inside the one before it', () => {
    expect(parseTargetChain('css=.sidebar__list >> text=Welcome')).toEqual([
      { kind: 'css', selector: '.sidebar__list' },
      { kind: 'text', text: 'Welcome', partial: false }
    ])
  })

  it('reads a single target as a chain of one', () => {
    expect(parseTargetChain('e7')).toEqual([{ kind: 'ref', ref: 'e7' }])
  })

  it('refuses a point anywhere but alone, since a point has no inside', () => {
    expect(() => parseTargetChain('css=.x >> 10,20')).toThrow(/point/)
  })
})

describe('formatNode', () => {
  it('writes the reference, role and quoted name, indented by depth', () => {
    expect(formatNode({ ref: 'e3', role: 'button', name: 'New note', states: [], depth: 2 })).toBe(
      '    [e3] button "New note"'
    )
  })

  it('lists states after the name', () => {
    expect(formatNode({ ref: 'e4', role: 'treeitem', name: 'Projects', states: ['selected', 'draggable'], depth: 0 })).toBe(
      '[e4] treeitem "Projects" (selected, draggable)'
    )
  })

  it('leaves out a missing name and a missing reference', () => {
    expect(formatNode({ role: 'dialog', name: '', states: [], depth: 0 })).toBe('dialog')
  })

  it('keeps a name to one line and cuts a long one short', () => {
    const line = formatNode({ ref: 'e1', role: 'text', name: `say "hi"\nthere ${'x'.repeat(200)}`, states: [], depth: 0 })
    expect(line).toContain('"say \\"hi\\" there ')
    expect(line.length).toBeLessThan(110)
    expect(line.endsWith('…"')).toBe(true)
  })
})

describe('pointIn', () => {
  const rect = { x: 100, y: 200, width: 80, height: 20 }

  it('aims at the centre by default', () => {
    expect(pointIn(rect, 'center')).toEqual({ x: 140, y: 210 })
  })

  it('aims just inside an edge, for drop zones that split an element', () => {
    expect(pointIn(rect, 'top')).toEqual({ x: 140, y: 204 })
    expect(pointIn(rect, 'bottom')).toEqual({ x: 140, y: 216 })
    expect(pointIn(rect, 'left')).toEqual({ x: 104, y: 210 })
    expect(pointIn(rect, 'right')).toEqual({ x: 176, y: 210 })
  })
})
