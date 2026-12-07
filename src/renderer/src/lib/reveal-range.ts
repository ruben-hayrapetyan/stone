import type { Text } from '@codemirror/state'

/** Where a match sits on its line, counted from the line's start. */
export interface LineMatch {
  from: number
  to: number
}

/**
 * The selection a jump to a line lands on (decision 124): the matched words
 * when a search found some, else the start of the line. The note may have
 * changed since the search ran, so the line and the match are kept inside the
 * note rather than trusted.
 */
export function revealRange(doc: Text, line: number, match?: LineMatch | null): { anchor: number; head: number } {
  const landed = doc.line(Math.min(Math.max(line + 1, 1), doc.lines))
  if (!match) return { anchor: landed.from, head: landed.from }
  const inLine = (column: number): number => landed.from + Math.min(Math.max(column, 0), landed.length)
  const [start, end] = [inLine(match.from), inLine(match.to)].sort((a, b) => a - b)
  return { anchor: start, head: end }
}
