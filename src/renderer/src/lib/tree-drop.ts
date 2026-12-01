/**
 * Dragging notes and folders about the tree, as in VS Code's explorer: onto a
 * folder to move it there, onto the empty part of the tree to move it to the
 * vault root. Only a note onto a folder row used to work.
 */

export interface Dragged {
  kind: 'note' | 'folder'
  path: string
}

export interface Move {
  kind: 'note' | 'folder'
  from: string
  /** The folder it goes into, '' for the vault root. */
  to: string
}

const parentOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '')

/** What dropping this into a folder does, or null where it would do nothing or can't be done. */
export function dropMove(dragged: Dragged, into: string): Move | null {
  if (parentOf(dragged.path) === into) return null
  if (dragged.kind === 'folder' && (into === dragged.path || into.startsWith(`${dragged.path}/`))) return null
  return { kind: dragged.kind, from: dragged.path, to: into }
}

// A drop target is told only the kinds of data being dragged until the drop
// itself, not the data, so it could not refuse a folder dropped into itself.
let dragging: Dragged | null = null

export function startDrag(dragged: Dragged): void {
  dragging = dragged
}

export function currentDrag(): Dragged | null {
  return dragging
}

export function endDrag(): void {
  dragging = null
}
