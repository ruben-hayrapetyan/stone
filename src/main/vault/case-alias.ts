/**
 * Whether a note's path names, by its case alone, a file the disk spells otherwise (decision 434). A disk that
 * ignores case, as a Mac's does, still reads a note renamed by case under its old name.
 */
export function isCaseAlias(asked: string, onDisk: string): boolean {
  return asked !== onDisk && asked.toLowerCase() === onDisk.toLowerCase()
}
