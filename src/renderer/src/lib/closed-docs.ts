/**
 * The notes a window holds the text of: those a tab shows, and those closed before their last changes were saved,
 * until they are (decision 694). Every note opened was held for the window's life, so after opening and closing a
 * few large ones the window held millions of characters no tab showed, each read again on every change outside.
 */
export function docsKept<D extends { dirty: boolean }>(
  docs: Record<string, D>,
  panes: readonly { tabs: readonly { relPath: string }[] }[]
): Record<string, D> {
  const shown = new Set(panes.flatMap((pane) => pane.tabs.map((tab) => tab.relPath)))
  const wanted = (relPath: string): boolean => shown.has(relPath) || docs[relPath].dirty
  if (Object.keys(docs).every(wanted)) return docs
  return Object.fromEntries(Object.entries(docs).filter(([relPath]) => wanted(relPath)))
}
