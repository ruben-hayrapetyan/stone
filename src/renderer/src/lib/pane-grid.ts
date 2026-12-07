/**
 * Splits side by side and one above another, as VS Code's editor groups.
 *
 * The panes stay one flat list, so everything that counts panes by index (the
 * split keys, quick open's target pane, the saved layout) keeps working. Each
 * pane names the column it sits in; a pane that names none is a column of its
 * own. The list is kept column by column, top to bottom.
 */

export interface GridPane {
  id: string
  /** The column it shares with the panes above and below it; its own id when absent. */
  column?: string
  /** The column's width as a flex weight; the columns' weights sum to how many there are. */
  size: number
  /** Its height in the column as a flex weight; a column's weights sum to how many panes it has. */
  height?: number
}

/** Past six panes, or four columns, a pane is narrower or shorter than a few lines of prose. */
export const MAX_SPLITS = 6
export const MAX_COLUMNS = 4

export type SplitDirection = 'right' | 'down'

const columnOf = (pane: GridPane): string => pane.column ?? pane.id

export function columnsOf(panes: GridPane[]): { column: string; panes: number[] }[] {
  const columns: { column: string; panes: number[] }[] = []
  panes.forEach((pane, index) => {
    const column = columnOf(pane)
    const found = columns.find((c) => c.column === column)
    if (found) found.panes.push(index)
    else columns.push({ column, panes: [index] })
  })
  return columns
}

/** Why a split can't be made, said to the person who asked for it (decision 124); null when it can. */
export function splitRefusal(panes: GridPane[], direction: SplitDirection): string | null {
  if (panes.length >= MAX_SPLITS) return 'Six splits at most. Close one to split again.'
  if (direction === 'right' && columnsOf(panes).length >= MAX_COLUMNS) return 'Four splits side by side at most. Split down instead.'
  return null
}

export function canSplit(panes: GridPane[], direction: SplitDirection): boolean {
  return splitRefusal(panes, direction) === null
}

/** A new pane beside the column of the pane at `at`, or just below that pane in its column. */
export function insertPane<T extends GridPane>(panes: T[], at: number, pane: T, direction: SplitDirection): T[] {
  const next = [...panes]
  if (direction === 'down') {
    next.splice(at + 1, 0, { ...pane, column: columnOf(panes[at]) })
    return next
  }
  const column = columnsOf(panes).find((c) => c.panes.includes(at))!
  next.splice(column.panes[column.panes.length - 1] + 1, 0, { ...pane, column: undefined })
  return next
}

/** The pane taken out of its column into one of its own, named afresh: the old name may be the column it left. */
export function leaveColumn<T extends GridPane>(pane: T, freshColumn: string): T {
  return { ...pane, column: freshColumn }
}

const weight = (value: number | undefined): number => (value !== undefined && Number.isFinite(value) && value > 0 ? value : 1)

/** Columns together and in order, widths summing to the column count, heights to each column's pane count. */
export function settleGrid<T extends GridPane>(panes: T[]): T[] {
  const columns = columnsOf(panes)
  const widths = columns.map((column) => weight(panes[column.panes[0]].size))
  const totalWidth = widths.reduce((sum, w) => sum + w, 0)
  return columns.flatMap((column, c) => {
    const size = (widths[c] / totalWidth) * columns.length
    const heights = column.panes.map((i) => weight(panes[i].height))
    const totalHeight = heights.reduce((sum, h) => sum + h, 0)
    return column.panes.map((i, k) => ({ ...panes[i], size, height: (heights[k] / totalHeight) * column.panes.length }))
  })
}

export function setColumnSizes<T extends GridPane>(panes: T[], sizes: number[]): T[] {
  const columns = columnsOf(panes)
  if (sizes.length !== columns.length) return panes
  const sized = panes.map((pane) => ({ ...pane, size: sizes[columns.findIndex((c) => c.column === columnOf(pane))] }))
  return settleGrid(sized)
}

export function setRowSizes<T extends GridPane>(panes: T[], column: number, heights: number[]): T[] {
  const target = columnsOf(panes)[column]
  if (!target || heights.length !== target.panes.length) return panes
  const sized = panes.map((pane, i) => (target.panes.includes(i) ? { ...pane, height: heights[target.panes.indexOf(i)] } : pane))
  return settleGrid(sized)
}
