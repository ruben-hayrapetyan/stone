import type { MenuItem } from './components/ContextMenu'
import { describeError } from './lib/errors'
import { moveChoices, moveTarget } from './lib/move-targets'
import { intoItself, movesInto, rowList, type Row } from './lib/tree-multi'
import { useStone, type TextRequest } from './store'
import { moveBoard, trashBoard } from './board-files'

/**
 * Moving and trashing several rows of the file tree at once (decision 121).
 * The rows given are already reduced to their top level: a folder stands for
 * what is in it.
 */

const counted = (rows: Row[]): string => `${rows.length} items`

/** Move each row into a folder; the store's own moves keep open tabs pointing at them. */
export async function moveRows(rows: Row[], into: string): Promise<void> {
  const { moveNote, moveFolder } = useStone.getState()
  for (const move of movesInto(rows, into)) {
    if (move.kind === 'note') await moveNote(move.from, move.to)
    else if (move.kind === 'board') await moveBoard(move.from, move.to)
    else await moveFolder(move.from, move.to)
  }
}

/** Ask once where the rows go, until the answer is a folder, then move them all there. */
export async function moveRowsTo(rows: Row[]): Promise<void> {
  const options = moveChoices(useStone.getState().folders, null)
  let request: TextRequest = { title: `Move ${counted(rows)} to`, placeholder: 'A folder, or a new one such as Archive/2026', confirmLabel: 'Move', options }
  for (;;) {
    const answer = await useStone.getState().askText(request)
    const target = moveTarget(answer)
    if (target === null) return
    if ('error' in target) {
      request = { ...request, value: answer ?? '', error: target.error }
      continue
    }
    // A folder that can't go where it is asked to was skipped without a word while the rest moved (decision 167).
    const stuck = intoItself(rows, target.folder)
    if (!stuck) return moveRows(rows, target.folder)
    request = { ...request, value: answer ?? '', error: `“${stuck.path.split('/').pop()}” can’t go inside itself.` }
  }
}

async function restoreAll(trashed: string[]): Promise<void> {
  const store = useStone.getState()
  try {
    for (const item of trashed) await window.stone.trash.restore(item)
    await store.refreshVault()
    await store.loadTrash()
    store.toast(`Restored ${trashed.length} ${trashed.length === 1 ? 'item' : 'items'}.`, 'success')
  } catch (err) {
    store.toast(describeError(err), 'error')
  }
}

/** What the tree last sent to the trash, for Mod+Z there to bring back (decision 170). */
let lastTrashed: string[] = []

export function rememberTrashed(trashed: string[]): void {
  lastTrashed = trashed
}

export async function undoLastTrash(): Promise<void> {
  const trashed = lastTrashed
  lastTrashed = []
  if (trashed.length > 0) await restoreAll(trashed)
}

/** Trash every row after asking once, with one Undo that brings them all back. */
export async function trashRows(rows: Row[]): Promise<void> {
  const store = useStone.getState()
  const folders = rows.filter((row) => row.kind === 'folder').length
  const confirmed = await window.stone.dialog.confirm({
    message: `Move ${counted(rows)} to the trash?`,
    detail: `${rowList(rows)}\n\n${folders > 0 ? 'Folders go with everything in them. ' : ''}You can restore them from Trash, or with Undo.`,
    confirmLabel: 'Move to Trash'
  })
  if (!confirmed) return
  // One row that fails leaves the rest to go, and the count says only what went (decision 162).
  const trashed: string[] = []
  let went = 0
  for (const row of rows) {
    try {
      const into = await (row.kind === 'note'
        ? store.deleteNote(row.path, true)
        : row.kind === 'board'
          ? trashBoard(row.path, true)
          : store.deleteFolder(row.path, true))
      went += 1
      if (into) trashed.push(into)
    } catch (err) {
      store.toast(describeError(err), 'error')
    }
  }
  if (went === 0) return
  rememberTrashed(trashed)
  const undo = trashed.length > 0 ? { label: 'Undo', run: () => void restoreAll(trashed) } : undefined
  store.toast(`${went} ${went === 1 ? 'item' : 'items'} moved to the vault trash.`, 'success', undo)
}

/** The right-click menu when several rows are selected: only what applies to all of them. */
export function bulkMenu(rows: Row[]): MenuItem[] {
  return [
    { id: 'move', label: `Move ${counted(rows)} to…`, run: () => void moveRowsTo(rows) },
    { id: 'delete', label: `Move ${counted(rows)} to trash`, separated: true, run: () => void trashRows(rows) }
  ]
}
