/**
 * The vault's folders and notes as the sidebar's tree shows them.
 *
 * A folder note (`Garden/Garden.md`) used to be left out of its folder, on the
 * idea that the folder row stood for it. So it could not be seen, clicked or
 * dragged, the folder's count was one short, and a folder holding only its
 * folder note looked empty. It is now listed and counted like any other note,
 * as a file explorer would; the folder row still takes its icon.
 */
import { folderDefinedBy } from '@shared/folder-note'
import { compareNames } from '@shared/name-order'
import { compareTreeNotes } from './tree-label'

export interface NoteFolder<N> {
  name: string
  path: string
  /** The note named after this folder inside it, for the folder's icon. */
  note: N | null
  folders: NoteFolder<N>[]
  notes: N[]
}

/** Folder path → the note that defines it. */
export function definingNotes<N extends { relPath: string }>(notes: N[]): Map<string, N> {
  const map = new Map<string, N>()
  for (const note of notes) {
    const folder = folderDefinedBy(note.relPath)
    if (folder) map.set(folder, note)
  }
  return map
}

/**
 * The tree of `notes`, with every folder in `allFolders` shown even when empty.
 * `defining` comes from the unfiltered notes, so a folder keeps its icon while
 * a filter hides its folder note.
 */
export function buildNoteTree<N extends { relPath: string }>(notes: N[], allFolders: string[], defining: Map<string, N>): NoteFolder<N> {
  const root: NoteFolder<N> = { name: '', path: '', note: null, folders: [], notes: [] }

  const folderAt = (segments: string[]): NoteFolder<N> => {
    let cursor = root
    for (const part of segments) {
      let next = cursor.folders.find((f) => f.name === part)
      if (!next) {
        const path = cursor.path ? `${cursor.path}/${part}` : part
        next = { name: part, path, note: defining.get(path) ?? null, folders: [], notes: [] }
        cursor.folders.push(next)
      }
      cursor = next
    }
    return cursor
  }

  // An empty folder is still shown: one you just made and cannot see is
  // indistinguishable from one that failed.
  for (const folder of allFolders) folderAt(folder.split('/'))
  for (const note of notes) folderAt(note.relPath.split('/').slice(0, -1)).notes.push(note)

  const sort = (folder: NoteFolder<N>): void => {
    folder.folders.sort((a, b) => compareNames(a.name, b.name))
    folder.notes.sort((a, b) => compareTreeNotes(a.relPath, b.relPath))
    folder.folders.forEach(sort)
  }
  sort(root)
  return root
}

/**
 * How many notes a folder holds, at any depth. A folder's number counted only
 * what sat directly in it, so a project kept in subfolders read as nearly empty.
 */
export function notesBeneath<N>(folder: NoteFolder<N>): number {
  return folder.notes.length + folder.folders.reduce((sum, child) => sum + notesBeneath(child), 0)
}

/** "1 note", "3 notes": a number with what it counts. */
export function counted(n: number, thing: string): string {
  return `${n} ${thing}${n === 1 ? '' : 's'}`
}
