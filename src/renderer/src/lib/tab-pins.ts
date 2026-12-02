/**
 * Pinned tabs, as VS Code's: they sit first in the strip, stay through
 * "Close others" and "Close all", and Mod+W leaves them open.
 */

export interface PinnableTab {
  id: string
  pinned?: boolean
  preview: boolean
}

/** Pinned tabs first, each group in its own order; the same list when it is already so. */
export function settlePins<T extends PinnableTab>(tabs: T[]): T[] {
  const sorted = [...tabs.filter((t) => t.pinned), ...tabs.filter((t) => !t.pinned)]
  return sorted.every((tab, i) => tab === tabs[i]) ? tabs : sorted
}

export function pinTab<T extends PinnableTab>(tabs: T[], id: string): T[] {
  const tab = tabs.find((t) => t.id === id)
  if (!tab || tab.pinned) return tabs
  const rest = tabs.filter((t) => t !== tab)
  const pinnedCount = rest.filter((t) => t.pinned).length
  return [...rest.slice(0, pinnedCount), { ...tab, pinned: true, preview: false }, ...rest.slice(pinnedCount)]
}

export function unpinTab<T extends PinnableTab>(tabs: T[], id: string): T[] {
  const tab = tabs.find((t) => t.id === id)
  if (!tab || !tab.pinned) return tabs
  const rest = tabs.filter((t) => t !== tab)
  const pinnedCount = rest.filter((t) => t.pinned).length
  return [...rest.slice(0, pinnedCount), { ...tab, pinned: false }, ...rest.slice(pinnedCount)]
}

export type CloseMode = 'others' | 'right' | 'all'

/** The tabs a bulk close takes, never a pinned one. */
export function closableIds(tabs: PinnableTab[], mode: CloseMode, keepId: string): string[] {
  const at = tabs.findIndex((t) => t.id === keepId)
  if (at === -1) return []
  const chosen = mode === 'all' ? tabs : mode === 'right' ? tabs.slice(at + 1) : tabs.filter((t) => t.id !== keepId)
  return chosen.filter((t) => !t.pinned).map((t) => t.id)
}
