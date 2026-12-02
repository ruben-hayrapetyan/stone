/**
 * Marks along the scrollbar, as VS Code's overview ruler draws them: where the
 * headings, the search hits and the cursor are in the whole note, so a long
 * note can be read at a glance and jumped through.
 */

export interface OverviewItem {
  kind: string
  /** Pixels from the top of the page. */
  top: number
}

/** An item placed on the track, keeping whatever else it carried. */
export type OverviewMark<T extends OverviewItem = OverviewItem> = Omit<T, 'top'> & {
  /** Pixels from the top of the track. */
  at: number
}

/** A mark's height, and the least gap between two of a kind before they are drawn as one. */
const MARK = 2

export function overviewMarks<T extends OverviewItem>(items: T[], pageHeight: number, trackHeight: number): OverviewMark<T>[] {
  if (pageHeight <= 0) return []
  const placed = items
    .map(({ top, ...rest }) => ({ ...rest, at: Math.min(Math.max(0, (top * trackHeight) / pageHeight), trackHeight - MARK) }))
    .sort((a, b) => a.at - b.at)
  const last = new Map<string, number>()
  return placed.filter((mark) => {
    const previous = last.get(mark.kind)
    if (previous !== undefined && mark.at - previous < MARK) return false
    last.set(mark.kind, mark.at)
    return true
  })
}
