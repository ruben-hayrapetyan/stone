/**
 * How much of a heading line goes when its `#` marks are hidden.
 *
 * Only the marks were hidden, so the space after `##` stayed, and every heading
 * started a space to the right of the paragraphs around it.
 */

/** Where hiding a mark at `[from, to)` of `line` should end: past the spaces after it, for the mark that opens the line. */
export function hiddenMarkEnd(line: string, from: number, to: number): number {
  if (from !== 0) return to
  let end = to
  while (line[end] === ' ' || line[end] === '\t') end++
  return end
}
