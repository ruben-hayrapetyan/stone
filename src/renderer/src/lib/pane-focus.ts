/**
 * Put the keyboard in the editor of a pane, once that pane shows its note.
 *
 * Picking a split or a tab from the keyboard changed which one was active but
 * left focus where it was, so the next keystrokes went into the old note or
 * nowhere. The note may still be loading, and its editor is rebuilt when the
 * tab changes, so this waits a few frames for the right one to appear.
 */
import { EditorView } from '@codemirror/view'

const WAIT_FRAMES = 60

export function focusPaneEditor(paneIndex: number, relPath: string | null): void {
  if (relPath === null) return
  whenEditorShows(paneIndex, relPath, focusText)
}

/**
 * The editor's own focus, which leaves the page where it is and puts the editor's caret back. The browser's, given
 * a note's text while the page's one selection was in another split's copy of it, put the caret at the top and
 * scrolled there (decision 623).
 */
function focusText(content: HTMLElement): void {
  const view = EditorView.findFromDOM(content)
  if (view) view.focus()
  else content.focus({ preventScroll: true })
}

/** As focusPaneEditor, with the caret then on `line`, counted from 0, and the line on screen (decision 179). */
export function focusPaneEditorAt(paneIndex: number, relPath: string, line: number): void {
  whenEditorShows(paneIndex, relPath, (content) => {
    focusText(content)
    const view = EditorView.findFromDOM(content)
    if (!view) return
    const at = view.state.doc.line(Math.min(line + 1, view.state.doc.lines)).from
    view.dispatch({ selection: { anchor: at }, scrollIntoView: true })
  })
}

/** Act on a pane's editor for a note once it shows it, as a rename's change to the note's text does. */
export function withPaneEditor(paneIndex: number, relPath: string, act: (view: EditorView) => void): void {
  whenEditorShows(paneIndex, relPath, (content) => {
    const view = EditorView.findFromDOM(content)
    if (view) act(view)
  })
}

function whenEditorShows(paneIndex: number, relPath: string, act: (content: HTMLElement) => void): void {
  // A note's editor, a code or text file's, or what scrolls a PDF (decision 636).
  const tab = `[data-pane-index="${paneIndex}"] [data-doc-key="${CSS.escape(relPath)}"]`
  const selector = `${tab} .cm-content, ${tab}[data-takes-keys]`
  let frames = 0
  const attempt = (): void => {
    const content = document.querySelector<HTMLElement>(selector)
    if (content) act(content)
    else if (++frames < WAIT_FRAMES) requestAnimationFrame(attempt)
  }
  attempt()
}
