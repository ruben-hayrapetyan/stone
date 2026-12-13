import type { Text } from '@codemirror/state'
import { PendingWrites } from './lib/pending-writes'
import { describeError } from './lib/errors'
import { useStone } from './store'

/**
 * The typing in code and text files open in panes, written 500 ms after the last keystroke, when a pane closes, and
 * with the notes' saves before a quit; a quit in those 500 ms lost it (decision 456). The document is held as it
 * stands and made text only when written, so a large file is not copied on every keystroke.
 */
export const textFileSaves = new PendingWrites<Text>(
  (absPath, doc) => window.stone.files.write(absPath, doc.toString()),
  (error) => useStone.getState().toast(describeError(error), 'error'),
  500
)
