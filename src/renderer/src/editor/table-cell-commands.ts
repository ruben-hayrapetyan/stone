import type { EditorView } from '@codemirror/view'
import { cellWrapped, type InlineMarker } from './format'
import {
  deleteColumn,
  deleteRow,
  findTable,
  insertColumn,
  insertRow,
  writeTable,
  type TableEdit,
  type TableModel
} from './table'

/** A change to a table made from one of its cells, given the table as it will be once the cell is written. */
export type CellOp = (staged: TableModel, row: number, col: number) => TableEdit | null

/**
 * What a table cell's commands do, for the palette and the cell's right-click menu: rows and columns were added and
 * deleted only with ⌥⌘ arrows and ⌥⌘⌫, which nothing announced (decision 605). The keys are the cell's own.
 */
export const TABLE_CELL_ACTIONS: { id: string; label: string; keys: string; op: CellOp }[] = [
  { id: 'table-add-row-above', label: 'Add a table row above', keys: 'Alt+Mod+ArrowUp', op: (t, r) => insertRow(t, r) },
  {
    id: 'table-add-row-below',
    label: 'Add a table row below',
    keys: 'Alt+Mod+ArrowDown',
    op: (t, r) => insertRow(t, r + 1)
  },
  {
    id: 'table-add-column-left',
    label: 'Add a table column to the left',
    keys: 'Alt+Mod+ArrowLeft',
    op: (t, _r, c) => insertColumn(t, c)
  },
  {
    id: 'table-add-column-right',
    label: 'Add a table column to the right',
    keys: 'Alt+Mod+ArrowRight',
    op: (t, _r, c) => insertColumn(t, c + 1)
  },
  { id: 'table-delete-row', label: 'Delete the table row', keys: 'Alt+Mod+Backspace', op: (t, r) => deleteRow(t, r) },
  {
    id: 'table-delete-column',
    label: 'Delete the table column',
    keys: 'Alt+Shift+Mod+Backspace',
    op: (t, _r, c) => deleteColumn(t, c)
  }
]

interface EnteredCell {
  view: EditorView
  fromLine: number
  cell: HTMLElement
  /** Writes what is typed in the cell along with the change. */
  apply: (op: CellOp) => boolean
}

let entered: EnteredCell | null = null
let watching = false

/**
 * The cell the caret went into, which a table command acts on. It stays the one while the palette is open, since a
 * command is chosen there with the caret out of the cell, and is forgotten once the caret goes anywhere else.
 */
export function enterTableCell(cell: EnteredCell): void {
  entered = cell
  if (watching) return
  watching = true
  document.addEventListener('focusin', (event) => {
    const to = event.target as HTMLElement
    if (to !== entered?.cell && !to.closest?.('[role="dialog"]')) entered = null
  })
}

/**
 * Run a change on the cell the caret is in, or was in before the palette opened. What is typed there goes with it.
 * Out of the cell, it was written as the caret left, so the change is made on the note as it is. False when there
 * is no such cell.
 */
export function runInTableCell(op: CellOp): boolean {
  if (!entered || !entered.view.dom.isConnected) return false
  if (document.activeElement === entered.cell && document.hasFocus()) {
    entered.apply(op)
    return true
  }
  const current = findTable(entered.view.state.doc, entered.fromLine)
  if (!current) return false
  const edit = op(current, Number(entered.cell.dataset.row), Number(entered.cell.dataset.col))
  if (edit) writeTable(entered.view, current, edit)
  return true
}

/** The keys that wrap what is selected in a cell, as in the note: they did nothing in a cell (decision 605). */
export const CELL_MARKERS: Record<string, InlineMarker> = { b: '**', i: '*' }

/**
 * Wrap what is selected in a cell in a marker, or unwrap it. Typed in, so the cell's own undo takes it back as it
 * takes back what was typed.
 */
export function wrapInCell(cell: HTMLElement, marker: InlineMarker): void {
  const selection = getSelection()
  if (!selection?.rangeCount) return
  const range = selection.getRangeAt(0)
  const from = offsetIn(cell, range.startContainer, range.startOffset)
  const to = offsetIn(cell, range.endContainer, range.endOffset)
  const next = cellWrapped(cell.textContent ?? '', from, to, marker)
  selection.selectAllChildren(cell)
  document.execCommand('insertText', false, next.text)
  const start = pointAt(cell, next.from)
  const end = pointAt(cell, next.to)
  selection.setBaseAndExtent(start.node, start.offset, end.node, end.offset)
}

/** How many characters of the cell's text come before a point in it. */
function offsetIn(cell: HTMLElement, node: Node, offset: number): number {
  const before = document.createRange()
  before.selectNodeContents(cell)
  before.setEnd(node, offset)
  return before.toString().length
}

/** The text node and offset at a character of the cell's text. */
function pointAt(cell: HTMLElement, at: number): { node: Node; offset: number } {
  const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT)
  let left = at
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = node.textContent?.length ?? 0
    if (left <= length) return { node, offset: left }
    left -= length
  }
  return { node: cell, offset: cell.childNodes.length }
}
