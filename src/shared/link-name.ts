/**
 * The name a `[[link]]` to a chosen note is written with (decision 205).
 *
 * A heading reads best, but two notes can share one, and the link index gives a shared name to whichever note
 * the vault happened to read first, which can differ between main and the renderer. So the heading is used only
 * when no other note can claim it in any order, then the file name on the same terms, and otherwise the path,
 * which the index lets win outright.
 */
import type { Nameable } from './link-index'

/** Characters that end a link's name: a heading, a block, an alias, or the link itself. */
const BREAKS_A_LINK = /[[\]|#^]/

const keyOf = (name: string): string => name.trim().toLowerCase()
const stemOf = (relPath: string): string => relPath.replace(/\.md$/i, '')
const fileNameOf = (relPath: string): string => stemOf(relPath.slice(relPath.lastIndexOf('/') + 1))

export function linkNameFor(note: Nameable, notes: Iterable<Nameable>): string {
  const others = [...notes].filter((other) => other.relPath !== note.relPath)
  // Aliases and headings are claimed before file names, and a path takes its name from anyone. A path is a
  // file name only at the top of the vault, so the file names hold those already.
  const headings = new Set(others.flatMap((other) => [...other.aliases, other.title].map(keyOf)))
  const fileNames = new Set(others.map((other) => keyOf(fileNameOf(other.relPath))))
  const paths = new Set(others.map((other) => keyOf(stemOf(other.relPath))))
  const free = (name: string, taken: Set<string>[]): boolean =>
    !BREAKS_A_LINK.test(name) && taken.every((names) => !names.has(keyOf(name)))

  const heading = note.title.trim()
  if (free(heading, [headings, paths])) return heading
  const fileName = fileNameOf(note.relPath)
  if (free(fileName, [headings, fileNames])) return fileName
  return stemOf(note.relPath)
}
