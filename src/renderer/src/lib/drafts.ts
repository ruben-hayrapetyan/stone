/**
 * Typing held in a field until the field is left: a table cell's, a canvas text card's, a view cell's. Each is written
 * when its field loses focus, and ⌘W, ⌘S, a key to another view and Quit take no focus from it, so what was typed was
 * lost (third audit, editor 1 and canvas-views 2). Those write every held draft first.
 */

export interface Draft {
  /** Write it now, if it is still held; it is then let go. */
  write: () => void
  /** Let it go unwritten, as when its field is left and writes it itself. */
  drop: () => void
}

const held = new Set<Draft>()

export function holdDraft(write: () => void): Draft {
  const draft: Draft = {
    write: () => {
      if (!held.delete(draft)) return
      write()
    },
    drop: () => {
      held.delete(draft)
    }
  }
  held.add(draft)
  return draft
}

/** Write every draft held now; one held while they are written, as by a table drawn again, waits for the next. */
export function writeDrafts(): void {
  for (const draft of [...held]) draft.write()
}
