import type { EditorState } from '@codemirror/state'

/**
 * What the find bar starts from when it opens, as VS Code's Find does (PROGRESS.md decisions 144 and 148): what
 * is selected, or with nothing selected the word at the caret. A selection across lines gives nothing, and so
 * does a caret with no word beside it, so that the last search stays.
 */
export function findSeed(state: EditorState, regexp: boolean): string | null {
  const { main } = state.selection
  const range = main.empty ? state.wordAt(main.head) : main
  if (!range) return null
  const text = state.sliceDoc(range.from, range.to)
  if (text.includes('\n')) return null
  // A selection, or a language that counts characters such as `$` as part of a word, can hold what a regular
  // expression would read.
  return regexp ? text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&') : text
}
