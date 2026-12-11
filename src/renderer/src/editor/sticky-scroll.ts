import { ViewPlugin, showPanel, type EditorView, type ViewUpdate } from '@codemirror/view'
import { stickyLines, type StickyLine } from '../lib/md-structure'
import { pageScroller, jumpToLine } from './page-scroller'

/**
 * VS Code's sticky scroll: the headings above the first line in view, and the
 * first line of the code block it is in, stay pinned at the top of the note.
 * A click on one goes there.
 */

/** Rows past this many would cover too much of the note. */
const MOST_ROWS = 5

class StickyScroll {
  private readonly scroller: HTMLElement
  private readonly box: HTMLElement
  private lines: string[] | null = null
  private shown = ''
  private frame = 0

  constructor(private readonly view: EditorView) {
    this.scroller = pageScroller(view)
    this.box = document.createElement('div')
    this.box.className = 'sticky-scroll'
    this.box.setAttribute('aria-hidden', 'true')
    // Inside the editor, not the page: it sticks only while the note's text is
    // what fills the top of the page, never over the title.
    view.dom.prepend(this.box)
    this.scroller.addEventListener('scroll', this.schedule, { passive: true })
    this.schedule()
  }

  update(update: ViewUpdate): void {
    if (update.docChanged) this.lines = null
    const panels = update.state.facet(showPanel) !== update.startState.facet(showPanel)
    if (update.docChanged || update.geometryChanged || panels) this.schedule()
  }

  destroy(): void {
    cancelAnimationFrame(this.frame)
    this.scroller.removeEventListener('scroll', this.schedule)
    this.box.remove()
  }

  private readonly schedule = (): void => {
    cancelAnimationFrame(this.frame)
    this.frame = requestAnimationFrame(() => this.draw())
  }

  /** The line at a height down the page, from 0, or null above the note's first line. */
  private lineAt(y: number): number | null {
    const into = y - (this.view.documentTop - this.scroller.getBoundingClientRect().top)
    if (into <= 0) return null
    return this.view.state.doc.lineAt(this.view.lineBlockAtHeight(into).from).number - 1
  }

  private draw(): void {
    this.lines ??= this.view.state.doc.toString().split('\n')
    // Below a bar at the top of the note, such as Compare's, which sticks there too and would be covered (decision 160).
    const below = this.view.dom.querySelector<HTMLElement>('.cm-panels-top')?.offsetHeight ?? 0
    this.box.style.top = `${below}px`
    const rowHeight = this.box.firstElementChild?.getBoundingClientRect().height || 24
    const first = this.lineAt(below)
    let rows: StickyLine[] = first === null ? [] : stickyLines(this.lines, first)
    // The rows cover lines of their own; the line they leave first in view decides what they are.
    const under = rows.length ? this.lineAt(below + Math.min(rows.length, MOST_ROWS) * rowHeight) : null
    if (under !== null) rows = stickyLines(this.lines, under)
    rows = rows.slice(-MOST_ROWS)

    const key = rows.map((row) => row.line).join(',')
    if (key === this.shown) return
    this.shown = key
    this.box.replaceChildren(...rows.map((row) => this.row(row)))
  }

  private row(row: StickyLine): HTMLElement {
    const el = document.createElement('div')
    el.className = row.level > 0 ? `sticky-scroll__row sticky-scroll__row--h${row.level}` : 'sticky-scroll__row sticky-scroll__row--code'
    el.textContent = row.text
    el.addEventListener('mousedown', (event) => {
      event.preventDefault()
      jumpToLine(this.view, row.line + 1, 'start')
    })
    return el
  }
}

export const stickyScroll = ViewPlugin.fromClass(StickyScroll)
