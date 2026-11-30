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
