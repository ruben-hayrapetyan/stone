/**
 * Lists of what was used last, most recent first: commands for the palette and
 * notes for quick open. They are kept in local storage, which is on disk since
 * decision 50, so they survive a relaunch.
 */
import { touchRecent } from './tab-recency'

export const RECENT_LIMIT = 50

export function remember(list: string[], name: string, limit = RECENT_LIMIT): string[] {
  return touchRecent(list, name, limit)
}

/** A stored list, or an empty one for anything else, so a damaged entry never breaks the palette. */
export function parseRecent(raw: string | null): string[] {
  try {
    const value: unknown = JSON.parse(raw ?? '[]')
    return Array.isArray(value) && value.every((item) => typeof item === 'string') ? value : []
  } catch {
    return []
  }
}

/** Recently used items first, most recent first; the rest keep their order. */
export function byRecent<T>(items: T[], nameOf: (item: T) => string, recent: string[]): T[] {
  const rank = new Map(recent.map((name, at) => [name, at]))
  const used = items.filter((item) => rank.has(nameOf(item))).sort((a, b) => rank.get(nameOf(a))! - rank.get(nameOf(b))!)
  return [...used, ...items.filter((item) => !rank.has(nameOf(item)))]
}
