import type { Text } from '@codemirror/state'

const HEADING = /^ {0,3}(#{1,6})\s/

/** How deep the heading on a line is, from 1 for `#`, or 0 when the line is not a heading. */
export function headingLevel(text: string): number {
  return HEADING.exec(text)?.[1].length ?? 0
}

/**
 * Whether a heading has anything under it to fold: a line before the next heading as high. Only the line under it
 * needs reading. Finding where its section ends read the rest of the note, and the twisty of a note's first heading
 * did so at every key while it was on screen, 16 ms in 60,000 lines (decision 656).
 */
export function headingFolds(doc: Text, lineNumber: number, level: number): boolean {
  if (lineNumber >= doc.lines) return false
  const next = headingLevel(doc.line(lineNumber + 1).text)
  return next === 0 || next > level
}
