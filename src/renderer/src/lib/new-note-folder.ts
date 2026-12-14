/**
 * Where a new note goes (decision 119). As in VS Code, into the folder
 * selected in the tree, or the folder of the note selected there; then the
 * open note's folder; and the inbox only when there is neither. It used to
 * ignore the tree, so with nothing open a note made after clicking a folder
 * still went to the inbox.
 */

export interface TreeRow {
  kind: 'note' | 'board' | 'folder'
  path: string
}

interface Where {
  selected: TreeRow | null
  activeRelPath: string | null
  inbox: string
  /** Every folder and note in the vault, so a selection left behind by a move or delete is passed over. */
  folders: string[]
  notes: string[]
}

function parentOf(relPath: string): string {
  return relPath.includes('/') ? relPath.slice(0, relPath.lastIndexOf('/')) : ''
}

export function folderForNewNote({ selected, activeRelPath, inbox, folders, notes }: Where): string {
  // A folder holding a note exists whatever the folder list says; that list can trail the disk by a moment.
  const exists = (folder: string): boolean =>
    folder === '' || folders.includes(folder) || notes.some((relPath) => relPath.startsWith(`${folder}/`))
  const candidates = [
    selected && (selected.kind === 'folder' ? selected.path : parentOf(selected.path)),
    activeRelPath === null ? null : parentOf(activeRelPath)
  ]
  return candidates.find((folder): folder is string => folder !== null && exists(folder)) ?? inbox
}
