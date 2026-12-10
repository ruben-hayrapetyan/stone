import type { EditorView } from '@codemirror/view'
import { outputRevealDelta } from '../lib/output-reveal'

/** What scrolls a note: the page around the editor, or the editor itself where it stands alone. */
export function pageScroller(view: EditorView): HTMLElement {
  return view.dom.closest<HTMLElement>('.note__scroll') ?? view.scrollDOM
}

/** How far down the scrolling page the note's first line sits. */
export function documentOffset(view: EditorView, scroller: HTMLElement): number {
  return view.documentTop - scroller.getBoundingClientRect().top + scroller.scrollTop
}

/** Put the cursor at the start of a line (from 1) and bring it into view. */
export function jumpToLine(view: EditorView, number: number, y: 'start' | 'center'): void {
  const line = view.state.doc.line(Math.min(Math.max(1, number), view.state.doc.lines))
  view.dispatch({ selection: { anchor: line.from } })
  view.focus()
  const scroller = pageScroller(view)
  const top = documentOffset(view, scroller) + view.lineBlockAt(line.from).top
  scroller.scrollTo({ top: y === 'start' ? top : top - scroller.clientHeight / 2 })
}

/** Scroll a run's output into sight under its bar, as far as `outputRevealDelta` allows. */
export function revealOutput(view: EditorView, bar: HTMLElement, output: HTMLElement): void {
  const scroller = pageScroller(view)
  view.requestMeasure({
    // One reveal per output in a frame: two measured before either scrolled, and each added its distance.
    key: output,
    read: () =>
      outputRevealDelta(scroller.getBoundingClientRect(), bar.getBoundingClientRect(), output.getBoundingClientRect()),
    write: (delta) => {
      if (delta > 0) scroller.scrollTop += delta
    }
  })
}
