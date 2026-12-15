import { isDocTarget, useStone } from './store'

/**
 * Reads the note a split shows when no one has: a split made beside with a note not yet read, as a document's Split
 * and a tab's "Open in a new split" make one, or restored behind the split in front on relaunch. Only the note a tab
 * was switched to was read, so such a split stayed blank until clicked (decision 671).
 *
 * A load that lands first is left as it is: Back and Forward read the note with the line to reveal, and this read,
 * which knows of no line, must not put it back to none.
 */
export async function loadSplitNote(relPath: string): Promise<void> {
  const loaded = (): boolean => Boolean(useStone.getState().docs[relPath])
  if (isDocTarget(relPath) || loaded()) return
  const note = await window.stone.notes.get(relPath)
  if (!note || loaded()) return
  const hash = await window.stone.notes.hash(relPath)
  if (loaded()) return
  const doc = { content: note.content, hash, dirty: false, notUtf8: note.notUtf8 === true, revealLine: null }
  useStone.setState((state) => ({ docs: { ...state.docs, [relPath]: doc } }))
}
