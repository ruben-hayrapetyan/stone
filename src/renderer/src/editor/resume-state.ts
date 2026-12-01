/**
 * Bringing back a note's remembered editor state.
 *
 * Each editor keeps the state of the notes it showed, so going back to one
 * resumes its caret, undo history and folds. That state carried the extensions
 * of the editor that made it, change listener included. Once that editor had
 * closed (its last tab closed, a PDF shown in the pane, a split closed), the
 * next one to show the note reused the state, and every keystroke reached the
 * dead editor's listener, which saved it under the note that editor showed last,
 * overwriting it. The state now takes on the extensions of the editor resuming
 * it; fields both share, such as the undo history, keep their values.
 */
import { EditorState, StateEffect, type Extension } from '@codemirror/state'

/** The remembered state under these extensions, or null when there is none or the note has changed since. */
export function resumable(remembered: EditorState | undefined, text: string, extensions: Extension): EditorState | null {
  if (!remembered || remembered.doc.toString() !== text) return null
  return remembered.update({ effects: StateEffect.reconfigure.of(extensions) }).state
}
