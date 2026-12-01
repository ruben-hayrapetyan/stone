/**
 * What the file tree calls a note, and the order it lists notes in.
 *
 * The tree used to show each note's first heading, so a rename looked as if it
 * had failed, duplicates looked identical, and the order followed headings no
 * one could see. It now shows the filename, as a file explorer does, and sorts
 * by it. Daily notes, named by date, read as dates.
 */
import { MONTHS } from './dates'

const DAILY = /^(\d{4})-(\d{2})-(\d{2})$/

/** The note's own file name, without its folder or `.md`. */
export function noteFileName(relPath: string): string {
  return relPath.slice(relPath.lastIndexOf('/') + 1).replace(/\.md$/i, '')
}

/** The folder a note is in, or '' at the vault's root. */
export function folderOf(relPath: string): string {
  const slash = relPath.lastIndexOf('/')
  return slash === -1 ? '' : relPath.slice(0, slash)
}

export function treeLabel(relPath: string): string {
  const name = noteFileName(relPath)
  const match = DAILY.exec(name)
  if (!match) return name
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(year, month - 1, day)
  // Only a real calendar date reads as one; 2026-13-40 stays a name.
  if (date.getMonth() !== month - 1 || date.getDate() !== day) return name
  return `${day} ${MONTHS[month - 1].slice(0, 3)} ${year}`
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/** By file name, numbers in counting order and case aside; the full path settles a tie, so the order never wobbles. */
export function compareTreeNotes(a: string, b: string): number {
  const byName = collator.compare(noteFileName(a), noteFileName(b))
  if (byName !== 0) return byName
  return a < b ? -1 : a > b ? 1 : 0
}
