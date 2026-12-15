import { EditorSelection } from '@codemirror/state'
import type { EditorView, KeyBinding } from '@codemirror/view'
import { selectLines } from '../lib/line-select'
import { goToLine } from '../quick-open-request'

/**
 * Line keys as VS Code has them, where CodeMirror's defaults differ. Mod+Shift+K
 * needs nothing here: with the link key moved off it, CodeMirror's own binding
 * deletes the line. Ctrl+G is also the palette's Go to line, quick open with `:`
 * typed; it is bound in the editor too so that it wins over Find next, which
 * has Mod+G where Ctrl is Mod.
 */
export function selectLinesAtEachCursor(view: EditorView): boolean {
  const { state } = view
  const text = state.doc.toString()
  const ranges = state.selection.ranges.map((range) => {
    const [from, to] = selectLines(text, range.from, range.to)
    return EditorSelection.range(from, to)
  })
  view.dispatch({ selection: EditorSelection.create(ranges, state.selection.mainIndex), scrollIntoView: true })
  return true
}

export const vscodeLineKeys: KeyBinding[] = [
  { key: 'Mod-l', run: selectLinesAtEachCursor },
  { key: 'Ctrl-g', run: goToLine }
]
