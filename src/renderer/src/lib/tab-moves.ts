/**
 * Closing, reopening and stepping through tabs from the keyboard.
 *
 * Mod+W closed the whole window, and nothing closed, reopened or switched a
 * tab without the mouse. Closed tabs are remembered here, newest last, with
 * where they sat and their back-and-forward history, so Mod+Shift+T can put
 * each back as it was.
 */
import type { Pane, Tab } from '../store'
import type { Place } from './nav-history'

export interface ClosedTab {
  relPath: string
  paneId: string
  /** Its place in the pane when it closed. */
  index: number
  history: Place[]
  historyIndex: number
}

export const CLOSED_TAB_LIMIT = 20

/**
 * What to remember of the tabs about to close, right to left: the last remembered comes back first, so tabs closed
 * together come back left to right, each to its place. Left to right, the rightmost came back first into a strip too
 * short for its place, and the order was lost (decision 666).
 */
export function closedTabs(pane: Pane, tabIds: string[]): ClosedTab[] {
  return pane.tabs
    .flatMap((tab, index) =>
      tabIds.includes(tab.id) ? [{ relPath: tab.relPath, paneId: pane.id, index, history: tab.history, historyIndex: tab.index }] : []
    )
    .reverse()
}

/** Add closed tabs as the newest; a note closed again replaces its older entry. */
export function rememberClosed(stack: ClosedTab[], closed: ClosedTab[]): ClosedTab[] {
  const all = [...stack, ...closed]
  const latest = new Map(all.map((entry, at) => [entry.relPath, at]))
  return all.filter((entry, at) => latest.get(entry.relPath) === at).slice(-CLOSED_TAB_LIMIT)
}

/** The newest closed tab whose note still exists; notes that are gone are dropped on the way. */
export function takeReopenable(stack: ClosedTab[], exists: (relPath: string) => boolean): { entry: ClosedTab | null; rest: ClosedTab[] } {
  const rest = [...stack]
  while (rest.length > 0) {
    const entry = rest.pop()!
    if (exists(entry.relPath)) return { entry, rest }
  }
  return { entry: null, rest }
}

/** Put a closed tab back in its pane at its place, or in the active pane if its own has closed, and focus it. */
export function reopenInto(panes: Pane[], activePane: number, entry: ClosedTab, newId: () => string): { panes: Pane[]; activePane: number } {
  const own = panes.findIndex((pane) => pane.id === entry.paneId)
  const target = own === -1 ? activePane : own
  const pane = panes[target]
  const open = pane.tabs.findIndex((tab) => tab.relPath === entry.relPath)
  let next: Pane
  if (open !== -1) next = { ...pane, active: open }
  else {
    const at = own === -1 ? 0 : Math.min(entry.index, pane.tabs.length)
    const tab: Tab = { id: newId(), relPath: entry.relPath, history: entry.history, index: entry.historyIndex, preview: false }
    next = { ...pane, tabs: [...pane.tabs.slice(0, at), tab, ...pane.tabs.slice(at)], active: at }
  }
  return { panes: panes.map((p, i) => (i === target ? next : p)), activePane: target }
}

/** The tab a step away from the active one, wrapping around at either end. */
export function cycleIndex(count: number, active: number, step: 1 | -1): number {
  if (count < 2) return 0
  return (active + step + count) % count
}

/** The tab a number key picks: 9 is the last tab however many there are, as in VS Code (decision 176). */
export function tabForNumber(count: number, number: number): number | null {
  if (number === 9) return count > 0 ? count - 1 : null
  return indexForNumber(count, number)
}

/** The place a number key picks, counting from 1, or null when there is nothing there. */
export function indexForNumber(count: number, number: number): number | null {
  return Number.isInteger(number) && number >= 1 && number <= count ? number - 1 : null
}

/**
 * The pane once these tabs close. The tab being read stays the one shown,
 * wherever it now sits; only when it closes does another take its place, the
 * nearest to its right, else to its left, as in VS Code.
 */
export function closeInPane(pane: Pane, tabIds: string[]): Pane {
  const closing = new Set(tabIds)
  const tabs = pane.tabs.filter((t) => !closing.has(t.id))
  if (tabs.length === pane.tabs.length) return pane
  const kept = tabs.indexOf(pane.tabs[pane.active])
  if (kept !== -1) return { ...pane, tabs, active: kept }
  const toRight = pane.tabs.slice(pane.active + 1).find((t) => !closing.has(t.id))
  return { ...pane, tabs, active: toRight ? tabs.indexOf(toRight) : Math.max(0, tabs.length - 1) }
}
