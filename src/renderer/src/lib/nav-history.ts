/**
 * A tab's Back and Forward, by place rather than by note.
 *
 * History held note paths only, so a jump inside a note (an outline click, a
 * `[[#Heading]]` link, a search hit, Go to line) left nothing to come back to,
 * and Back from another note landed at the top. Each place now carries a line:
 * the one a jump went to, and once the caret leaves, the one it was on, so Back
 * and Forward return to where you were. A null line means "wherever the
 * editor already is".
 */

export interface Place {
  relPath: string
  /** From 0, as the editor's reveal counts. */
  line: number | null
}

export interface NavHistory {
  history: Place[]
  index: number
}

export const HISTORY_LIMIT = 60

export function startHistory(relPath: string): NavHistory {
  return { history: [{ relPath, line: null }], index: 0 }
}

/** The history with the current place's line set to where the caret is, when that is known. */
function noteCaret(h: NavHistory, caretLine: number | null): Place[] {
  if (caretLine === null) return h.history
  return h.history.map((place, i) => (i === h.index ? { ...place, line: caretLine } : place))
}

/**
 * Go to a place from the current one, where the caret is on `caretLine`.
 * Opening the note already shown, or jumping to the line the caret is on, is
 * not a move and records nothing.
 */
export function visit(h: NavHistory, to: Place, caretLine: number | null, limit = HISTORY_LIMIT): NavHistory {
  const here = h.history[h.index]
  if (to.relPath === here.relPath && (to.line === null || to.line === caretLine)) return h
  const history = [...noteCaret(h, caretLine).slice(0, h.index + 1), to].slice(-limit)
  return { history, index: history.length - 1 }
}

/**
 * One place back (-1) or forward (1), past any whose note is gone, or null when there is none. A note moved to the
 * trash left Back on an empty split, with no way on from it (decision 621).
 */
export function step(
  h: NavHistory,
  by: -1 | 1,
  caretLine: number | null,
  there: (relPath: string) => boolean
): NavHistory | null {
  let index = h.index + by
  while (index >= 0 && index < h.history.length && !there(h.history[index].relPath)) index += by
  if (index < 0 || index >= h.history.length) return null
  return { history: noteCaret(h, caretLine), index }
}

const knownNotes = new WeakMap<readonly { relPath: string }[], (relPath: string) => boolean>()

/**
 * Whether a place is still there to step to: a note still in the vault, or a file other than a note, which the vault's
 * list does not hold. A note moved to the trash is passed over (decision 621). The answer for a list is kept, since
 * Back and Forward of every split ask on each change to the store (decision 670).
 */
export function placeThere(notes: readonly { relPath: string }[]): (relPath: string) => boolean {
  let there = knownNotes.get(notes)
  if (!there) {
    const known = new Set(notes.map((note) => note.relPath))
    there = (relPath) => known.has(relPath) || !/\.md$/i.test(relPath)
    knownNotes.set(notes, there)
  }
  return there
}
