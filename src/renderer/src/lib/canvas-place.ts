export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export interface View {
  x: number
  y: number
  zoom: number
}

/** How far to look before giving up and using the spot asked for. */
const MAX_STEPS = 100

/** The least zoom the canvas allows. */
export const MIN_ZOOM = 0.2

/** Room left around a board fitted to the screen. */
const MARGIN = 40

function covers(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

/**
 * Where a new card goes: the spot asked for, the middle of the view, or a step down and right of it at a time
 * until it covers no card. Put straight in the middle, a second card added without panning hid the first
 * (decision 200).
 */
export function freeSpot(cards: Box[], wanted: Box, step: number): { x: number; y: number } {
  for (let i = 0; i <= MAX_STEPS; i++) {
    const spot = { ...wanted, x: wanted.x + i * step, y: wanted.y + i * step }
    if (!cards.some((card) => covers(spot, card))) return { x: spot.x, y: spot.y }
  }
  return { x: wanted.x, y: wanted.y }
}

/**
 * Where a board opens: at the origin at full size, as boards always have, when that shows every card; otherwise
 * centred on its cards, zoomed out as far as they need. Opened at the origin, a board from Obsidian whose cards lay
 * above and left of it showed an empty screen (decision 431).
 */
export function openingView(cards: Box[], screen: { width: number; height: number }): View {
  const origin = { x: 0, y: 0, zoom: 1 }
  if (cards.length === 0) return origin
  const left = Math.min(...cards.map((card) => card.x))
  const top = Math.min(...cards.map((card) => card.y))
  const right = Math.max(...cards.map((card) => card.x + card.width))
  const bottom = Math.max(...cards.map((card) => card.y + card.height))
  if (left >= 0 && top >= 0 && right <= screen.width && bottom <= screen.height) return origin
  const fit = Math.min((screen.width - 2 * MARGIN) / (right - left), (screen.height - 2 * MARGIN) / (bottom - top))
  const zoom = Math.min(1, Math.max(MIN_ZOOM, fit))
  return {
    x: (screen.width - (right - left) * zoom) / 2 - left * zoom,
    y: (screen.height - (bottom - top) * zoom) / 2 - top * zoom,
    zoom
  }
}
