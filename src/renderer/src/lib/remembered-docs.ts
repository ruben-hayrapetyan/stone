/**
 * Which remembered editor states to let go of: the notes left longest ago, once more than `most` are held, but never a
 * note still open in a tab. Only the tab on screen has an editor, so an open tab's state is its undo history, caret and
 * scroll; dropped after 24 other notes were shown, a window of 30 tabs lost them by being gone through (decision 650).
 */
export function docsToForget(leftOrder: readonly string[], open: ReadonlySet<string>, most: number): string[] {
  const closed = leftOrder.filter((key) => !open.has(key))
  return closed.slice(0, Math.max(0, closed.length - most))
}
