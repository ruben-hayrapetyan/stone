import { isDocTarget, useStone } from './store'
import { createMoveGate } from './lib/move-gate'

/**
 * A note deleted outside Stone, by another app or a sync, while it is open.
 *
 * The tab used to stay as it was, saying Saved, and the next keystroke wrote
 * the file back, undoing a deletion made on purpose elsewhere. Now the note is
 * marked: autosave stops for it, its tab and header say so, and it is written
 * again only when asked, with Save again or ⌘S. If the file comes back, as a
 * sync or a branch switched back can bring it, the mark goes, and typing held
 * while it was gone is saved then: a file that came back changed is kept as a
 * conflict copy, as for any change made outside Stone to a note holding typing
 * (decision 146). Before, the held save was never queued again and was lost.
 *
 * Stone's own renames and moves also remove a path. Those are told apart by
 * looking again a moment later, once a move has moved its open note to the new
 * path, and never while one is under way.
 */
const SETTLE_MS = 400
const moves = createMoveGate()

function setDeleted(relPath: string, deletedOnDisk: boolean): void {
  useStone.setState((state) =>
    state.docs[relPath] ? { docs: { ...state.docs, [relPath]: { ...state.docs[relPath], deletedOnDisk } } } : state
  )
}

/** Run a move Stone makes itself, so the paths it removes are not taken for deletions. */
export function movingOnDisk<T>(act: () => Promise<T>): Promise<T> {
  return moves.during(act)
}

/** Resolves once no move Stone makes is under way, for a note's save to write where the note went (decision 615). */
export function movesSettled(): Promise<void> {
  return moves.settled()
}

export function movesUnderWay(): boolean {
  return moves.underWay()
}

async function checkRemoved(relPath: string): Promise<void> {
  if (moves.underWay()) {
    setTimeout(() => void checkRemoved(relPath), SETTLE_MS)
    return
  }
  const doc = useStone.getState().docs[relPath]
  if (!doc || doc.deletedOnDisk) return
  const note = await window.stone.notes.get(relPath).catch(() => null)
  if (note === null && useStone.getState().docs[relPath]) setDeleted(relPath, true)
}

export function noteRemovedOnDisk(relPath: string): void {
  if (isDocTarget(relPath) || !useStone.getState().docs[relPath]) return
  setTimeout(() => void checkRemoved(relPath), SETTLE_MS)
}

export function noteBackOnDisk(relPath: string): void {
  const doc = useStone.getState().docs[relPath]
  if (!doc?.deletedOnDisk) return
  setDeleted(relPath, false)
  if (doc.dirty) void useStone.getState().saveDoc(relPath)
}

/** Write a deleted note's text back to its file; ⌘S on it does the same. */
export function saveAgain(relPath: string): Promise<void> {
  setDeleted(relPath, false)
  return useStone.getState().saveDoc(relPath)
}

/** Close every tab showing a deleted note, and let its text go. */
export function closeDeleted(relPath: string): void {
  const { panes, closeTabs } = useStone.getState()
  // From the last pane back, since closing one can fold a split away and renumber those after it.
  for (let index = panes.length - 1; index >= 0; index--) {
    const ids = panes[index].tabs.filter((tab) => tab.relPath === relPath).map((tab) => tab.id)
    if (ids.length > 0) closeTabs(index, ids)
  }
  useStone.setState((state) => {
    const docs = { ...state.docs }
    delete docs[relPath]
    return { docs }
  })
}
