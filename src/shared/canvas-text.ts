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

/** The cards and arrows in place of the file's own, with every other key it held kept where it was. */
export function canvasText(current: string, data: CanvasData): string {
  return JSON.stringify({ ...held(current), nodes: data.nodes, edges: data.edges }, null, 2)
}
