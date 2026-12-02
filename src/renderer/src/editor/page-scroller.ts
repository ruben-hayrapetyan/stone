import type { EditorView } from '@codemirror/view'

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
