import { startHistory } from './nav-history'
import type { Pane, Tab } from '../store'

/**
 * The tabs and splits a vault had open, saved as they change and brought back
 * when the window opens it again, as VS Code does. Only what is needed to put
 * them back is kept: each tab's note and whether it is a preview, the tab in
 * front, each pane's width, and which pane is active. What comes back is read
 * defensively, since it outlives the code that wrote it.
 */

export interface SavedLayout {
  version: 1
  activePane: number
  panes: { size: number; active: number; tabs: { relPath: string; preview: boolean }[] }[]
}

export function layoutToSave(panes: Pane[], activePane: number): SavedLayout {
  const kept = panes.filter((pane) => pane.tabs.length > 0)
  return {
    version: 1,
    activePane: Math.max(0, kept.indexOf(panes[activePane])),
    panes: kept.map((pane) => ({
      size: pane.size,
      active: pane.active,
      tabs: pane.tabs.map((tab) => ({ relPath: tab.relPath, preview: tab.preview }))
    }))
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

/** An index into `length` things, from a number that may be anything. */
const clampIndex = (value: unknown, length: number): number =>
  typeof value === 'number' && Number.isInteger(value) ? Math.max(0, Math.min(value, length - 1)) : 0

/** Where `wanted` went among the survivors, else the nearest survivor after it, else before it. */
function nearestKept(kept: boolean[], wanted: number): number {
  const before = (to: number): number => kept.slice(0, to).filter(Boolean).length
  if (kept[wanted]) return before(wanted)
  const after = kept.findIndex((k, i) => k && i > wanted)
  return after !== -1 ? before(after) : before(kept.length) - 1
}

function restorePane(raw: unknown, exists: (relPath: string) => boolean, newId: (prefix: string) => string): Pane | null {
  if (!isRecord(raw) || !Array.isArray(raw.tabs) || raw.tabs.length === 0) return null
  const tabs: (Tab | null)[] = raw.tabs.map((saved) =>
    isRecord(saved) && typeof saved.relPath === 'string' && exists(saved.relPath)
      ? { id: newId('tab'), relPath: saved.relPath, ...startHistory(saved.relPath), preview: saved.preview === true }
      : null
  )
  const kept = tabs.filter((tab): tab is Tab => tab !== null)
  if (kept.length === 0) return null
  const active = nearestKept(tabs.map(Boolean), clampIndex(raw.active, tabs.length))
  // A preview tab means something only while there is one of it.
  const previews = kept.filter((tab) => tab.preview).length
  const settled = previews > 1 ? kept.map((tab, i) => (i === active ? tab : { ...tab, preview: false })) : kept
  const size = typeof raw.size === 'number' && Number.isFinite(raw.size) && raw.size > 0 ? raw.size : 1
  return { id: newId('pane'), tabs: settled, active, size }
}

/** The panes to open from what was saved, or null when there is nothing to bring back. */
export function layoutToRestore(
  raw: unknown,
  exists: (relPath: string) => boolean,
  newId: (prefix: string) => string
): { panes: Pane[]; activePane: number } | null {
  if (!isRecord(raw) || raw.version !== 1 || !Array.isArray(raw.panes) || raw.panes.length === 0) return null
  const restored = raw.panes.map((pane) => restorePane(pane, exists, newId))
  const panes = restored.filter((pane): pane is Pane => pane !== null)
  if (panes.length === 0) return null
  // Widths are weights summing to the pane count, so a closed split's share goes to the rest.
  const total = panes.reduce((sum, pane) => sum + pane.size, 0)
  const activePane = nearestKept(restored.map(Boolean), clampIndex(raw.activePane, restored.length))
  return { panes: panes.map((pane) => ({ ...pane, size: (pane.size / total) * panes.length })), activePane }
}
