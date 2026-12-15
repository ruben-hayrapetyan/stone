import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ringNodes } from '../../src/renderer/src/lib/graph-ring'
import type { GraphData } from '../../src/shared/types'

const node = (relPath: string) => ({ relPath, title: relPath, degree: 0, tags: [] })
const graphOf = (edges: [string, string][]): GraphData => {
  const names = [...new Set(edges.flat())].sort()
  return { nodes: names.map(node), edges: edges.map(([source, target]) => ({ source, target })) }
}

describe('ringNodes', () => {
  it('rings every note round the one in front when there are few', () => {
    const ring = ringNodes(graphOf([['me', 'a'], ['b', 'me']]), 'me', 60)
    expect(ring.shown.map((n) => n.relPath)).toEqual(['a', 'b'])
    expect(ring.more).toBe(0)
  })

  it('shows the nearest notes first and counts the ones left out, so a hub reads as a hub (decision 653)', () => {
    const edges: [string, string][] = [['me', 'hub']]
    for (let i = 0; i < 10; i++) edges.push(['hub', `far${i}`])
    edges.push(['me', 'near'])
    const ring = ringNodes(graphOf(edges), 'me', 4)
    expect(ring.shown.map((n) => n.relPath)).toEqual(['hub', 'near', 'far0', 'far1'])
    expect(ring.more).toBe(8)
  })

  it('puts a note it cannot reach from the one in front last', () => {
    const graph = graphOf([['me', 'a']])
    graph.nodes.push(node('alone'))
    expect(ringNodes(graph, 'me', 60).shown.map((n) => n.relPath)).toEqual(['a', 'alone'])
    expect(ringNodes({ nodes: [node('me'), node('alone')], edges: [] }, 'me', 60).shown).toEqual([node('alone')])
  })
})

describe('ringNodes, for any graph', () => {
  it('shows at most the most, never the one in front, and counts the rest', () => {
    const names = ['me', 'a', 'b', 'c', 'd', 'e', 'f']
    const edge = fc.tuple(fc.constantFrom(...names), fc.constantFrom(...names))
    fc.assert(
      fc.property(fc.array(edge, { maxLength: 15 }), fc.nat(8), (edges, most) => {
        const graph = graphOf([['me', 'a'], ...edges])
        const ring = ringNodes(graph, 'me', most)
        const others = graph.nodes.filter((n) => n.relPath !== 'me')
        expect(ring.shown.length).toBe(Math.min(most, others.length))
        expect(ring.shown.some((n) => n.relPath === 'me')).toBe(false)
        expect(ring.shown.length + ring.more).toBe(others.length)
      })
    )
  })
})
