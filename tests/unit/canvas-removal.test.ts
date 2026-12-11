import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { CanvasData, CanvasEdge, CanvasNode } from '../../src/shared/types'
import { removalMessage, removeCards, restoreCards } from '../../src/renderer/src/lib/canvas-removal'

const card = (id: string, text = id): CanvasNode => ({ id, type: 'text', text, x: 0, y: 0, width: 250, height: 100 })
const line = (id: string, fromNode: string, toNode: string): CanvasEdge => ({ id, fromNode, fromSide: 'right', toNode, toSide: 'left' })

const board: CanvasData = {
  nodes: [card('a'), card('b'), card('c')],
  edges: [line('ab', 'a', 'b'), line('bc', 'b', 'c'), line('ca', 'c', 'a')]
}

describe('removeCards', () => {
  it('takes out the cards and every line that touched one', () => {
    const { kept, removed } = removeCards(board, ['b'])
    expect(kept).toEqual({ nodes: [card('a'), card('c')], edges: [line('ca', 'c', 'a')] })
    expect(removed).toEqual({ nodes: [card('b')], edges: [line('ab', 'a', 'b'), line('bc', 'b', 'c')] })
  })

  it('leaves the canvas as it was when no card is named', () => {
    expect(removeCards(board, [])).toEqual({ kept: board, removed: { nodes: [], edges: [] } })
  })
})

describe('restoreCards', () => {
  it('puts the removed cards and lines back', () => {
    const { kept, removed } = removeCards(board, ['a', 'b'])
    const back = restoreCards(kept, removed)
    expect(back.nodes.map((node) => node.id).sort()).toEqual(['a', 'b', 'c'])
    expect(back.edges.map((edge) => edge.id).sort()).toEqual(['ab', 'bc', 'ca'])
  })

  it('keeps what changed on the canvas since the cards were removed', () => {
    const { kept, removed } = removeCards(board, ['b'])
    const since: CanvasData = { nodes: [card('a', 'edited'), card('c'), card('d')], edges: [...kept.edges, line('cd', 'c', 'd')] }
    const back = restoreCards(since, removed)
    expect(back.nodes).toEqual([card('a', 'edited'), card('c'), card('d'), card('b')])
    expect(back.edges.map((edge) => edge.id)).toEqual(['ca', 'cd', 'ab', 'bc'])
  })

  it('leaves out a line whose other end has gone since', () => {
    const { removed } = removeCards(board, ['b'])
    const back = restoreCards({ nodes: [card('c')], edges: [] }, removed)
    expect(back).toEqual({ nodes: [card('c'), card('b')], edges: [line('bc', 'b', 'c')] })
  })

  it('does not add a card or line twice when undone again', () => {
    const { kept, removed } = removeCards(board, ['b'])
    const once = restoreCards(kept, removed)
    expect(restoreCards(once, removed)).toEqual(once)
  })
})

describe('removalMessage', () => {
  it('counts the cards', () => {
    expect(removalMessage(1)).toBe('1 card deleted.')
    expect(removalMessage(3)).toBe('3 cards deleted.')
  })
})

describe('removing and restoring cards, for any canvas', () => {
  const canvas = fc
    .uniqueArray(fc.constantFrom('a', 'b', 'c', 'd', 'e'), { minLength: 0, maxLength: 5 })
    .chain((nodeIds) =>
      fc.record({
        nodes: fc.constant(nodeIds.map((id) => card(id))),
        edges: nodeIds.length === 0
          ? fc.constant([])
          : fc
              .uniqueArray(fc.tuple(fc.constantFrom(...nodeIds), fc.constantFrom(...nodeIds)), { maxLength: 6, selector: ([from, to]) => `${from}${to}` })
              .map((pairs) => pairs.map(([from, to]) => line(`${from}${to}`, from, to))),
        chosen: fc.subarray(nodeIds)
      })
    )
  const sorted = (data: CanvasData): string[][] => [data.nodes.map((n) => n.id).sort(), data.edges.map((e) => e.id).sort()]

  it('leaves no line with a missing end, and restoring gives back the same cards and lines', () => {
    fc.assert(
      fc.property(canvas, ({ nodes, edges, chosen }) => {
        const data = { nodes, edges }
        const { kept, removed } = removeCards(data, chosen)
        const left = new Set(kept.nodes.map((node) => node.id))
        expect(kept.edges.every((edge) => left.has(edge.fromNode) && left.has(edge.toNode))).toBe(true)
        expect(kept.nodes.some((node) => chosen.includes(node.id))).toBe(false)
        expect(sorted(restoreCards(kept, removed))).toEqual(sorted(data))
      })
    )
  })
})
