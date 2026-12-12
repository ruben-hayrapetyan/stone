/**
 * A canvas draws its groups beneath its cards, a larger group beneath a smaller one, as Obsidian does (PROGRESS.md
 * decision 327). Cards were drawn in the file's order, so a group listed after the cards it holds, as one made
 * around them is, covered them and took their clicks.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { drawingOrder } from '../../src/renderer/src/lib/canvas-groups'
import type { CanvasNode } from '../../src/shared/types'

const card = (id: string): CanvasNode =>
  ({ id, type: 'text', text: id, x: 0, y: 0, width: 100, height: 60 }) as CanvasNode
const group = (id: string, width: number, height: number): CanvasNode =>
  ({ id, type: 'group', label: id, x: 0, y: 0, width, height }) as CanvasNode
const ids = (nodes: CanvasNode[]): string[] => nodes.map((node) => node.id)

describe('the order a canvas draws in (decision 327)', () => {
  it('puts a group beneath the cards listed before it', () => {
    expect(ids(drawingOrder([card('a'), group('g', 400, 300)]))).toEqual(['g', 'a'])
    expect(ids(drawingOrder([card('a'), group('g', 400, 300), card('b')]))).toEqual(['g', 'a', 'b'])
  })

  it('puts a larger group beneath a smaller one, and equal ones in the file’s order', () => {
    const nested = [group('inner', 200, 100), group('outer', 800, 600), card('a')]
    expect(ids(drawingOrder(nested))).toEqual(['outer', 'inner', 'a'])
    expect(ids(drawingOrder([group('one', 200, 100), group('two', 100, 200)]))).toEqual(['one', 'two'])
  })

  it('keeps a canvas of cards alone in the file’s order', () => {
    expect(ids(drawingOrder([card('c'), card('a'), card('b')]))).toEqual(['c', 'a', 'b'])
  })
})

describe('the order a canvas draws in, for any cards and groups (decision 327)', () => {
  const node = fc.oneof(
    fc.integer({ min: 1, max: 9 }).map((size) => ({ kind: 'group' as const, size })),
    fc.constant({ kind: 'card' as const, size: 0 })
  )

  it('draws every node once, the groups first from the largest, the cards after in the file’s order', () => {
    fc.assert(
      fc.property(fc.array(node, { maxLength: 12 }), (kinds) => {
        const nodes = kinds.map((k, i) => (k.kind === 'group' ? group(`n${i}`, k.size * 100, 100) : card(`n${i}`)))
        const drawn = drawingOrder(nodes)
        expect([...ids(drawn)].sort()).toEqual([...ids(nodes)].sort())
        const groups = drawn.filter((n) => n.type === 'group')
        expect(drawn.slice(0, groups.length)).toEqual(groups)
        expect(groups.map((g) => g.width)).toEqual([...groups.map((g) => g.width)].sort((a, b) => b - a))
        expect(ids(drawn.slice(groups.length))).toEqual(ids(nodes.filter((n) => n.type !== 'group')))
      })
    )
  })
})
