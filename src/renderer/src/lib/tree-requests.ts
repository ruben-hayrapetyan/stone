/**
 * A palette command asking the file tree to rename a note in its row. The
 * tree's naming state lives in the sidebar, which may not be on screen, so
 * the request says whether a tree took it; when none did, the caller asks
 * for the name in a dialog instead.
 */

type Listener = (relPath: string) => void

const listeners: Listener[] = []

/** Listen for rename requests; returns the way to stop. The newest listener is the one asked. */
export function onRenameRequest(listener: Listener): () => void {
  listeners.push(listener)
  return () => {
    const at = listeners.indexOf(listener)
    if (at !== -1) listeners.splice(at, 1)
  }
}

/** Ask the tree to rename this note in place; false when no tree is listening. */
export function requestRename(relPath: string): boolean {
  const listener = listeners[listeners.length - 1]
  if (!listener) return false
  listener(relPath)
  return true
}
