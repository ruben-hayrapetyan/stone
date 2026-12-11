import { create } from 'zustand'
import { clickSelection, keepDrawn, NOTHING_SELECTED, selectAll, type Row, type Selection } from './lib/tree-multi'

/**
 * The rows selected in the file tree (decision 121). In a small store of its
 * own: the rows draw from it, moving and trashing act on it, and a new note
 * goes beside the row last clicked.
 */
export const useTreeSelection = create<Selection>(() => NOTHING_SELECTED)

/** Select one row, as focusing it or opening its note does. */
export function selectTreeRow(row: Row | null): void {
  useTreeSelection.setState(row ? { rows: [row], anchor: row } : NOTHING_SELECTED)
}

/** A click on a row; `order` is the rows on screen, top to bottom. */
export function clickTreeRow(row: Row, how: 'plain' | 'toggle' | 'range', order: Row[]): void {
  useTreeSelection.setState(clickSelection(useTreeSelection.getState(), row, how, order))
}

/** Let go of the rows no longer drawn, as Collapse all or the filter hides them. */
export function keepDrawnRows(drawn: (row: Row) => boolean): void {
  const selection = useTreeSelection.getState()
  const kept = keepDrawn(selection, drawn)
  if (kept !== selection) useTreeSelection.setState(kept)
}

/** Select every row shown, as ⌘A in the tree does. */
export function selectAllRows(order: Row[]): void {
  useTreeSelection.setState(selectAll(useTreeSelection.getState(), order))
}

/** The row a new note goes beside: the one last clicked. */
export function treeSelection(): Row | null {
  return useTreeSelection.getState().anchor
}

export function isSelected(selection: Selection, kind: Row['kind'], path: string): boolean {
  return selection.rows.some((row) => row.kind === kind && row.path === path)
}
