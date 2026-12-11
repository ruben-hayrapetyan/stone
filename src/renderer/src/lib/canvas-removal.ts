import type { CanvasData } from '@shared/types'

/**
 * Deleting cards on a canvas, and putting them back from the toast's Undo
 * (decision 181). A line with a missing end is invisible but stays in the
 * file, so every line that touched a deleted card goes with it.
 */
export function removeCards(data: CanvasData, ids: readonly string[]): { kept: CanvasData; removed: CanvasData } {
  const gone = new Set(ids)
  const touches = (edge: CanvasData['edges'][number]): boolean => gone.has(edge.fromNode) || gone.has(edge.toNode)
  return {
    kept: { nodes: data.nodes.filter((node) => !gone.has(node.id)), edges: data.edges.filter((edge) => !touches(edge)) },
    removed: { nodes: data.nodes.filter((node) => gone.has(node.id)), edges: data.edges.filter(touches) }
  }
}

/**
 * The canvas with removed cards and lines back. Undo can come after other edits,
 * so it adds to the canvas as it is now rather than returning to the old one;
 * a line whose other end has gone since stays out.
 */
export function restoreCards(data: CanvasData, removed: CanvasData): CanvasData {
  const nodeIds = new Set(data.nodes.map((node) => node.id))
  const nodes = [...data.nodes, ...removed.nodes.filter((node) => !nodeIds.has(node.id))]
  const present = new Set(nodes.map((node) => node.id))
  const edgeIds = new Set(data.edges.map((edge) => edge.id))
  const returning = removed.edges.filter(
    (edge) => !edgeIds.has(edge.id) && present.has(edge.fromNode) && present.has(edge.toNode)
  )
  return { nodes, edges: [...data.edges, ...returning] }
}

export function removalMessage(count: number): string {
  return `${count} ${count === 1 ? 'card' : 'cards'} deleted.`
}
