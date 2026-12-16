/** A window's place and size, as saved when it last moved or closed, whether it filled the screen, and its zoom. */
export interface WindowPlace {
  width: number
  height: number
  x?: number
  y?: number
  maximized?: boolean
  fullScreen?: boolean
  /** View › Zoom In and Zoom Out's level, forgotten at relaunch before decision 681. */
  zoomLevel?: number
}

/** How far down and right a new window opens from the one already open, about a title bar's height. */
export const CASCADE_STEP = 28

/**
 * Where a new window opens: where the last window was saved when none is open, full screen if it was. With a window
 * open it opens a step down and right of it, at the saved size and never full screen, as macOS staggers new windows:
 * made from the one saved place, File › New window opened exactly over the first and hid it (decision 667).
 */
export function placeNewWindow(saved: WindowPlace, open: { x: number; y: number } | null): WindowPlace {
  if (!open) return saved
  return { ...saved, x: open.x + CASCADE_STEP, y: open.y + CASCADE_STEP, fullScreen: false }
}
