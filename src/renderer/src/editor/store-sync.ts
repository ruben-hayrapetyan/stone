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
  return { from, to: current.length - tail, insert: next.slice(from, next.length - tail) }
}

/** Whether an update holds a change made in this editor, which the store does not have yet. */
export function isEdit(transactions: readonly Transaction[]): boolean {
  return transactions.some((tr) => tr.docChanged && !tr.annotation(fromStore))
}
