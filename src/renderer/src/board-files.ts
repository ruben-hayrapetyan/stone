import { canvasSaves } from './canvas-saves'
import { useStone, type TextRequest } from './store'
import { useBoards } from './boards'
import { moveChoices, moveTarget } from './lib/move-targets'
import { boardNameProblem, boardsIn, cleanBoardName } from './lib/note-name'
import { rememberMove, showBoard } from './open-board'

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
  rememberMove(from, relPath)
  // The notes whose links followed it are read again.
  await useStone.getState().refreshVault()
  return relPath
}

/** Gives a board a new name in its folder; returns where it is now. */
export function renameBoard(relPath: string, name: string): Promise<string> {
  return relocate(relPath, join(parentOf(relPath), `${cleanBoardName(name)}.canvas`))
}

/** Why a new board can't have a name in a folder, among the boards there, or null (decision 581). */
export function newBoardProblem(folder: string, raw: string): string | null {
  return boardNameProblem(raw, boardsIn(useBoards.getState().boards, folder))
}

/** Makes a board with the name given, in a folder, '' for the top (decision 581). */
export async function createBoard(folder: string, name: string): Promise<string> {
  const { relPath } = await window.stone.canvas.create(folder, cleanBoardName(name))
  const add = (boards: string[]): string[] => (boards.includes(relPath) ? boards : [...boards, relPath])
  useBoards.setState((state) => ({ boards: add(state.boards) }))
  return relPath
}

/** Makes a board from the tree and opens it, as a note made there opens. */
export async function createBoardAndOpen(folder: string, name: string): Promise<void> {
  showBoard(await createBoard(folder, name))
}

/** Asks a new board's name in a dialog, where the tree has no row to name it in, as a new note's is asked. */
export async function askNewBoard(folder: string): Promise<void> {
  const title = folder ? `New board in ${folder.split('/').pop()}` : 'New board'
  let request: TextRequest = { title, placeholder: 'Board name', confirmLabel: 'Create board' }
  for (;;) {
    const answer = await useStone.getState().askText(request)
    if (answer === null) return
    const error = newBoardProblem(folder, answer)
    if (error === null) {
      await createBoardAndOpen(folder, answer)
      return
    }
    request = { ...request, value: answer, error }
  }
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
