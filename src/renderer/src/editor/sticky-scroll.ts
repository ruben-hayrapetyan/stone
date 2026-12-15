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

/** How long typing pauses before the note is read again for its headings and blocks. */
const TYPING_PAUSE_MS = 250

class StickyScroll {
  private readonly scroller: HTMLElement
  private readonly box: HTMLElement
  /**
   * The note's lines as last read. Reading them, and its headings and blocks from them, takes 17 ms in 60,000 lines,
   * so while typing the rows stay as they were and the note is read again once it pauses (decision 656).
   */
  private lines: string[] | null = null
  private readTimer: ReturnType<typeof setTimeout> | null = null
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
    if (update.docChanged) this.readAgainOnPause()
    const panels = update.state.facet(showPanel) !== update.startState.facet(showPanel)
    if (update.geometryChanged || panels) this.schedule()
  }

  destroy(): void {
    if (this.readTimer) clearTimeout(this.readTimer)
    cancelAnimationFrame(this.frame)
    this.scroller.removeEventListener('scroll', this.schedule)
    this.box.remove()
  }

  private readAgainOnPause(): void {
    if (this.readTimer) clearTimeout(this.readTimer)
    this.readTimer = setTimeout(() => {
      this.readTimer = null
      this.lines = null
      this.schedule()
    }, TYPING_PAUSE_MS)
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
