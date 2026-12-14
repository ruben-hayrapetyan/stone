import type { CanvasData } from '@shared/types'

/** The cards and the arrows chosen on a board, named apart, as a file may give a card and an arrow one id. */
export interface Chosen {
  cards: readonly string[]
  arrows: readonly string[]
}

/**
 * Deleting cards and arrows on a canvas, and putting them back from the toast's Undo
 * (decision 181). A line with a missing end is invisible but stays in the
 * file, so every line that touched a deleted card goes with it. An arrow can be
 * chosen alone, as deleting one of its cards took the card's other arrows too
 * (decision 573).
 */
export function removeCards(data: CanvasData, chosen: Chosen): { kept: CanvasData; removed: CanvasData } {
  const gone = new Set(chosen.cards)
  const arrows = new Set(chosen.arrows)
  const goes = (edge: CanvasData['edges'][number]): boolean =>
    arrows.has(edge.id) || gone.has(edge.fromNode) || gone.has(edge.toNode)
  return {
    kept: { nodes: data.nodes.filter((node) => !gone.has(node.id)), edges: data.edges.filter((edge) => !goes(edge)) },
    removed: { nodes: data.nodes.filter((node) => gone.has(node.id)), edges: data.edges.filter(goes) }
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

export function removalMessage(cards: number, arrows: number): string {
  const counted = (count: number, one: string): string => `${count} ${one}${count === 1 ? '' : 's'}`
  const parts = [cards > 0 && counted(cards, 'card'), arrows > 0 && counted(arrows, 'arrow')].filter(Boolean)
  return `${parts.join(' and ')} deleted.`
}
