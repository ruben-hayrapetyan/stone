import type { SearchMatch } from './types'

/**
 * The rows a vault search lists for one note. As in VS Code, every match is a
 * row of its own: the search used to show a note's first four lines and mark
 * only the first match on each, so a note with 160 matches looked like it had 4.
 */

/** Enough for any note a person reads; past it the note's count still says how many there are. */
export const MAX_ROWS = 1000
const DISPLAY_CHARS = 240

export function lineMatches(raw: string, matcher: RegExp): SearchMatch[] {
  const global = new RegExp(matcher.source, matcher.flags.includes('g') ? matcher.flags : `${matcher.flags}g`)
  const rows: SearchMatch[] = []
  const lines = raw.split('\n')
  for (let line = 0; line < lines.length && rows.length < MAX_ROWS; line++) {
    const whole = lines[line]
    const indent = whole.length - whole.trimStart().length
    const text = whole.trim().slice(0, DISPLAY_CHARS)
    for (const match of whole.matchAll(global)) {
      if (rows.length >= MAX_ROWS) break
      // A match of nothing has nothing to mark or replace.
      if (match[0] === '') continue
      rows.push({ line, text, indent, from: match.index, to: match.index + match[0].length, matched: match[0] })
    }
  }
  return rows
}
