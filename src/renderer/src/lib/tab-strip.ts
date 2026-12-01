/**
 * The tab strip when there are more tabs than fit. It scrolls sideways with no
 * scrollbar, and a mouse wheel only scrolls up and down, so the tabs past the
 * edge could not be reached with it. As in VS Code, a wheel over the strip
 * moves along it, and each end fades only while tabs are hidden past it.
 */

/** How far one line of a wheel that counts in lines moves, about a line of text. */
export const LINE_PX = 16

const LINES = 1
const PAGES = 2

// Zoom leaves scroll positions a fraction of a pixel off the ends.
const SLACK_PX = 1

export interface Wheel {
  deltaX: number
  deltaY: number
  deltaMode: number
}

/** Pixels to scroll the strip along for this wheel, or null to leave it to the browser. */
export function wheelAlongStrip(wheel: Wheel, stripWidth: number): number | null {
  if (wheel.deltaY === 0 || Math.abs(wheel.deltaX) >= Math.abs(wheel.deltaY)) return null
  if (wheel.deltaMode === LINES) return wheel.deltaY * LINE_PX
  if (wheel.deltaMode === PAGES) return wheel.deltaY * stripWidth
  return wheel.deltaY
}

/** Which ends of the strip have tabs hidden past them. */
export function hiddenSides(strip: { scrollLeft: number; clientWidth: number; scrollWidth: number }): {
  left: boolean
  right: boolean
} {
  return {
    left: strip.scrollLeft > SLACK_PX,
    right: strip.scrollLeft + strip.clientWidth < strip.scrollWidth - SLACK_PX
  }
}
