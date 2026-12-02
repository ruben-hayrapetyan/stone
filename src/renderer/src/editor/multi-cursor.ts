import { EditorState, type Extension } from '@codemirror/state'
import { EditorView, rectangularSelection } from '@codemirror/view'
import { highlightSelectionMatches } from '@codemirror/search'

/**
 * Several cursors at once, with VS Code's gestures.
 *
 * The keys were already bound (Mod+D, Mod+Shift+L, Mod+Alt+Up and Down, from
 * CodeMirror's own keymaps), but the editor allowed one selection, so each of
 * them did nothing past the first. The mouse follows VS Code rather than
 * CodeMirror's defaults: Alt+click adds a cursor, and Shift+Alt+drag selects a
 * column, which leaves a plain Alt+drag free to add one cursor.
 */
export function multipleCursors(): Extension[] {
  return [
    EditorState.allowMultipleSelections.of(true),
    EditorView.clickAddsSelectionRange.of((event) => event.altKey && !event.shiftKey),
    rectangularSelection({ eventFilter: (event) => event.altKey && event.shiftKey }),
    highlightSelectionMatches()
  ]
}
