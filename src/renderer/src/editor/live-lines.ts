/**
 * Which lines show their markdown as typed.
 *
 * The live preview drew the caret's line as raw markdown so it could be edited,
 * and did so whether or not the editor had focus. A note opened from the tree
 * or quick open leaves focus there, so the note opened with one line of `**`
 * and `[[` in it that nobody was editing. Now a line shows its markdown only
 * while the editor has focus, as in Obsidian.
 *
 * While a click is under way what was shown before it stays shown (decision
 * 123): revealing a line's markup moves its words, so the second click of a
 * double-click landed on other text.
 */
import { type EditorSelection, type EditorState, StateEffect, StateField, type Transaction } from '@codemirror/state'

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

/** What decides the markdown shown: the selection, and whether the editor counts as focused. */
export interface Revealing {
  focused: boolean
  selection: EditorSelection
}

/** True to hold what is revealed now, false to let go. */
export const holdReveal = StateEffect.define<boolean>()

/** What was revealed when a click began, while it is under way; null otherwise. */
export const revealHold = StateField.define<Revealing | null>({
  create: () => null,
  update(held, tr) {
    for (const effect of tr.effects) {
      if (effect.is(holdReveal)) held = effect.value ? (held ?? { focused: hasEditorFocus(tr.startState), selection: tr.startState.selection }) : null
    }
    // Held positions would point at the wrong text after an edit, and a reused state belongs to an editor not being clicked.
    return tr.docChanged || tr.reconfigured ? null : held
  }
})

export function revealing(state: EditorState): Revealing {
  return state.field(revealHold, false) ?? { focused: hasEditorFocus(state), selection: state.selection }
}

/** A transaction after which other lines may show their markdown, though the selection did not move. */
export function changesReveal(tr: Transaction): boolean {
  return tr.effects.some((effect) => effect.is(setEditorFocus) || effect.is(holdReveal))
}

/** The lines the selection touches while the editor has focus; none while it doesn't. */
export function liveLines(state: EditorState): Set<number> {
  const lines = new Set<number>()
  const { focused, selection } = revealing(state)
  if (!focused) return lines
  for (const range of selection.ranges) {
    const first = state.doc.lineAt(range.from).number
    const last = state.doc.lineAt(range.to).number
    for (let n = first; n <= last; n++) lines.add(n)
  }
  return lines
}
