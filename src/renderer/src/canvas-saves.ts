import type { CanvasData } from '@shared/types'
import { PendingWrites } from './lib/pending-writes'
import { useStone } from './store'
import { conflictMessage } from './lib/conflict-notice'

/** What each open board held on disk when Stone last read or wrote it, which its changes are made on (decision 465). */
const onDisk = new Map<string, CanvasData>()

/** The canvas view read a board, so a change made on disk after this is told apart from one made in Stone. */
export function boardFromDisk(relPath: string, data: CanvasData): void {
  onDisk.set(relPath, data)
}

/**
 * The canvases' writes, held while a drag goes on and written at once when the canvas is left or Stone quits
 * (decision 452). One for the window, so a move, a quit or a read of a board waits for what is held.
 */
export const canvasSaves = new PendingWrites<CanvasData>(
  async (relPath, data) => {
    // A change made on disk while this one waited is kept in a copy, and said so, as a note's is (decision 465).
    const { conflictCopy } = await window.stone.canvas.write(relPath, data, onDisk.get(relPath))
    onDisk.set(relPath, data)
    if (conflictCopy) useStone.getState().toast(conflictMessage(relPath, conflictCopy), 'error')
  },
  (error) => useStone.getState().toast(error.message, 'error'),
  600
)
