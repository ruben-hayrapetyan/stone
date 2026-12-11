/**
 * The parts of the window F6 moves the keyboard between, as VS Code's F6 does
 * (decision 125): the file tree, the note, the terminal under it (decision 175),
 * the side panel and the status bar, in the order they sit on screen. Shift+F6
 * goes the other way.
 */

export type Region = 'tree' | 'note' | 'terminal' | 'panel' | 'status'

export const REGIONS: readonly Region[] = ['tree', 'note', 'terminal', 'panel', 'status']

/**
 * Where F6 goes from `from`, among the regions on screen; null with none. From
 * outside them all it starts at the first, or the last going backwards. A region
 * that has just been hidden still counts as a place to move on from.
 */
export function nextRegion(from: Region | null, shown: readonly Region[], backwards = false): Region | null {
  const ring = REGIONS.filter((region) => shown.includes(region))
  if (ring.length === 0) return null
  if (from === null) return backwards ? ring[ring.length - 1] : ring[0]
  const start = REGIONS.indexOf(from)
  const step = backwards ? -1 : 1
  // How many steps away a region is going this way; the region itself is a whole lap away.
  const distance = (region: Region): number =>
    ((REGIONS.indexOf(region) - start) * step + REGIONS.length - 1) % REGIONS.length + 1
  return ring.reduce((nearest, region) => (distance(region) < distance(nearest) ? region : nearest))
}
