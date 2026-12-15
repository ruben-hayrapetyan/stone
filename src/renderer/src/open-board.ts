import { boardFor, noBoardMessage } from '@shared/board-links'
import { useStone, type View } from './store'

/** A board asked for before the canvas view was drawn, which it shows when it is. */
let asked: string | null = null
let showing: ((relPath: string) => void) | null = null

/** The board the canvas view showed last, which it comes back to (decision 582). */
let left: string | null = null

/** The view the boards were opened from, which Back returns to (decision 640). */
let openedFrom: View | null = null

/** Notes the view each switch to the boards comes from. */
export function followBoardsOpenedFrom(): () => void {
  return useStone.subscribe((state, before) => {
    if (state.view === 'canvas' && before.view !== 'canvas') openedFrom = before.view
  })
}

export function boardsOpenedFrom(): View | null {
  return openedFrom
}

/** Kept by the canvas view as it shows each board. */
export function rememberBoard(relPath: string | null): void {
  if (relPath !== null) left = relPath
}

/** Keeps the board left when it is renamed or moved while the view is away. */
export function rememberMove(from: string, to: string): void {
  if (left === from) left = to
}

/** The board the view opens on when nothing asked for one: the one it left while it is there, or else the first. */
export function openingBoard(listed: string[]): string | null {
  return left !== null && listed.includes(left) ? left : (listed[0] ?? null)
}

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
