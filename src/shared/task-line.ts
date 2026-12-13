/**
 * The line a task ticked from the task list is on now (decision 466). The list knows a task by the line it was indexed
 * at, and typing saved just before the tick can move it, where that line was ticked whatever it held. The nearest
 * line holding the task as it was indexed, the earlier of two as near; null when the note no longer holds it.
 */
export function taskLineIn(lines: string[], line: number, raw: string): number | null {
  let found: number | null = null
  lines.forEach((each, index) => {
    if (each === raw && (found === null || Math.abs(index - line) < Math.abs(found - line))) found = index
  })
  return found
}
