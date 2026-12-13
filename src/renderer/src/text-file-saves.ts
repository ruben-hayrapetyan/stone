import type { Text } from '@codemirror/state'
import { PendingWrites } from './lib/pending-writes'
import { describeError } from './lib/errors'
import { useStone } from './store'
import { conflictMessage } from './lib/conflict-notice'

/** What each open file held on disk when Stone last read or wrote it, which its typing is made on (decision 464). */
const onDisk = new Map<string, string>()

/** A pane read its file, so a change made on disk after this is told apart from the pane's own typing. */
export function readFromDisk(absPath: string, text: string): void {
  onDisk.set(absPath, text)
}

/**
 * The typing in code and text files open in panes, written 500 ms after the last keystroke, when a pane closes, and
 * with the notes' saves before a quit; a quit in those 500 ms lost it (decision 456). The document is held as it
 * stands and made text only when written, so a large file is not copied on every keystroke.
 */
export const textFileSaves = new PendingWrites<Text>(
  async (absPath, doc) => {
    const text = doc.toString()
    // A change made on disk while the typing waited is kept in a copy, and said so, as a note's is (decision 464).
    const { conflictCopy } = await window.stone.files.write(absPath, text, onDisk.get(absPath))
    onDisk.set(absPath, text)
    if (conflictCopy) useStone.getState().toast(conflictMessage(absPath, conflictCopy), 'error')
  },
  (error) => useStone.getState().toast(describeError(error), 'error'),
  500
)
