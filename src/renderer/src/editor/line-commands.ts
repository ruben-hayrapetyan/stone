import { EditorSelection, type EditorState, type SelectionRange } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { changeCase, joinLines, sortLines, type CaseMode } from '../lib/line-ops'

/**
 * Sort lines, join lines and change case at every cursor, as VS Code does
 * them. The text work is in `lib/line-ops`; this decides what each cursor
 * covers and keeps the selection on the result.
 */

/** The whole lines a selection touches. One ending at the start of a line leaves that line out, as VS Code does. */
function linesOf(state: EditorState, range: SelectionRange): { from: number; to: number } {
  const first = state.doc.lineAt(range.from)
  let last = state.doc.lineAt(range.to)
  if (!range.empty && range.to === last.from && last.number > first.number) last = state.doc.line(last.number - 1)
  return { from: first.from, to: last.to }
}

function replaceLines(view: EditorView, rewrite: (text: string) => string, widen: (state: EditorState, range: SelectionRange) => { from: number; to: number }): boolean {
  const { state } = view
  view.dispatch(
    state.changeByRange((range) => {
      const { from, to } = widen(state, range)
      const insert = rewrite(state.sliceDoc(from, to))
      return { changes: { from, to, insert }, range: range.empty ? range : EditorSelection.range(from, from + insert.length) }
    }),
    { scrollIntoView: true, userEvent: 'input' }
  )
  return true
}

export function sortSelectedLines(view: EditorView): boolean {
  return replaceLines(view, sortLines, linesOf)
}

/** With nothing selected, the line joins the one below, as in VS Code. */
export function joinSelectedLines(view: EditorView): boolean {
  return replaceLines(view, joinLines, (state, range) => {
    const lines = linesOf(state, range)
    const last = state.doc.lineAt(lines.to)
    const single = state.doc.lineAt(lines.from).number === last.number
    return single && last.number < state.doc.lines ? { from: lines.from, to: state.doc.line(last.number + 1).to } : lines
  })
}

/** The selection, or the word at the cursor when nothing is selected. */
export function changeSelectionCase(view: EditorView, mode: CaseMode): boolean {
  const { state } = view
  view.dispatch(
    state.changeByRange((range) => {
      const span = range.empty ? (state.wordAt(range.head) ?? range) : range
      const insert = changeCase(state.sliceDoc(span.from, span.to), mode)
      const selection = range.empty ? range : EditorSelection.range(span.from, span.from + insert.length)
      return { changes: { from: span.from, to: span.to, insert }, range: selection }
    }),
    { userEvent: 'input' }
  )
  return true
}
