import { boardFor, noBoardMessage } from '@shared/board-links'
import { useStone } from './store'

/** A board asked for before the canvas view was drawn, which it shows when it is. */
let asked: string | null = null
let showing: ((relPath: string) => void) | null = null

/** Shows a board in the canvas view, from a link or Go to file (decision 485). */
export function showBoard(relPath: string): void {
  if (showing) showing(relPath)
  else asked = relPath
  useStone.getState().setView('canvas')
}

/** Opens the board a link names, or says no board has that name. */
export async function openBoardNamed(name: string, fail: (message: string) => void): Promise<void> {
  const boards = await window.stone.canvas.list().catch(() => [])
  const relPath = boardFor(name, boards.map((board) => board.relPath))
  if (relPath === null) fail(noBoardMessage(name))
  else showBoard(relPath)
}

/** The canvas view is told of each board asked for while it is drawn, and of one asked for before. */
export function onBoardAsked(show: (relPath: string) => void): () => void {
  showing = show
  if (asked !== null) show(asked)
  asked = null
  return () => {
    if (showing === show) showing = null
  }
}
