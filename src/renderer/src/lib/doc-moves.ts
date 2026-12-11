import { movePath, type Move } from '@shared/path-move'

/**
 * Notes this window moved on disk (decision 169), told to what keeps something by a note's path: the editor,
 * which resumes a moved note's state under its new path, and the runs, which keep its blocks' output. Each
 * started again from nothing under the new path, so a rename lost the output and the undo history.
 */

type Moved = (relPath: string) => string
type Listener = (move: Move, moved: Moved) => void

const listeners = new Set<Listener>()
const earlier = new Map<string, string>()

/** Told before the tabs follow the move, so that each path open now is known by its new one. */
export function notesMoved(move: Move, open: string[]): void {
  const moved = movePath(move)
  for (const from of open) {
    const to = moved(from)
    if (to !== from) earlier.set(to, from)
  }
  for (const listener of listeners) listener(move, moved)
}

/** The path a note had before this window last moved it, if it did. */
export function earlierPath(relPath: string): string | undefined {
  return earlier.get(relPath)
}

export function onNotesMoved(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
