export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** How far to look before giving up and using the spot asked for. */
const MAX_STEPS = 100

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
