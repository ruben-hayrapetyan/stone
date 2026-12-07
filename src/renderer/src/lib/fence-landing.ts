/**
 * Where the caret lands on a code block's opening fence (decision 123). The
 * fence is drawn as the block's header, a widget that replaces the whole line,
 * so the editor's own vertical move put the caret at column 0 of it; VS Code
 * keeps the column, as it does on any other line.
 */
import type { Text } from '@codemirror/state'

/**
 * The position to put the caret at, when a move from `head` that the editor
 * would land at `landed` reaches a fence in `fences` (opening lines drawn as a
 * header) from the line next to it; null for any other move.
 */
export function stepOntoFence(doc: Text, head: number, landed: number, fences: ReadonlySet<number>): number | null {
  const from = doc.lineAt(head)
  const to = doc.lineAt(landed)
  if (!fences.has(to.number) || Math.abs(to.number - from.number) !== 1) return null
  return to.from + Math.min(head - from.from, to.length)
}
