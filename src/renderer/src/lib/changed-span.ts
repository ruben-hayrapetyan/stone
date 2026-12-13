/**
 * The one span of `before` that differs from `after`, with what goes there: what both begin with and end with is left
 * out, so putting a change made outside Stone into an open file keeps the caret and the scroll where they were
 * wherever the change is away from them (decision 457). Null when the two are the same.
 */
export function changedSpan(before: string, after: string): { from: number; to: number; insert: string } | null {
  if (before === after) return null
  const shorter = Math.min(before.length, after.length)
  let start = 0
  while (start < shorter && before[start] === after[start]) start++
  let end = 0
  while (end < shorter - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++
  return { from: start, to: before.length - end, insert: after.slice(start, after.length - end) }
}
