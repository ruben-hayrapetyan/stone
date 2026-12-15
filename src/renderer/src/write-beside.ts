import { useStone } from './store'
import { recentNotes } from './recents'

/**
 * Opens beside a document the note to write about it in, as its Split button says: the note last in front, or a new
 * one when no note has been. Split copied the document, so the new split showed the same PDF at page 1 with nothing to
 * write in (decision 668, the user's choice).
 */
export async function writeBeside(paneIndex: number): Promise<void> {
  const { notes, focusPane, splitPane, newNote } = useStone.getState()
  focusPane(paneIndex)
  const known = new Set(notes.map((note) => note.relPath))
  const last = recentNotes().find((relPath) => known.has(relPath))
  if (last) return splitPane('right', last)

  // A new note opens in a tab of its own beside the document's, then moves into a split of its own.
  const created = await newNote(undefined, { pane: paneIndex, newTab: true, keep: true })
  const tab = created ? useStone.getState().panes[paneIndex]?.tabs.find((one) => one.relPath === created) : undefined
  if (tab) useStone.getState().tabToNewPane({ pane: paneIndex, tabId: tab.id }, paneIndex + 1)
}
