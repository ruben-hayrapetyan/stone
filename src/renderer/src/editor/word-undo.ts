import { EditorState } from '@codemirror/state'
import { isolateHistory } from '@codemirror/commands'

/**
 * Whether typing `inserted` after the character `before` begins a new undo step:
 * at the first letter of a word, or at a line break. A word keeps the space typed
 * after it, so Mod+Z takes back "three" and leaves "one two ".
 */
export function startsUndoStep(before: string, inserted: string): boolean {
  if (inserted.includes('\n')) return true
  if (inserted === '') return false
  return /\S/.test(inserted[0]) && (before === '' || /\s/.test(before))
}

/**
 * The history joins typing done within half a second into one step, so a quick
 * sentence came back all at once. Composed input (an IME) is left alone: its
 * pieces belong together.
 */
export const wordUndo = EditorState.transactionExtender.of((tr) => {
  if (!tr.isUserEvent('input.type') || tr.isUserEvent('input.type.compose')) return null
  let starts = false
  tr.changes.iterChanges((fromA, _toA, _fromB, _toB, inserted) => {
    if (starts) return
    starts = startsUndoStep(tr.startState.doc.sliceString(fromA - 1, fromA), inserted.toString())
  })
  return starts ? { annotations: isolateHistory.of('before') } : null
})
