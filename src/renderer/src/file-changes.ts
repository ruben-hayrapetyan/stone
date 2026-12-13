/**
 * Files other than notes written or added on disk, by Stone or anyone else, for an open canvas and an open code or
 * text file to show a change made outside Stone rather than write over it (decisions 453, 457).
 */
const listeners = new Set<(relPath: string) => void>()

/** Hears of each such file by its path in the vault; returns the unsubscribe. */
export function onFileChanged(listener: (relPath: string) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function fileChangedOnDisk(relPath: string): void {
  for (const listener of listeners) listener(relPath)
}
