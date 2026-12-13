import type { CanvasData } from '@shared/types'
import { PendingWrites } from './lib/pending-writes'
import { useStone } from './store'

/**
 * The canvases' writes, held while a drag goes on and written at once when the canvas is left or Stone quits
 * (decision 452). One for the window, so a move, a quit or a read of a board waits for what is held.
 */
export const canvasSaves = new PendingWrites<CanvasData>(
  (relPath, data) => window.stone.canvas.write(relPath, data),
  (error) => useStone.getState().toast(error.message, 'error'),
  600
)
