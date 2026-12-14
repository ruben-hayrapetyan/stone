import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useStone } from '../store'
import { actedOn } from '../lib/tree-multi'
import { rememberTrashed, trashRows, undoLastTrash } from '../tree-bulk'
import { useTreeSelection } from '../tree-selection'
import { cleanNoteName, folderNameProblem, foldersIn, namesInFolder, noteNameProblem, takenBesides } from '../lib/note-name'
import { onTreeRequest } from '../lib/tree-requests'
import { parentFolder } from '../lib/tree-folders'
import { focusRowInPlace, rowIndex, type RowAction } from '../lib/tree-keys'
import { InlineName } from './InlineName'
import { askName } from '../rename-in-dialog'
import { renameBoard, trashBoard } from '../board-files'
import { useBoards } from '../boards'
import { describeError } from '../lib/errors'

/**
 * Renaming a note or folder in its own row of the tree, as F2 does in VS Code,
 * instead of in a dialog over the window. Where the tree isn't showing the
 * item (a filter is typed), there is no row to rename in, so the
 * dialog still asks.
 */

export interface RenameTarget {
  kind: 'note' | 'board' | 'folder'
  path: string
}

const nameOf = ({ kind, path }: RenameTarget): string => {
  const last = path.slice(path.lastIndexOf('/') + 1)
  return kind === 'note' ? last.replace(/\.md$/i, '') : kind === 'board' ? last.replace(/\.canvas$/i, '') : last
}
const join = (folder: string, name: string): string => (folder ? `${folder}/${name}` : name)

/** Give keyboard focus back to a row once the box has gone, as the tree had it before. */
function focusRowAt(path: string): void {
  requestAnimationFrame(() => {
    document.querySelector<HTMLElement>(`.sidebar__list [data-treerow][data-path="${CSS.escape(path)}"]`)?.focus()
  })
}

export function useTreeRename({ inTree, reveal }: { inTree: boolean; reveal: (folder: string) => void }) {
  const notes = useStone((s) => s.notes)
  const folders = useStone((s) => s.folders)
  const boards = useBoards((s) => s.boards)
  const [renaming, setRenaming] = useState<RenameTarget | null>(null)

  const rename = async (target: RenameTarget, name: string): Promise<string> => {
    const { renameNote, renameFolder } = useStone.getState()
    if (target.kind === 'note') {
      await renameNote(target.path, cleanNoteName(name))
      return join(parentFolder(target.path), `${cleanNoteName(name)}.md`)
    }
    if (target.kind === 'board') return renameBoard(target.path, name)
    await renameFolder(target.path, name.trim())
    return join(parentFolder(target.path), name.trim())
  }

  // Checked as the name box is, which a dialog was not (decision 474).
  const askInstead = async (target: RenameTarget): Promise<void> => {
    const title = `Rename ${target.kind}`
    const request = { title, value: nameOf(target), confirmLabel: 'Rename' }
    const name = await askName(request, (raw) => problemFor(target, raw))
    if (name !== null) await rename(target, name)
  }

  const startRenaming = (target: RenameTarget): void => {
    if (!inTree) {
      void askInstead(target)
      return
    }
    reveal(parentFolder(target.path))
    setRenaming(target)
  }

  const problemFor = (target: RenameTarget, raw: string): string | null => {
    const parent = parentFolder(target.path)
    if (target.kind === 'board') {
      // A board is named as a note is, among the boards beside it (decision 579).
      const taken = namesInFolder(boards, parent).map((name) => name.replace(/\.canvas$/i, ''))
      return noteNameProblem(raw, takenBesides(taken, nameOf(target)))
    }
    return target.kind === 'note'
      ? noteNameProblem(raw, takenBesides(namesInFolder(notes.map((n) => n.relPath), parent), nameOf(target)))
      : folderNameProblem(raw, takenBesides(foldersIn(folders, parent), nameOf(target)))
  }

  const finish = async (target: RenameTarget, name: string | null): Promise<void> => {
    setRenaming(null)
    try {
      focusRowAt(name === null ? target.path : await rename(target, name))
    } catch (err) {
      useStone.getState().toast(describeError(err), 'error')
    }
  }

  // A rename asked for from the palette names the open note, which may sit in a closed folder.
  const start = useRef(startRenaming)
  start.current = startRenaming
  useEffect(
    () =>
      onTreeRequest('rename', (request) => start.current({ kind: 'note', path: request.relPath })),
    []
  )

  /** The box, for the row being renamed; the tree draws it in place of that row. */
  const renderRenaming = (depth: number): ReactNode =>
    renaming && (
      <InlineName
        key={`rename:${renaming.path}`}
        kind={renaming.kind}
        folder={parentFolder(renaming.path)}
        depth={depth}
        current={nameOf(renaming)}
        problemFor={(raw) => problemFor(renaming, raw)}
        onDone={(name) => void finish(renaming, name)}
      />
    )

  /** F2, Delete and Mod+Backspace on a focused row, which says what it is in its data attributes. */
  const onRowAction = (row: HTMLElement, action: RowAction): void => {
    const path = row.dataset.path
    const kind = row.dataset.kind
    if (!path || (kind !== 'note' && kind !== 'board' && kind !== 'folder')) return
    const { deleteNote, deleteFolder, toast } = useStone.getState()
    // Delete on one of several selected rows trashes them all; F2 renames only the row it is on.
    const rows = actedOn(useTreeSelection.getState(), { kind, path })
    if (action === 'rename') return startRenaming({ kind, path })
    if (action === 'undo') return void undoLastTrash()
    // The keys stayed on the page once the row had gone; they go to the row now in its place (decision 170).
    const place = rowIndex(row)
    const trashOne = (): Promise<string | null> =>
      kind === 'note' ? deleteNote(path) : kind === 'board' ? trashBoard(path) : deleteFolder(path)
    const trashing =
      rows.length > 1
        ? trashRows(rows)
        : trashOne().then(
            (into) => {
              if (into) rememberTrashed([into])
            },
            (err) => toast(describeError(err), 'error')
          )
    void trashing.then(() => {
      if (place) requestAnimationFrame(() => focusRowInPlace(place))
    })
  }

  return { renaming, startRenaming, renderRenaming, onRowAction }
}
