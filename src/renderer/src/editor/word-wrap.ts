import { EditorView, type ViewUpdate } from '@codemirror/view'
import type { Extension } from '@codemirror/state'
import { pageScroller } from './page-scroller'

/**
 * Wrapping long lines, or not (decision 123). Off, a line runs on and the page
 * scrolls sideways. The page is what scrolls, not the editor, and CodeMirror
 * left the caret off its right edge at the end of a long line, so the page is
 * moved to keep the caret on screen, as VS Code does.
 */

/** Room kept between the caret and the page's edge, as VS Code keeps a few columns. */
const EDGE = 32

function keepCaretInSight(update: ViewUpdate): void {
  if (!update.selectionSet && !update.docChanged && !update.geometryChanged) return
  const view = update.view
  view.requestMeasure({
    read: () => view.coordsAtPos(view.state.selection.main.head),
    write: (caret) => {
      if (!caret) return
      const page = pageScroller(view)
      const box = page.getBoundingClientRect()
      const right = box.left + page.clientWidth - EDGE
      const left = box.left + EDGE
      if (caret.right > right) page.scrollLeft += caret.right - right
      else if (caret.left < left) page.scrollLeft -= left - caret.left
    }
  })
}

export function wordWrap(on: boolean): Extension {
  return on ? EditorView.lineWrapping : EditorView.updateListener.of(keepCaretInSight)
}
