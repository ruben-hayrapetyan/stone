/**
 * Where a hidden copy of Stone puts its window (PROGRESS.md decision 111).
 * Invisible and click-through is not enough on macOS: the pointer passing
 * over the window still reaches its page as mouse moves. A window that lies on
 * no display is one the pointer can never be over.
 */

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface Size {
  width: number
  height: number
}

// Clear of the leftmost display's edge, so no rounding puts a pixel on it.
const GAP = 100

export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

/** A spot left of every display, level with the highest one. */
export function outsideDisplays(displays: Rect[], size: Size): { x: number; y: number } {
  const left = Math.min(0, ...displays.map((display) => display.x))
  const top = Math.min(0, ...displays.map((display) => display.y))
  return { x: left - size.width - GAP, y: top }
}
