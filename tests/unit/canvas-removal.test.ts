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
    const { kept, removed } = removeCards(board, { cards: ['b'], arrows: [] })
    expect(kept).toEqual({ nodes: [card('a'), card('c')], edges: [line('ca', 'c', 'a')] })
    expect(removed).toEqual({ nodes: [card('b')], edges: [line('ab', 'a', 'b'), line('bc', 'b', 'c')] })
  })

  it('takes out a chosen arrow alone, and leaves its cards and the other arrows (third audit, canvas-views 7)', () => {
    const { kept, removed } = removeCards(board, { cards: [], arrows: ['ab'] })
    expect(kept).toEqual({ nodes: board.nodes, edges: [line('bc', 'b', 'c'), line('ca', 'c', 'a')] })
    expect(removed).toEqual({ nodes: [], edges: [line('ab', 'a', 'b')] })
    const back = restoreCards(kept, removed)
    expect(back.edges).toEqual([line('bc', 'b', 'c'), line('ca', 'c', 'a'), line('ab', 'a', 'b')])
  })

  it('takes out only the arrow named, when a card shares its id', () => {
    const shared: CanvasData = { nodes: [card('x'), card('y')], edges: [line('x', 'x', 'y')] }
    expect(removeCards(shared, { cards: [], arrows: ['x'] }).kept).toEqual({ nodes: shared.nodes, edges: [] })
  })

  it('leaves the canvas as it was when no card is named', () => {
    expect(removeCards(board, { cards: [], arrows: [] })).toEqual({ kept: board, removed: { nodes: [], edges: [] } })
  })
})

describe('restoreCards', () => {
  it('puts the removed cards and lines back', () => {
    const { kept, removed } = removeCards(board, { cards: ['a', 'b'], arrows: [] })
    const back = restoreCards(kept, removed)
    expect(back.nodes.map((node) => node.id).sort()).toEqual(['a', 'b', 'c'])
    expect(back.edges.map((edge) => edge.id).sort()).toEqual(['ab', 'bc', 'ca'])
  })

  it('keeps what changed on the canvas since the cards were removed', () => {
    const { kept, removed } = removeCards(board, { cards: ['b'], arrows: [] })
    const since: CanvasData = { nodes: [card('a', 'edited'), card('c'), card('d')], edges: [...kept.edges, line('cd', 'c', 'd')] }
    const back = restoreCards(since, removed)
    expect(back.nodes).toEqual([card('a', 'edited'), card('c'), card('d'), card('b')])
    expect(back.edges.map((edge) => edge.id)).toEqual(['ca', 'cd', 'ab', 'bc'])
  })

  it('leaves out a line whose other end has gone since', () => {
    const { removed } = removeCards(board, { cards: ['b'], arrows: [] })
    const back = restoreCards({ nodes: [card('c')], edges: [] }, removed)
    expect(back).toEqual({ nodes: [card('c'), card('b')], edges: [line('bc', 'b', 'c')] })
  })

  it('does not add a card or line twice when undone again', () => {
    const { kept, removed } = removeCards(board, { cards: ['b'], arrows: [] })
    const once = restoreCards(kept, removed)
    expect(restoreCards(once, removed)).toEqual(once)
  })
})

describe('removalMessage', () => {
  it('counts the cards', () => {
    expect(removalMessage(1, 0)).toBe('1 card deleted.')
    expect(removalMessage(3, 0)).toBe('3 cards deleted.')
  })

  it('counts the arrows chosen, alone or after the cards', () => {
    expect(removalMessage(0, 1)).toBe('1 arrow deleted.')
    expect(removalMessage(0, 2)).toBe('2 arrows deleted.')
    expect(removalMessage(2, 1)).toBe('2 cards and 1 arrow deleted.')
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
    .chain((board) =>
      fc.record({
        nodes: fc.constant(board.nodes),
        edges: fc.constant(board.edges),
        chosen: fc.constant(board.chosen),
        arrows: fc.subarray(board.edges.map((edge) => edge.id))
      })
    )
  const sorted = (data: CanvasData): string[][] => [data.nodes.map((n) => n.id).sort(), data.edges.map((e) => e.id).sort()]

  it('leaves no line with a missing end, and restoring gives back the same cards and lines', () => {
    fc.assert(
      fc.property(canvas, ({ nodes, edges, chosen, arrows }) => {
        const data = { nodes, edges }
        const { kept, removed } = removeCards(data, { cards: chosen, arrows })
        expect(kept.edges.some((edge) => arrows.includes(edge.id))).toBe(false)
        const left = new Set(kept.nodes.map((node) => node.id))
        expect(kept.edges.every((edge) => left.has(edge.fromNode) && left.has(edge.toNode))).toBe(true)
        expect(kept.nodes.some((node) => chosen.includes(node.id))).toBe(false)
        expect(sorted(restoreCards(kept, removed))).toEqual(sorted(data))
      })
    )
  })
})
