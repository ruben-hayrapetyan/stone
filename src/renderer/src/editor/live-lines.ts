/**
 * Which lines show their markdown as typed.
 *
 * The live preview drew the caret's line as raw markdown so it could be edited,
 * and did so whether or not the editor had focus. A note opened from the tree
 * or quick open leaves focus there, so the note opened with one line of `**`
 * and `[[` in it that nobody was editing. Now a line shows its markdown only
 * while the editor has focus, as in Obsidian.
 */
import { type EditorState, StateEffect, StateField, type Transaction } from '@codemirror/state'

export const setEditorFocus = StateEffect.define<boolean>()

/** Whether this editor has focus, kept in the state so state fields can read it too. */
export const editorFocus = StateField.define<boolean>({
  create: () => false,
  update(focused, tr) {
    for (const effect of tr.effects) if (effect.is(setEditorFocus)) focused = effect.value
    // A remembered state is reused by a new editor, which hasn't been focused yet.
    if (tr.reconfigured && !changesFocus(tr)) return false
    return focused
  }
})

/** Whether the editor has focus; false in a state without the field. */
export function hasEditorFocus(state: EditorState): boolean {
  return state.field(editorFocus, false) ?? false
}

/** A transaction that moved focus into or out of the editor. */
export function changesFocus(tr: Transaction): boolean {
  return tr.effects.some((effect) => effect.is(setEditorFocus))
}

/** The lines the selection touches while the editor has focus; none while it doesn't. */
export function liveLines(state: EditorState): Set<number> {
  const lines = new Set<number>()
  if (!hasEditorFocus(state)) return lines
  for (const range of state.selection.ranges) {
    const first = state.doc.lineAt(range.from).number
    const last = state.doc.lineAt(range.to).number
    for (let n = first; n <= last; n++) lines.add(n)
  }
  return lines
}
