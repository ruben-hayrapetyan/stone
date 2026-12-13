/**
 * A canvas's cards after files move (decision 212). A file card names its file by its path in the vault, so a
 * rename or a move that rewrote every link in the notes left the card pointing at nothing.
 */
import { nameKey } from './link-index'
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

/**
 * The note a card names, found as a link finds one: at its path, or else by its path in another case, and with or
 * without its `.md`. By its exact path alone, a card written `trips/keep` for `Trips/Keep.md`, or left in the old case
 * by a folder renamed outside Stone, said "This note is no longer in the vault." (decision 454).
 */
export function cardNote<Note extends { relPath: string }>(notes: Note[], file: string): Note | undefined {
  const relPath = /\.md$/i.test(file) ? file : `${file}.md`
  const key = nameKey(relPath)
  return notes.find((note) => note.relPath === relPath) ?? notes.find((note) => nameKey(note.relPath) === key)
}

/**
 * Where a card goes when files move: where its own file went, or else where the note it finds went, so a card that
 * finds its note in another case or without `.md` keeps it through a rename (decision 462); null when it stays.
 */
export function movedCard(
  file: string,
  notes: { relPath: string }[],
  moves: ReadonlyMap<string, string>,
  folder: { from: string; to: string } | null = null
): string | null {
  const own = movedPath(file, moves, folder)
  if (own !== null) return own
  const note = cardNote(notes, file)
  return note ? movedPath(note.relPath, moves, folder) : null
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
