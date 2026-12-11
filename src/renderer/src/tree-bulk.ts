import type { MenuItem } from './components/ContextMenu'
import { describeError } from './lib/errors'
import { moveChoices, moveTarget } from './lib/move-targets'
import { movesInto, rowList, type Row } from './lib/tree-multi'
import { useStone, type TextRequest } from './store'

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
    await (move.kind === 'note' ? moveNote(move.from, move.to) : moveFolder(move.from, move.to))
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
    if ('folder' in target) return moveRows(rows, target.folder)
    request = { ...request, value: answer ?? '', error: target.error }
  }
}

async function restoreAll(trashed: string[]): Promise<void> {
  const store = useStone.getState()
  try {
    for (const item of trashed) await window.stone.trash.restore(item)
    await store.refreshVault()
    await store.loadTrash()
    store.toast(`Restored ${trashed.length} items.`, 'success')
  } catch (err) {
    store.toast(describeError(err), 'error')
  }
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
  const trashed: string[] = []
  try {
    for (const row of rows) {
      const went = await (row.kind === 'note' ? store.deleteNote(row.path, true) : store.deleteFolder(row.path, true))
      if (went) trashed.push(went)
    }
  } catch (err) {
    store.toast(describeError(err), 'error')
  }
  const undo = trashed.length > 0 ? { label: 'Undo', run: () => void restoreAll(trashed) } : undefined
  store.toast(`${counted(rows)} moved to the vault trash.`, 'success', undo)
}

/** The right-click menu when several rows are selected: only what applies to all of them. */
export function bulkMenu(rows: Row[]): MenuItem[] {
  return [
    { id: 'move', label: `Move ${counted(rows)} to…`, run: () => void moveRowsTo(rows) },
    { id: 'delete', label: `Move ${counted(rows)} to trash`, separated: true, run: () => void trashRows(rows) }
  ]
}
