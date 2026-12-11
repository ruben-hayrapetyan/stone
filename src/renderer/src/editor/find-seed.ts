import type { EditorState } from '@codemirror/state'

/**
 * What the find bar starts from when it opens with nothing selected: the word at the caret, as VS Code's Find
 * does (PROGRESS.md decision 144). A selection gives nothing here because CodeMirror puts it in itself, and a
 * caret with no word beside it gives nothing so that the last search stays.
 */
export function findSeed(state: EditorState, regexp: boolean): string | null {
  const { main } = state.selection
  if (!main.empty) return null
  const word = state.wordAt(main.head)
  if (!word) return null
  const text = state.sliceDoc(word.from, word.to)
  // A language may count characters such as `$` as part of a word, and a regular expression would read them.
  return regexp ? text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&') : text
}
