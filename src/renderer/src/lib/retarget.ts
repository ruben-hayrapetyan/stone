/**
 * Keeping what is open in step with a note or folder that moved on disk.
 *
 * A tab that still names the old path goes on saving there, so the next edit
 * re-creates the old file and the note splits in two. Every tab, every tab's
 * history and every open document follows the move instead, with unsaved text
 * kept.
 */
import type { Doc, Pane } from '../store'

export type Move = { kind: 'note' | 'folder'; from: string; to: string }

/** Where a path ends up after a move: the moved note itself, or anything inside the moved folder. */
export function movePath(move: Move): (relPath: string) => string {
  if (move.kind === 'note') return (relPath) => (relPath === move.from ? move.to : relPath)
  const prefix = `${move.from}/`
  return (relPath) => (relPath.startsWith(prefix) ? `${move.to}/${relPath.slice(prefix.length)}` : relPath)
}

export interface OpenNotes {
  panes: Pane[]
  docs: Record<string, Doc>
  activeRelPath: string | null
}

export function retargetOpenNotes(open: OpenNotes, move: (relPath: string) => string): OpenNotes {
  const panes = open.panes.map((pane) => ({
    ...pane,
    tabs: pane.tabs.map((tab) => {
      const relPath = move(tab.relPath)
      const history = tab.history.map((place) => ({ ...place, relPath: move(place.relPath) }))
      const changed = relPath !== tab.relPath || history.some((place, i) => place.relPath !== tab.history[i].relPath)
      return changed ? { ...tab, relPath, history } : tab
    })
  }))
  const docs = Object.fromEntries(Object.entries(open.docs).map(([relPath, doc]) => [move(relPath), doc]))
  return { panes, docs, activeRelPath: open.activeRelPath === null ? null : move(open.activeRelPath) }
}

/**
 * The moved notes still holding typing not yet saved, by their new paths. Their
 * saves were queued under the old ones and find nothing there once the move is
 * done, so the typing would stay in the editor unwritten (decision 129).
 */
export function movedUnsaved(docs: Record<string, Pick<Doc, 'dirty'>>, move: (relPath: string) => string): string[] {
  return Object.keys(docs)
    .filter((relPath) => docs[relPath].dirty && move(relPath) !== relPath)
    .map(move)
}

/** The favourites after a move, each where it went (decision 162), or null when none of them moved. */
export function movedFavorites(favorites: string[], move: (relPath: string) => string): string[] | null {
  const moved = favorites.map(move)
  return moved.some((relPath, i) => relPath !== favorites[i]) ? moved : null
}
