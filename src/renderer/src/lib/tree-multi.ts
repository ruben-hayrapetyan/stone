import type { TreeRow } from './new-note-folder'
import { dropMove, type Move } from './tree-drop'

/**
 * Selecting several rows of the file tree, as in VS Code's explorer (decision
 * 121): a plain click selects one, Cmd- or Ctrl-click adds or removes one, and
 * Shift-click selects from the last row clicked to this one. Moving and
 * trashing then act on all of them.
 */

export type Row = TreeRow

export interface Selection {
  rows: Row[]
  /** Where a range starts: the row last clicked plainly or toggled. */
  anchor: Row | null
}

export const NOTHING_SELECTED: Selection = { rows: [], anchor: null }

const same = (a: Row, b: Row): boolean => a.kind === b.kind && a.path === b.path

/** The selection after a click on `row`; `order` is the rows on screen, top to bottom. */
export function clickSelection(selection: Selection, row: Row, how: 'plain' | 'toggle' | 'range', order: Row[]): Selection {
  if (how === 'toggle') {
    const without = selection.rows.filter((selected) => !same(selected, row))
    return { rows: without.length < selection.rows.length ? without : [...selection.rows, row], anchor: row }
  }
  const from = how === 'range' && selection.anchor ? order.findIndex((shown) => same(shown, selection.anchor!)) : -1
  const to = order.findIndex((shown) => same(shown, row))
  if (from === -1 || to === -1) return { rows: [row], anchor: row }
  return { rows: order.slice(Math.min(from, to), Math.max(from, to) + 1), anchor: selection.anchor }
}

/** The rows without those inside a folder that is also among them: acting on the folder covers them. */
export function topLevel(rows: Row[]): Row[] {
  const folders = rows.filter((row) => row.kind === 'folder')
  return rows.filter((row) => !folders.some((folder) => row.path.startsWith(`${folder.path}/`)))
}

/** What an action on `row` applies to: every selected row when it is one of several, else itself. */
export function actedOn(selection: Selection, row: Row): Row[] {
  const among = selection.rows.length > 1 && selection.rows.some((selected) => same(selected, row))
  return among ? topLevel(selection.rows) : [row]
}

/** The moves that put these rows into a folder, leaving out any that are there already or can't go. */
export function movesInto(rows: Row[], into: string): Move[] {
  return topLevel(rows).flatMap((row) => dropMove(row, into) ?? [])
}

/** The folder among the rows that `into` is or is inside, which no move can put there; null when there is none. */
export function intoItself(rows: Row[], into: string): Row | null {
  return rows.find((row) => row.kind === 'folder' && (into === row.path || into.startsWith(`${row.path}/`))) ?? null
}

/**
 * The selection without the rows no longer drawn, as Collapse all or the filter hides them, so that nothing out
 * of sight is moved or trashed (decision 149); the same selection when every row is still drawn.
 */
export function keepDrawn(selection: Selection, drawn: (row: Row) => boolean): Selection {
  const rows = selection.rows.filter(drawn)
  return rows.length === selection.rows.length ? selection : { rows, anchor: selection.anchor }
}

/** Every row shown, as ⌘A selects them; a Shift-click range still starts where it did. */
export function selectAll(selection: Selection, order: Row[]): Selection {
  return { rows: order, anchor: selection.anchor }
}

const LISTED = 10

/** The rows one to a line, as VS Code's question before trashing names them; past ten, how many more. */
export function rowList(rows: Row[]): string {
  const names = rows.slice(0, LISTED).map((row) => (row.kind === 'folder' ? `${row.path}/` : row.path))
  const more = rows.length - LISTED
  return (more > 0 ? [...names, `and ${more} more`] : names).join('\n')
}
