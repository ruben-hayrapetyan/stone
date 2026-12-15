import { getSearchQuery, searchPanelOpen } from '@codemirror/search'
import { ViewPlugin, type EditorView, type ViewUpdate } from '@codemirror/view'
import { headingsOffThePage } from '../lib/note-text-client'
import { overviewMarks } from '../lib/overview'
import { documentOffset, jumpToLine, pageScroller } from './page-scroller'

/**
 * Marks beside the scrollbar, as VS Code's overview ruler: the headings, the
 * matches of an open search and the cursor, placed where they are in the whole
 * note. A click on one goes there.
 */

/** Past this many matches a search marks the track solid, and finding them all costs more than it tells. */
const MOST_HITS = 2000

/** How long typing pauses before the headings are found again. */
const TYPING_PAUSE_MS = 250

interface Item {
  kind: 'heading' | 'hit' | 'caret'
  top: number
  /** From 1. */
  line: number
}

class OverviewRuler {
  private readonly scroller: HTMLElement
  private readonly track: HTMLElement
  private frame = 0
  private readonly onResize = (): void => this.schedule()
  /**
   * Where each heading's line starts. Finding them reads the whole note, 50 ms in 60,000 lines, so while typing they
   * are carried along with the text and found again, off the page, once it pauses (decisions 656 and 657).
   */
  private headings: number[] = []
  private destroyed = false
  private findTimer: ReturnType<typeof setTimeout> | null = null

  constructor(private readonly view: EditorView) {
    this.scroller = pageScroller(view)
    this.track = document.createElement('div')
    this.track.className = 'overview'
    this.track.setAttribute('aria-hidden', 'true')
    // Beside the page, not in it, so it stays put while the page scrolls.
    ;(this.scroller.parentElement ?? view.dom).append(this.track)
    window.addEventListener('resize', this.onResize)
    this.findHeadings()
    this.schedule()
  }

  update(update: ViewUpdate): void {
    if (update.docChanged) {
      this.headings = this.headings.map((from) => update.changes.mapPos(from))
      this.findHeadingsOnPause()
    }
    if (update.docChanged || update.selectionSet || update.geometryChanged || update.transactions.some((tr) => tr.effects.length > 0)) {
      this.schedule()
    }
  }

  destroy(): void {
    this.destroyed = true
    if (this.findTimer) clearTimeout(this.findTimer)
    cancelAnimationFrame(this.frame)
    window.removeEventListener('resize', this.onResize)
    this.track.remove()
  }

  private findHeadingsOnPause(): void {
    if (this.findTimer) clearTimeout(this.findTimer)
    this.findTimer = setTimeout(() => {
      this.findTimer = null
      this.findHeadings()
    }, TYPING_PAUSE_MS)
  }

  private findHeadings(): void {
    const { doc } = this.view.state
    void headingsOffThePage(doc.toString()).then((headings) => {
      // Headings found in text typed over since are dropped; the pause after that typing finds them again.
      if (this.destroyed || this.view.state.doc !== doc) return
      this.headings = headings.map((heading) => doc.line(heading.line + 1).from)
      this.schedule()
    })
  }

  private schedule(): void {
    cancelAnimationFrame(this.frame)
    this.frame = requestAnimationFrame(() => this.draw())
  }

  private items(): Item[] {
    const { state } = this.view
    const offset = documentOffset(this.view, this.scroller)
    const at = (pos: number): number => offset + this.view.lineBlockAt(pos).top
    const items: Item[] = this.headings.map((from) => ({
      kind: 'heading',
      top: at(from),
      line: state.doc.lineAt(from).number
    }))
    const query = searchPanelOpen(state) ? getSearchQuery(state) : null
    if (query?.valid) {
      const cursor = query.getCursor(state)
      for (let n = 0, next = cursor.next(); !next.done && n < MOST_HITS; n++, next = cursor.next()) {
        items.push({ kind: 'hit', top: at(next.value.from), line: state.doc.lineAt(next.value.from).number })
      }
    }
    const head = state.selection.main.head
    items.push({ kind: 'caret', top: at(head), line: state.doc.lineAt(head).number })
    return items
  }

  private draw(): void {
    const scroller = this.scroller
    this.track.style.top = `${scroller.offsetTop}px`
    this.track.style.height = `${scroller.clientHeight}px`
    const marks = overviewMarks(this.items(), scroller.scrollHeight, scroller.clientHeight)
    this.track.replaceChildren(
      ...marks.map((mark) => {
        const el = document.createElement('div')
        el.className = 'overview__mark'
        el.dataset.kind = mark.kind
        el.dataset.line = String(mark.line)
        el.style.top = `${mark.at}px`
        el.addEventListener('mousedown', (event) => {
          event.preventDefault()
          jumpToLine(this.view, mark.line, 'center')
        })
        return el
      })
    )
  }
}

export const overviewRuler = ViewPlugin.fromClass(OverviewRuler)
