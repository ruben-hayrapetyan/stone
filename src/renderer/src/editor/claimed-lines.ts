import type { Text } from '@codemirror/state'

/**
 * Whether every line from `from` to `to` is drawn by a block in its place: a table, math, a contents block.
 *
 * The inline pass leaves such a stretch alone. One that only begins on a block's line is still read: the whole
 * note begins on line 1, and skipping it whenever a note opened with a block left all its markdown raw
 * (decision 297). The walk stops at the first line no block draws, so the note's root costs a line or two.
 */
export function onlyClaimed(doc: Text, claimed: ReadonlySet<number>, from: number, to: number): boolean {
  const last = doc.lineAt(to).number
  for (let n = doc.lineAt(from).number; n <= last; n++) if (!claimed.has(n)) return false
  return true
}
