import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useStone } from '../store'
import { cleanNoteName, folderNameProblem, foldersIn, namesInFolder, noteNameProblem, takenBesides } from '../lib/note-name'
import { onRenameRequest } from '../lib/tree-requests'
import type { RowAction } from '../lib/tree-keys'
import { InlineName } from './InlineName'

/**
 * Renaming a note or folder in its own row of the tree, as F2 does in VS Code,
 * instead of in a dialog over the window. Where the tree isn't showing the
 * item (the Recent tab, a search), there is no row to rename in, so the
 * dialog still asks.
 */

export interface RenameTarget {
  kind: 'note' | 'folder'
  path: string
}

const parentOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '')
const nameOf = ({ kind, path }: RenameTarget): string => {
  const last = path.slice(path.lastIndexOf('/') + 1)
  return kind === 'note' ? last.replace(/\.md$/i, '') : last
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
  const askText = useStone((s) => s.askText)
  const [renaming, setRenaming] = useState<RenameTarget | null>(null)

  const rename = async (target: RenameTarget, name: string): Promise<string> => {
    const { renameNote, renameFolder } = useStone.getState()
    if (target.kind === 'note') {
      await renameNote(target.path, cleanNoteName(name))
      return join(parentOf(target.path), `${cleanNoteName(name)}.md`)
    }
    await renameFolder(target.path, name.trim())
    return join(parentOf(target.path), name.trim())
  }

  const askInstead = async (target: RenameTarget): Promise<void> => {
    const name = await askText({
      title: target.kind === 'note' ? 'Rename note' : 'Rename folder',
      value: nameOf(target),
      confirmLabel: 'Rename'
    })
    if (name) await rename(target, name)
  }

  const startRenaming = (target: RenameTarget): void => {
    if (!inTree) {
      void askInstead(target)
      return
    }
    reveal(parentOf(target.path))
    setRenaming(target)
  }

  const problemFor = (target: RenameTarget, raw: string): string | null => {
    const parent = parentOf(target.path)
    return target.kind === 'note'
      ? noteNameProblem(raw, takenBesides(namesInFolder(notes.map((n) => n.relPath), parent), nameOf(target)))
      : folderNameProblem(raw, takenBesides(foldersIn(folders, parent), nameOf(target)))
  }

  const finish = async (target: RenameTarget, name: string | null): Promise<void> => {
    setRenaming(null)
    focusRowAt(name === null ? target.path : await rename(target, name))
  }

  // A rename asked for from the palette names the open note, which may sit in a closed folder.
  const start = useRef(startRenaming)
  start.current = startRenaming
  useEffect(() => onRenameRequest((relPath) => start.current({ kind: 'note', path: relPath })), [])

  /** The box, for the row being renamed; the tree draws it in place of that row. */
  const renderRenaming = (depth: number): ReactNode =>
    renaming && (
      <InlineName
        key={`rename:${renaming.path}`}
        kind={renaming.kind}
        folder={parentOf(renaming.path)}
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
    if (!path || (kind !== 'note' && kind !== 'folder')) return
    const { deleteNote, deleteFolder } = useStone.getState()
    if (action === 'rename') startRenaming({ kind, path })
    else void (kind === 'note' ? deleteNote(path) : deleteFolder(path))
  }

  return { renaming, startRenaming, renderRenaming, onRowAction }
}
