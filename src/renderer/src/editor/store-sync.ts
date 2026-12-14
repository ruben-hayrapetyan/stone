import { Annotation, type Transaction } from '@codemirror/state'

/**
 * The editor and the store each hold the note's text. Typing goes from the
 * editor to the store as an edit; a copy from disk, a restored version or
 * another split's typing goes from the store to the editor. That second kind
 * used to come back to the store as an edit too, so a reload marked the note
 * unsaved and wrote it again (decision 130).
 */

/** Marks the editor's change that shows text the store already holds. */
export const fromStore = Annotation.define<boolean>()

export interface Mirror {
  from: number
  to: number
  insert: string
}

/**
 * The smallest change that turns the editor's text into the store's. Only the
 * span that differs is replaced: swapping the whole document maps a caret
 * anywhere inside it to position 0, which is the note jumping to the top under
 * someone who is typing.
 */
export function mirrorChange(current: string, next: string): Mirror | null {
  if (current === next) return null
  const shortest = Math.min(current.length, next.length)
  let from = 0
  while (from < shortest && current[from] === next[from]) from++
  let tail = 0
  while (tail < shortest - from && current[current.length - 1 - tail] === next[next.length - 1 - tail]) tail++
  const change = { from, to: current.length - tail, insert: next.slice(from, next.length - tail) }
  // Text added or removed at the very end stays there, where the caret of someone typing is.
  if (change.to === current.length) return change
  if (change.from === change.to) return linesAdded(current, change)
  return change.insert === '' ? linesRemoved(current, change) : change
}

const startsLine = (text: string, at: number): boolean => at === 0 || text[at - 1] === '\n'

/**
 * Lines added, as whole lines in front of the first line equal to theirs, where the text allows: as a diff reads it,
 * new lines go above the old lines they match. A block added on disk above the first was taken in after that block's
 * opening line, as `print("` was common to both, so the line kept its place and the output filed under it showed on
 * the new block (third audit, files-search 10; decision 154).
 */
function linesAdded(current: string, change: Mirror): Mirror {
  let { from, insert } = change
  let best: Mirror | null = null
  for (;;) {
    if (startsLine(current, from) && insert.endsWith('\n')) best = { from, to: from, insert }
    if (from === 0 || current[from - 1] !== insert.at(-1)) break
    insert = current[from - 1] + insert.slice(0, -1)
    from--
  }
  return best ?? change
}

/** Lines removed, from the first line equal to theirs, so the old lines they match keep their places after them. */
function linesRemoved(current: string, change: Mirror): Mirror {
  let { from, to } = change
  let best: Mirror | null = null
  for (;;) {
    if (startsLine(current, from) && current[to - 1] === '\n') best = { from, to, insert: '' }
    if (from === 0 || current[from - 1] !== current[to - 1]) break
    from--
    to--
  }
  return best ?? change
}

/** Whether an update holds a change made in this editor, which the store does not have yet. */
export function isEdit(transactions: readonly Transaction[]): boolean {
  return transactions.some((tr) => tr.docChanged && !tr.annotation(fromStore))
}
