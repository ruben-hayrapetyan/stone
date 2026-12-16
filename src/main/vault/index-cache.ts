import type { NoteMeta, Task } from '@shared/types'
import type { ParsedNote } from './parse'

/**
 * The vault's index kept between launches (decision 696). Each launch and each vault opened parsed every note and
 * built the search index again, about 1.5 s of the 1.6 s it took to open 5,000 notes; reading the files took 50 ms.
 * So every file is still read, and a note whose text is the one kept takes its parse and its place in the search
 * index from the file instead of making them again. The text decides, not the file's time, so the kept index cannot
 * disagree with the files.
 */

/** A note as an earlier launch read it. */
export interface CachedNote {
  /** The hash of its text, the one a save is checked against. */
  hash: string
  meta: NoteMeta
  tasks: Task[]
  /** The day it was read, which `@today` in a task was read against. */
  day: string
}

export interface IndexCache {
  /** Which build of Stone wrote it: another may read a note differently. */
  build: string
  vaultPath: string
  notes: Record<string, CachedNote>
  /** The search index, as MiniSearch writes it, of exactly these notes. */
  search: string
}

/** The words that make a task's due day depend on the day the note is read. */
const RELATIVE_DAY = /@(today|tomorrow|yesterday)\b/i

/** Where the file is now, and its times and size, which a note's text does not decide. */
interface FileNow {
  absPath: string
  mtimeMs: number
  birthtimeMs: number
  size: number
}

/**
 * The note's parse as kept, when its text is the one kept. A note kept on an earlier day whose tasks say `@today` is
 * parsed again, since the day it names has changed.
 */
export function keptParse(
  entry: CachedNote | undefined,
  hash: string,
  text: string,
  today: string,
  file: FileNow
): ParsedNote | null {
  if (!entry || entry.hash !== hash) return null
  if (entry.day !== today && RELATIVE_DAY.test(text)) return null
  const meta = { ...entry.meta, path: file.absPath, mtime: file.mtimeMs, ctime: file.birthtimeMs, size: file.size }
  return { meta, tasks: entry.tasks, content: text }
}

/**
 * What the kept search index needs to hold the notes as they are now: the entries to drop, of notes changed or gone,
 * and the notes to add, changed or new. Both by each note's hash, kept and now.
 */
export function searchChanges(
  kept: Record<string, string>,
  now: Map<string, string>
): { drop: string[]; add: string[] } {
  const drop = Object.keys(kept).filter((relPath) => now.get(relPath) !== kept[relPath])
  const add = [...now.keys()].filter((relPath) => kept[relPath] !== now.get(relPath))
  return { drop, add }
}
