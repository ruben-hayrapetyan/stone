/**
 * What the file tree calls a note, and the order it lists notes in.
 *
 * The tree used to show each note's first heading, so a rename looked as if it
 * had failed, duplicates looked identical, and the order followed headings no
 * one could see. It now shows the filename, as a file explorer does, and sorts
 * by it. Daily notes, named by date, read as dates.
 */
import { MONTHS, WEEKDAYS_LONG } from './dates'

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

/** The day a daily note is named after, or null for any other note. */
function dayOf(relPath: string): Date | null {
  const match = DAILY.exec(noteFileName(relPath))
  if (!match) return null
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(year, month - 1, day)
  // setFullYear, because the constructor reads years below 100 as 19xx.
  date.setFullYear(year)
  // Only a real calendar date reads as one; 2026-13-40 stays a name.
  return date.getMonth() === month - 1 && date.getDate() === day ? date : null
}

export function treeLabel(relPath: string): string {
  const date = dayOf(relPath)
  if (!date) return noteFileName(relPath)
  return `${date.getDate()} ${MONTHS[date.getMonth()].slice(0, 3)} ${date.getFullYear()}`
}

/** A daily note's title: its weekday, then the date as the tree and its tab show it. Null for other notes. */
export function dayTitle(relPath: string): string | null {
  const date = dayOf(relPath)
  return date ? `${WEEKDAYS_LONG[date.getDay()]}, ${treeLabel(relPath)}` : null
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

// A space sorts before a digit, so `Lecture 10` came before `Lecture1` and a
// folder of lectures read 10–28, then 1–9. Only a separator between a letter and
// a number is dropped: one between two numbers (`Part 1-2`) still divides them.
const SEPARATOR_BEFORE_NUMBER = /(?<=\p{L})[\s_-]+(?=\d)/gu

/** By name, numbers in counting order whether or not a space comes before them, and case aside. */
export function compareTreeNames(a: string, b: string): number {
  return (
    collator.compare(a.replace(SEPARATOR_BEFORE_NUMBER, ''), b.replace(SEPARATOR_BEFORE_NUMBER, '')) ||
    collator.compare(a, b)
  )
}

/** By file name as `compareTreeNames` orders it; the full path settles a tie, so the order never wobbles. */
export function compareTreeNotes(a: string, b: string): number {
  const byName = compareTreeNames(noteFileName(a), noteFileName(b))
  if (byName !== 0) return byName
  return a < b ? -1 : a > b ? 1 : 0
}
