/**
 * ⌘Z in a table cell takes back the table's own edits, and puts the caret back in a cell the table still has
 * (third audit, editor 8). A cell's ⌘Z undid only what was typed in it.
 */
import { history } from '@codemirror/commands'
import { EditorState, Transaction, type TransactionSpec } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { describe, expect, it } from 'vitest'
import {
  findTable,
  historyFromCell,
  insertRow,
  setCell,
  takePendingFocus,
  writeTable
} from '../../src/renderer/src/editor/table'

const TABLE = '| A | B |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |'

/** As much of an editor as the table's writes and its history use. */
function editorOf(doc: string) {
  let focused = false
  const view = {
    state: EditorState.create({ doc, extensions: [history()] }),
    dispatch(change: Transaction | TransactionSpec) {
      view.state = change instanceof Transaction ? change.state : view.state.update(change).state
    },
    focus() {
      focused = true
    }
  }
  return { view: view as unknown as EditorView, focused: () => focused }
}

/** Q typed in the cell holding 4, and Enter: one write, with a row under it. */
function typedAndEntered(view: EditorView): void {
  const model = findTable(view.state.doc, 1)!
  const typed = setCell(model, 2, 1, '4Q')
  writeTable(view, model, insertRow({ ...model, rows: typed.rows, align: typed.align }, 3))
  takePendingFocus(1)
}

describe('undo and redo from a table cell (third audit, editor 8)', () => {
  it('takes back the row and the cell written with it, and keeps the caret in the nearest cell left', () => {
    const { view } = editorOf(TABLE)
    typedAndEntered(view)
    expect(view.state.doc.lines).toBe(5)
    expect(historyFromCell(view, { fromLine: 1, row: 3, col: 0 }, true)).toBe(true)
    expect(view.state.doc.toString()).toBe(TABLE)
    expect(takePendingFocus(1)).toEqual({ row: 2, col: 0 })
  })

  it('brings them back with redo', () => {
    const { view } = editorOf(TABLE)
    typedAndEntered(view)
    historyFromCell(view, { fromLine: 1, row: 3, col: 1 }, true)
    expect(historyFromCell(view, { fromLine: 1, row: 2, col: 1 }, false)).toBe(true)
    expect(view.state.doc.toString()).toContain('| 3   | 4Q  |')
    expect(takePendingFocus(1)).toEqual({ row: 2, col: 1 })
  })

  it('finds the table where an undo above it has moved it', () => {
    const { view } = editorOf(`Intro.\n\n${TABLE}`)
    view.dispatch(view.state.update({ changes: { from: 0, insert: 'One.\nTwo.\n' } }))
    expect(historyFromCell(view, { fromLine: 5, row: 1, col: 1 }, true)).toBe(true)
    expect(takePendingFocus(3)).toEqual({ row: 1, col: 1 })
  })

  it('gives the caret back to the note when the undo takes the table away', () => {
    const { view, focused } = editorOf('Notes.')
    view.dispatch(view.state.update({ changes: { from: view.state.doc.length, insert: `\n\n${TABLE}` } }))
    expect(historyFromCell(view, { fromLine: 3, row: 1, col: 0 }, true)).toBe(true)
    expect(view.state.doc.toString()).toBe('Notes.')
    expect(takePendingFocus(3)).toBeNull()
    expect(focused()).toBe(true)
  })

  it('does nothing when there is nothing to undo or redo', () => {
    const { view } = editorOf(TABLE)
    expect(historyFromCell(view, { fromLine: 1, row: 1, col: 0 }, true)).toBe(false)
    expect(historyFromCell(view, { fromLine: 1, row: 1, col: 0 }, false)).toBe(false)
  })
})
