/**
 * Put the keyboard in the editor of a pane, once that pane shows its note.
 *
 * Picking a split or a tab from the keyboard changed which one was active but
 * left focus where it was, so the next keystrokes went into the old note or
 * nowhere. The note may still be loading, and its editor is rebuilt when the
 * tab changes, so this waits a few frames for the right one to appear.
 */
const WAIT_FRAMES = 60

export function focusPaneEditor(paneIndex: number, relPath: string | null): void {
  if (relPath === null) return
  // A note's editor, or a code or text file's.
  const selector = `[data-pane-index="${paneIndex}"] [data-doc-key="${CSS.escape(relPath)}"] .cm-content`
  let frames = 0
  const attempt = (): void => {
    const content = document.querySelector<HTMLElement>(selector)
    if (content) content.focus()
    else if (++frames < WAIT_FRAMES) requestAnimationFrame(attempt)
  }
  attempt()
}
