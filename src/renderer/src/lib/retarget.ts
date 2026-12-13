/**
 * Keeping what is open in step with a note or folder that moved on disk.
 *
 * A tab that still names the old path goes on saving there, so the next edit
 * re-creates the old file and the note splits in two. Every tab, every tab's
 * history and every open document follows the move instead, with unsaved text
 * kept.
 */
import type { Doc, Pane } from '../store'
import type { ClosedTab } from './tab-moves'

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

/**
 * A move that carries what is open by its whole path too, a code or text file such as `doc:/vault/Proj/tool.py`, when
 * it is in the vault (`vaultFiles` is that prefix) and in the moved folder: its tab kept the old path, and its typing
 * could not be saved (decision 467). Notes, named by their vault paths, move as before.
 */
export function movingFiles(move: (relPath: string) => string, vaultFiles: string | null): (target: string) => string {
  return (target) => {
    if (vaultFiles === null || !target.startsWith(vaultFiles)) return move(target)
    return `${vaultFiles}${move(target.slice(vaultFiles.length))}`
  }
}

/**
 * Whether a tab's target is inside `folder`: a note by its vault path, or a code or text file open by its whole path
 * in the vault (`vaultFiles` is that prefix). A folder sent to the trash closed its notes' tabs and passed the files
 * by, which stayed open on a file in the trash (decision 476).
 */
export function inFolder(target: string, folder: string, vaultFiles: string | null): boolean {
  if (target.startsWith(`${folder}/`)) return true
  return vaultFiles !== null && target.startsWith(`${vaultFiles}${folder}/`)
}

/**
 * The closed tabs after a move, each with its history where it went, so Reopen closed tab finds the note under its new
 * name rather than taking it for gone (decision 461). The same list when none of them moved.
 */
export function movedClosedTabs(closed: ClosedTab[], move: (relPath: string) => string): ClosedTab[] {
  const moved = closed.map((entry) => {
    const relPath = move(entry.relPath)
    const history = entry.history.map((place) => ({ ...place, relPath: move(place.relPath) }))
    const changed = relPath !== entry.relPath || history.some((place, i) => place.relPath !== entry.history[i].relPath)
    return changed ? { ...entry, relPath, history } : entry
  })
  return moved.some((entry, i) => entry !== closed[i]) ? moved : closed
}

/** The favourites after a move, each where it went (decision 162), or null when none of them moved. */
export function movedFavorites(favorites: string[], move: (relPath: string) => string): string[] | null {
  const moved = favorites.map(move)
  return moved.some((relPath, i) => relPath !== favorites[i]) ? moved : null
}
