/**
 * Palette commands asking the file tree to act: rename a note in its row,
 * reveal a note or a folder, or close every folder. The tree's state lives in the
 * sidebar, which may not be on screen, so a request says whether a tree took
 * it; when none did, the caller does without (renaming asks in a dialog).
 */

export type TreeRequest =
  | { kind: 'rename'; relPath: string }
  | { kind: 'reveal'; relPath: string }
  | { kind: 'reveal-folder'; relPath: string }
  | { kind: 'collapse-all' }

type Kind = TreeRequest['kind']
type Listener<K extends Kind> = (request: Extract<TreeRequest, { kind: K }>) => void

const listeners: { kind: Kind; listener: (request: TreeRequest) => void }[] = []

/** Listen for one kind of request; returns the way to stop. The newest listener for a kind is the one asked. */
export function onTreeRequest<K extends Kind>(kind: K, listener: Listener<K>): () => void {
  const entry = { kind, listener: (request: TreeRequest) => listener(request as Extract<TreeRequest, { kind: K }>) }
  listeners.push(entry)
  return () => {
    const at = listeners.indexOf(entry)
    if (at !== -1) listeners.splice(at, 1)
  }
}

/** Ask the tree to act; false when no tree is listening for this kind. */
export function requestTree(request: TreeRequest): boolean {
  const entry = listeners.findLast((e) => e.kind === request.kind)
  if (!entry) return false
  entry.listener(request)
  return true
}
