/** Where a canvas arrow runs: the sides it leaves and meets its cards by, and its curve. */
import type { CanvasEdge, CanvasNode, CanvasSide } from '@shared/types'

export interface Point {
  x: number
  y: number
}

/** The middle of a card's side, where an arrow meets it. */
export function anchor(node: CanvasNode, side: CanvasSide): Point {
  switch (side) {
    case 'top':
      return { x: node.x + node.width / 2, y: node.y }
    case 'bottom':
      return { x: node.x + node.width / 2, y: node.y + node.height }
    case 'left':
      return { x: node.x, y: node.y + node.height / 2 }
    default:
      return { x: node.x + node.width, y: node.y + node.height / 2 }
  }
}

/**
 * Pick the pair of sides that gives the shortest, least-crossing edge.
 * Used when an edge does not say which sides it attaches to, which is legal
 * in the JSON Canvas spec and common in hand-written files.
 */
export function bestSides(a: CanvasNode, b: CanvasNode): { from: CanvasSide; to: CanvasSide } {
  const dx = b.x + b.width / 2 - (a.x + a.width / 2)
  const dy = b.y + b.height / 2 - (a.y + a.height / 2)
  if (Math.abs(dx) > Math.abs(dy)) {
    return dx > 0 ? { from: 'right', to: 'left' } : { from: 'left', to: 'right' }
  }
  return dy > 0 ? { from: 'bottom', to: 'top' } : { from: 'top', to: 'bottom' }
}

/** A cubic curve that leaves each end perpendicular to its side: its start, its two control points and its end. */
export function edgeCurve(from: Point, to: Point, fromSide: CanvasSide, toSide: CanvasSide): [Point, Point, Point, Point] {
  const reach = Math.max(40, Math.hypot(to.x - from.x, to.y - from.y) * 0.4)
  const out = (side: CanvasSide, p: Point): Point => {
    if (side === 'left') return { x: p.x - reach, y: p.y }
    if (side === 'right') return { x: p.x + reach, y: p.y }
    if (side === 'top') return { x: p.x, y: p.y - reach }
    return { x: p.x, y: p.y + reach }
  }
  return [from, out(fromSide, from), out(toSide, to), to]
}

export function edgePath(from: Point, to: Point, fromSide: CanvasSide, toSide: CanvasSide): string {
  const [start, c1, c2, end] = edgeCurve(from, to, fromSide, toSide)
  return `M ${start.x} ${start.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${end.x} ${end.y}`
}

/** Halfway along the curve, where its label is drawn; the label was read and never shown (decision 318). */
export function edgeMiddle(from: Point, to: Point, fromSide: CanvasSide, toSide: CanvasSide): Point {
  const [start, c1, c2, end] = edgeCurve(from, to, fromSide, toSide)
  return { x: (start.x + 3 * c1.x + 3 * c2.x + end.x) / 8, y: (start.y + 3 * c1.y + 3 * c2.y + end.y) / 8 }
}

/**
 * Which ends of an arrow have a head: as its file asks, and as JSON Canvas leaves them when it says nothing, the
 * start bare and the end pointed. Every arrow pointed at its end alone, so a plain line read as a direction and a
 * two-way arrow as one-way (decision 319).
 */
export function arrowEnds(edge: CanvasEdge): { start: boolean; end: boolean } {
  return { start: edge.fromEnd === 'arrow', end: edge.toEnd !== 'none' }
}
