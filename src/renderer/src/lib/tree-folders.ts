/** Folder paths in the file tree, where '' is the vault root. */

/** The folder a note or folder sits in. */
export function parentFolder(path: string): string {
  return path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
}

/** A folder and every folder above it, from the top down: `a/b/c` gives `a`, `a/b`, `a/b/c`. */
export function foldersDownTo(folder: string): string[] {
  return folder ? folder.split('/').map((_, i, parts) => parts.slice(0, i + 1).join('/')) : []
}

/** Every folder these notes sit in, however deep, each once. */
export function foldersHolding(notePaths: string[]): string[] {
  return [...new Set(notePaths.flatMap((relPath) => foldersDownTo(parentFolder(relPath))))]
}

/**
 * The folders not there before, which come in closed (decision 171): the tree remembers the folders closed, so
 * one that appeared while Stone ran came in open. The folders above the open note stay open, as the tree keeps it
 * in sight.
 */
export function newFolders(known: ReadonlySet<string>, folders: string[], openNote: string | null): string[] {
  const keptOpen = new Set(openNote ? foldersDownTo(parentFolder(openNote)) : [])
  return folders.filter((folder) => !known.has(folder) && !keptOpen.has(folder))
}

/** The same folders after the folder `from` moved to `to`: it and those inside it under its new path. */
export function carryFolders(folders: ReadonlySet<string>, from: string, to: string): Set<string> {
  const within = (folder: string, root: string): boolean => folder === root || folder.startsWith(`${root}/`)
  const carried = [...folders]
    .filter((folder) => !within(folder, to))
    .map((folder) => (within(folder, from) ? to + folder.slice(from.length) : folder))
  return new Set(carried)
}
