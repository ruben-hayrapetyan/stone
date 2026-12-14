import { canvasSaves } from './canvas-saves'
import { useStone, type TextRequest } from './store'
import { useBoards } from './boards'
import { moveChoices, moveTarget } from './lib/move-targets'

/**
 * Moves a board to the vault trash, as a note goes, with an Undo unless the caller says it for several (decision
 * 578). A change to it still waiting is written first, so Undo brings it back with the board.
 */
export async function trashBoard(relPath: string, quiet = false): Promise<string> {
  await canvasSaves.flush()
  const { trashed } = await window.stone.canvas.remove(relPath)
  // Off the tree now, as a note's row is gone when its delete is done, for the keys to go to the row in its place
  // (decision 170); the disk's word of it comes later.
  useBoards.setState((state) => ({ boards: state.boards.filter((board) => board !== relPath) }))
  const store = useStone.getState()
  void store.loadTrash()
  if (!quiet) {
    const undo = { label: 'Undo', run: () => void store.restoreFromTrash(trashed) }
    store.toast('Moved to the vault trash.', 'success', undo)
  }
  return trashed
}

const join = (folder: string, name: string): string => (folder ? `${folder}/${name}` : name)
const parentOf = (relPath: string): string => (relPath.includes('/') ? relPath.slice(0, relPath.lastIndexOf('/')) : '')
const fileNameOf = (relPath: string): string => relPath.slice(relPath.lastIndexOf('/') + 1)

/**
 * Renames or moves a board; main takes the links and the cards that show it along (decision 579). A change still
 * waiting is written first, or it would make the board again at its old path.
 */
async function relocate(from: string, to: string): Promise<string> {
  await canvasSaves.flush()
  const { relPath } = await window.stone.canvas.move(from, to)
  useBoards.setState((state) => ({ boards: state.boards.map((board) => (board === from ? relPath : board)) }))
  // The notes whose links followed it are read again.
  await useStone.getState().refreshVault()
  return relPath
}

/** Gives a board a new name in its folder; returns where it is now. */
export function renameBoard(relPath: string, name: string): Promise<string> {
  return relocate(relPath, join(parentOf(relPath), `${name.trim()}.canvas`))
}

/** Moves a board into a folder, '' for the vault's top; returns where it is now. */
export function moveBoard(relPath: string, folder: string): Promise<string> {
  return relocate(relPath, join(folder, fileNameOf(relPath)))
}

/** Asks where a board goes, until the answer is a folder, then moves it there, as Move to… does for a note. */
export async function moveBoardTo(relPath: string): Promise<void> {
  const name = fileNameOf(relPath).replace(/\.canvas$/i, '')
  const options = moveChoices(useStone.getState().folders, relPath)
  const placeholder = 'A folder, or a new one such as Archive/2026'
  let request: TextRequest = { title: `Move “${name}” to`, placeholder, confirmLabel: 'Move', options }
  for (;;) {
    const answer = await useStone.getState().askText(request)
    const target = moveTarget(answer)
    if (target === null) return
    if ('folder' in target) {
      await moveBoard(relPath, target.folder)
      return
    }
    request = { ...request, value: answer ?? '', error: target.error }
  }
}
