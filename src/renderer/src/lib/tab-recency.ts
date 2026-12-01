/**
 * The order tabs were last used in, for Ctrl+Tab.
 *
 * Ctrl+Tab stepped through the strip in order, so going back to the note you
 * were just in meant counting tabs. As in VS Code it now goes by use: a quick
 * Ctrl+Tab returns to the previous tab, and holding Ctrl lists them all, most
 * recent first.
 */
import { cycleIndex } from './tab-moves'

/** Enough for any window's tabs; older entries are tabs long closed. */
export const RECENT_LIMIT = 100

/** Tab ids, most recently focused first, after focusing `id`. */
export function touchRecent(order: string[], id: string, limit = RECENT_LIMIT): string[] {
  if (order[0] === id) return order
  return [id, ...order.filter((other) => other !== id)].slice(0, limit)
}

/** A pane's tabs, most recently focused first; tabs never focused follow in their order on the strip. */
export function byRecency<T extends { id: string }>(tabs: T[], order: string[]): T[] {
  const rank = new Map(order.map((id, at) => [id, at]))
  const used = tabs.filter((tab) => rank.has(tab.id)).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!)
  return [...used, ...tabs.filter((tab) => !rank.has(tab.id))]
}

/** Where the highlight starts: one step from the current tab, which is first. */
export function firstHighlight(count: number, step: 1 | -1): number {
  return cycleIndex(count, 0, step)
}
