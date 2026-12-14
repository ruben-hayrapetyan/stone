/**
 * What a ```toc block lists: the headings the Outline lists, named as the page shows them. It read the headings
 * itself, so it listed ones parked in a `%%` aside or an HTML comment, which the Outline leaves out (decision 486), and
 * named them by their markup with its stars and underscores cut, `snakecasename` for `## snake_case_name` (third
 * audit, editor 17).
 */
import { headingsOf, shownHeadings } from '../lib/quick-query'

export interface ContentsEntry {
  level: number
  text: string
  /** From 1. */
  line: number
}

/**
 * `levels: 2-3` inside a ```toc block — which headings to list.
 *
 * The default skips h1, because in a note whose title is already at the top of
 * the page an h1 is usually that title repeated, and a contents list whose only
 * entry is the name of the note it is in is furniture.
 */
const LEVELS_RE = /^\s*levels?\s*:\s*([1-6])\s*(?:-\s*([1-6]))?\s*$/m

export function contentsLevels(body: string): string {
  const asked = LEVELS_RE.exec(body)
  if (!asked) return '2-6'
  return `${asked[1]}-${asked[2] ?? asked[1]}`
}

/** The note's headings at the levels the block's `body` asks for. */
export function contentsEntries(text: string, body: string): ContentsEntry[] {
  const [min, max] = contentsLevels(body).split('-').map(Number)
  return shownHeadings(headingsOf(text))
    .filter((heading) => heading.level >= min && heading.level <= max)
    .map((heading) => ({ level: heading.level, text: heading.text, line: heading.line + 1 }))
}
