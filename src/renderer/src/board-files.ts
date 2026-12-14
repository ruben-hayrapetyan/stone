import { canvasSaves } from './canvas-saves'
import { useStone } from './store'
import { useBoards } from './boards'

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
    store.toast('Moved to the vault trash.', 'success', { label: 'Undo', run: () => void store.restoreFromTrash(trashed) })
  }
  return trashed
}
