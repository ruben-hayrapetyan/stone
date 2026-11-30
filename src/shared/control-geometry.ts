export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export type Aim = 'center' | 'top' | 'bottom' | 'left' | 'right'

/**
 * Where in an element to aim. The edges are for drop targets that read the
 * pointer's position, such as a tree row that means "before" near its top.
 */
export function pointIn(rect: Rect, aim: Aim): { x: number; y: number } {
  const insetX = Math.min(4, rect.width / 4)
  const insetY = Math.min(4, rect.height / 4)
  const cx = Math.round(rect.x + rect.width / 2)
  const cy = Math.round(rect.y + rect.height / 2)
  switch (aim) {
    case 'top':
      return { x: cx, y: Math.round(rect.y + insetY) }
    case 'bottom':
      return { x: cx, y: Math.round(rect.y + rect.height - insetY) }
    case 'left':
      return { x: Math.round(rect.x + insetX), y: cy }
    case 'right':
      return { x: Math.round(rect.x + rect.width - insetX), y: cy }
    default:
      return { x: cx, y: cy }
  }
}

/** The overlap of two rectangles, or null when no pointer could land in it. */
export function intersect(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x)
  const y = Math.max(a.y, b.y)
  const width = Math.min(a.x + a.width, b.x + b.width) - x
  const height = Math.min(a.y + a.height, b.y + b.height) - y
  return width >= 1 && height >= 1 ? { x, y, width, height } : null
}

/** The part of a rectangle left after every clip: the window, and each ancestor that scrolls or hides overflow. */
export function visiblePart(rect: Rect, clips: Rect[]): Rect | null {
  let part: Rect | null = rect.width >= 1 && rect.height >= 1 ? rect : null
  for (const clip of clips) part = part && intersect(part, clip)
  return part
}

/**
 * The points worth trying, best first. A centre click tries each line box of
 * the element before the middle of its whole box, because the box of a link
 * that wraps is mostly empty space. Edges are for drop targets, and only make
 * sense on the box.
 */
export function aimPoints(box: Rect, lines: Rect[], clips: Rect[], aim: Aim): { x: number; y: number }[] {
  const visibleBox = visiblePart(box, clips)
  if (aim !== 'center') return visibleBox ? [pointIn(visibleBox, aim)] : []
  const parts = [...lines.map((line) => visiblePart(line, clips)), visibleBox]
  const points: { x: number; y: number }[] = []
  for (const part of parts) {
    if (!part) continue
    const point = pointIn(part, 'center')
    if (!points.some((p) => p.x === point.x && p.y === point.y)) points.push(point)
  }
  return points
}
