/**
 * A canvas's cards after files move (decision 212). A file card names its file by its path in the vault, so a
 * rename or a move that rewrote every link in the notes left the card pointing at nothing.
 */
import type { CanvasData } from './types'

/** Where a file went: its own entry in the moves, or its place under the moved folder; null when it stayed. */
export function movedPath(
  file: string,
  moves: ReadonlyMap<string, string>,
  folder: { from: string; to: string } | null = null
): string | null {
  const own = moves.get(file)
  if (own !== undefined) return own
  if (folder && file.startsWith(`${folder.from}/`)) return `${folder.to}${file.slice(folder.from.length)}`
  return null
}

/** The canvas with each card that shows a moved file pointing at its new place, or null when none does. */
export function retargetCards(canvas: CanvasData, movedTo: (file: string) => string | null): CanvasData | null {
  let changed = false
  const nodes = canvas.nodes.map((node) => {
    if (node.type !== 'file') return node
    const next = movedTo(node.file)
    if (next === null || next === node.file) return node
    changed = true
    return { ...node, file: next }
  })
  return changed ? { ...canvas, nodes } : null
}
