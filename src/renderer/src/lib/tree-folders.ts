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
