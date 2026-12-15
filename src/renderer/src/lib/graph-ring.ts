import type { GraphData, GraphNode } from '@shared/types'

/** The most notes the local graph rings round the note in front: past this the ring reads as one solid disc. */
export const RING_MOST = 60

/**
 * The notes to ring round the one in front, nearest first, and how many more there are. Two links out from an index
 * note is the whole vault, which drawn whole was a white disc with the note's dot in it (decision 653); the nearest
 * are the ones a neighbourhood is about. A note that cannot be reached from the one in front comes last.
 */
export function ringNodes(graph: GraphData, centre: string, most: number): { shown: GraphNode[]; more: number } {
  const distance = distancesFrom(graph, centre)
  const far = (node: GraphNode): number => distance.get(node.relPath) ?? Infinity
  const others = graph.nodes
    .filter((node) => node.relPath !== centre)
    .map((node, order) => ({ node, order }))
    .sort((a, b) => far(a.node) - far(b.node) || a.order - b.order)
    .map(({ node }) => node)
  return { shown: others.slice(0, most), more: Math.max(0, others.length - most) }
}

/** How many links each note is from `centre`, following links both ways. */
function distancesFrom(graph: GraphData, centre: string): Map<string, number> {
  const neighbours = new Map<string, string[]>()
  const link = (a: string, b: string): void => {
    const known = neighbours.get(a)
    if (known) known.push(b)
    else neighbours.set(a, [b])
  }
  for (const { source, target } of graph.edges) {
    link(source, target)
    link(target, source)
  }
  const distance = new Map<string, number>([[centre, 0]])
  let frontier = [centre]
  for (let step = 1; frontier.length > 0; step++) {
    const next: string[] = []
    for (const at of frontier) {
      for (const neighbour of neighbours.get(at) ?? []) {
        if (distance.has(neighbour)) continue
        distance.set(neighbour, step)
        next.push(neighbour)
      }
    }
    frontier = next
  }
  return distance
}
