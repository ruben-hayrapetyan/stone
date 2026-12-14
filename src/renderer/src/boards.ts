import { create } from 'zustand'
import { onFileChanged } from './file-changes'

/**
 * The vault's boards by path, for the file tree, which listed only notes and folders (decision 577). Read whole when
 * the vault opens and when its folders change, which can move boards with them, and kept in step as single boards
 * come and go; a board's own changes leave the list alone, as listing walks the whole vault.
 */
export const useBoards = create<{ boards: string[] }>(() => ({ boards: [] }))

const BOARD_RE = /\.canvas$/i
let reading = 0

export async function refreshBoards(): Promise<void> {
  const read = ++reading
  const listed = await window.stone.canvas.list().catch(() => null)
  if (listed && read === reading) useBoards.setState({ boards: listed.map((board) => board.relPath) })
}

onFileChanged((relPath, gone) => {
  if (!BOARD_RE.test(relPath)) return
  const { boards } = useBoards.getState()
  const listed = boards.includes(relPath)
  if (gone && listed) useBoards.setState({ boards: boards.filter((board) => board !== relPath) })
  if (!gone && !listed) useBoards.setState({ boards: [...boards, relPath] })
})
