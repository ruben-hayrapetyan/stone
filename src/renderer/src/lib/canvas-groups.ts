/**
 * A move on the canvas: which cards it takes along and where each goes (decision 326). A group in Obsidian carries
 * the cards inside it, but only its frame moved here, so the cards a layout made in Obsidian kept in it were left
 * behind. And each moved card snapped to the grid on its own, so cards off the grid, as Obsidian places them,
 * shifted against each other by up to half a step.
 */
import type { CanvasNode } from '@shared/types'

export interface Place {
  x: number
  y: number
}

function within(inner: CanvasNode, outer: CanvasNode): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  )
}

/** The cards held, then every card wholly inside a group held, each once and in the canvas's order. */
export function carried(held: readonly string[], nodes: readonly CanvasNode[]): string[] {
  const groups = nodes.filter((node) => node.type === 'group' && held.includes(node.id))
  const inside = nodes.filter((node) => !held.includes(node.id) && groups.some((group) => within(node, group)))
  return [...held, ...inside.map((node) => node.id)]
}

/** Where a card goes: shifted as far as the held card, `lead`, moved to land on the grid. */
export function movedTo(origin: Place, lead: Place, dx: number, dy: number, grid: number): Place {
  const shift = (from: number, by: number): number => Math.round((from + by) / grid) * grid - from
  return { x: origin.x + shift(lead.x, dx), y: origin.y + shift(lead.y, dy) }
}

const area = (node: CanvasNode): number => node.width * node.height

/**
 * The order a canvas draws in: its groups first, a larger beneath a smaller, then the rest in the file's order. They
 * were drawn in the file's order, so a group listed after the cards it holds, as one made around them is, covered
 * them and took their clicks (decision 327).
 */
export function drawingOrder(nodes: readonly CanvasNode[]): CanvasNode[] {
  const groups = nodes.filter((node) => node.type === 'group').sort((a, b) => area(b) - area(a))
  return [...groups, ...nodes.filter((node) => node.type !== 'group')]
}

/**
 * Whether any card a move carried stands somewhere other than where it started. A click on a card is a move that went
 * nowhere, and saving it rewrote the board's file, Obsidian's layout and all, at every click (third audit,
 * canvas-views 6).
 */
export function placesMoved(origins: ReadonlyMap<string, Place>, nodes: readonly ({ id: string } & Place)[]): boolean {
  return nodes.some((node) => {
    const origin = origins.get(node.id)
    return origin !== undefined && (origin.x !== node.x || origin.y !== node.y)
  })
}
