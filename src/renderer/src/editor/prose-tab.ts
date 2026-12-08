import { EditorSelection, countColumn, type EditorState } from '@codemirror/state'
import { getIndentUnit } from '@codemirror/language'
import type { Command } from '@codemirror/view'
import { fencesOf } from './fence-index'
import { itemAt } from './lists'

/** The spaces that take `column` to the next multiple of `unit`: always at least one. */
export function spacesToNextStop(column: number, unit: number): string {
  return ' '.repeat(unit - (column % unit))
}

/** A line of ordinary text: not in a code block or display maths, and not a list item. */
function plainProse(state: EditorState, pos: number): boolean {
  const line = state.doc.lineAt(pos)
  return !fencesOf(state.doc).has(line.number) && itemAt(line) === null
}

/**
 * Tab with a bare caret in prose: spaces up to the next stop, the way a word
 * processor's Tab moves the text after the caret along. It used to indent the
 * whole line, which in markdown can turn a paragraph into a code block. A
 * selection, a list item and code keep their own Tab.
 */
export const proseTab: Command = (view) => {
  const { state } = view
  if (state.selection.ranges.some((range) => !range.empty || !plainProse(state, range.head))) return false
  const unit = getIndentUnit(state)
  view.dispatch({
    ...state.changeByRange((range) => {
      const line = state.doc.lineAt(range.head)
      const column = countColumn(line.text.slice(0, range.head - line.from), state.tabSize)
      const insert = spacesToNextStop(column, unit)
      return { changes: { from: range.head, insert }, range: EditorSelection.cursor(range.head + insert.length) }
    }),
    scrollIntoView: true,
    userEvent: 'input'
  })
  return true
}
