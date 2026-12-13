/**
 * Files other than notes written, added or deleted on disk, by Stone or anyone else, for an open canvas and an open
 * code or text file to show a change made outside Stone rather than write over it, and the canvas view's boards to
 * follow the disk (decisions 453, 457, 459).
 */
type Listener = (relPath: string, gone: boolean) => void

const listeners = new Set<Listener>()

/** Hears of each such file by its path in the vault, and whether it is gone; returns the unsubscribe. */
export function onFileChanged(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function fileChangedOnDisk(relPath: string, gone: boolean): void {
  for (const listener of listeners) listener(relPath, gone)
}
