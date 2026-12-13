/**
 * The text a canvas is saved as (decision 320). A canvas file may hold keys beside its cards and arrows, such as the
 * `metadata` the Advanced Canvas plugin writes, and Stone wrote the cards and arrows alone, so the first card moved
 * threw the rest away.
 */
import { withoutByteOrderMark } from './line-endings'
import type { CanvasData } from './types'

/** What the file held as a JSON object, or nothing for a new file or text that is not one. */
function held(text: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(withoutByteOrderMark(text))
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** A value as JSON with every object's keys in order, so the order they were written in does not count. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))
    return `{${entries.map(([key, inner]) => `${JSON.stringify(key)}:${canonical(inner)}`).join(',')}}`
  }
  return JSON.stringify(value)
}

/**
 * Whether two boards hold the same cards and arrows, in the same order, whatever order each card's keys are in, since
 * Obsidian may write them in another without changing the card (decision 465).
 */
export function sameBoard(a: CanvasData, b: CanvasData): boolean {
  return canonical([a.nodes, a.edges]) === canonical([b.nodes, b.edges])
}

/** The cards and arrows in place of the file's own, with every other key it held kept where it was. */
export function canvasText(current: string, data: CanvasData): string {
  return JSON.stringify({ ...held(current), nodes: data.nodes, edges: data.edges }, null, 2)
}
