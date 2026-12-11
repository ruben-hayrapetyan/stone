import { Prec, RangeSet, RangeValue, StateEffect, StateField, type Extension, type Text } from '@codemirror/state'
import { EditorView, ViewPlugin, keymap, layer, showTooltip, type LayerMarker, type Tooltip, type ViewUpdate } from '@codemirror/view'
import { chunkAtLine, kindOf, lineMarks, revertEdit, type ChangeKind, type LineChunk } from '@shared/line-changes'
import { gitSnapshot, subscribeGit } from '../git-state'
import { notePathFacet } from './run-code'
import { startComparing } from './compare'
import { DiffTurns, type DiffJob } from './diff-turns'
import { diffOffThePage } from './git-diff-client'

/**
 * Marks beside the lines of a note that differ from its last commit, as VS
 * Code's gutter shows them (PROGRESS.md decision 98): a bar for added and
 * changed lines, a wedge where lines were removed. A note's editor has no
 * gutter, since its text sits in the page's column, so the marks are drawn in
 * a layer out in the margin, beside the block each line is drawn in: a table, a
 * math block or the properties draw several lines as one, and a mark at the
 * start of a line inside them was never drawn (decision 165). A click shows the change's
 * old lines, with Revert to put them back as an ordinary edit. Nothing shows
 * until the user has allowed Git for the repository.
 *
 * Diffing a long note whose lines moved takes about half a second, so it does
 * not run on every key (decision 137): the marks move with the text as it is
 * typed and are worked out again once typing pauses, as VS Code's are, in a
 * worker so the page goes on answering keys meanwhile (decision 138). A click
 * on a mark whose diff is out of date waits for a fresh one, so the peek and
 * Revert never act on lines that moved.
 */

const REDIFF_AFTER_MS = 250

interface Diff {
  /** The note as last committed; null when Git is off or the note is not in the last commit. */
  head: string | null
  chunks: LineChunk[]
  /** Whether the note has changed since `chunks` were worked out. */
  stale: boolean
}

const setHead = StateEffect.define<string | null>()
const setChunks = StateEffect.define<LineChunk[]>()
const setPeek = StateEffect.define<Tooltip | null>()

const diffField = StateField.define<Diff>({
  create: () => ({ head: null, chunks: [], stale: false }),
  update(diff, tr) {
    let head = diff.head
    let chunks: LineChunk[] | null = null
    for (const effect of tr.effects) {
      if (effect.is(setHead)) head = effect.value
      if (effect.is(setChunks)) chunks = effect.value
    }
    if (head === null) return head === diff.head ? diff : { head, chunks: [], stale: false }
    if (head !== diff.head) return { head, chunks: diff.chunks, stale: true }
    if (chunks !== null) return { head, chunks, stale: false }
    return tr.docChanged ? { ...diff, stale: true } : diff
  }
})

const peekField = StateField.define<Tooltip | null>({
  create: () => null,
  update(value, tr) {
    for (const effect of tr.effects) if (effect.is(setPeek)) return effect.value
    // It goes as the problem peek does, when the caret or the text moves (decision 159); it covers the lines below.
    return tr.docChanged || tr.selection ? null : value
  },
  provide: (field) => showTooltip.from(field)
})

/** Escape closes the peek, as it closes VS Code's, before anything else Escape does. */
const closePeekKey = Prec.high(
  keymap.of([
    {
      key: 'Escape',
      run: (view) => {
        if (!view.state.field(peekField, false)) return false
        view.dispatch({ effects: setPeek.of(null) })
        return true
      }
    }
  ])
)

/** A changed line, kept at its place in the note as the text around it is typed. */
class ChangeMark extends RangeValue {
  constructor(
    readonly kind: ChangeKind,
    /** The line it was worked out for, from 1, which stays as typing moves it. */
    readonly line: number
  ) {
    super()
  }
}

/** Pixels between a mark and the start of its line's text column. */
const MARGIN_PX = 18

/** A mark drawn beside a line, or beside the block a table, math or the properties draw several lines as. */
class DrawnMark implements LayerMarker {
  constructor(
    private readonly view: EditorView,
    readonly mark: ChangeMark,
    readonly left: number,
    readonly top: number,
    readonly height: number
  ) {}

  eq(other: DrawnMark): boolean {
    return other.mark === this.mark && other.left === this.left && other.top === this.top && other.height === this.height
  }

  draw(): HTMLElement {
    const { kind, line } = this.mark
    const mark = document.createElement('span')
    mark.className = `cm-git-mark cm-git-mark--${kind}`
    mark.dataset.kind = kind
    mark.dataset.line = String(line)
    mark.title = kind === 'added' ? 'Added since the last commit' : kind === 'deleted' ? 'Lines removed here since the last commit' : 'Changed since the last commit'
    mark.style.left = `${this.left}px`
    // A wedge sits on the line between what is left, where the lines went.
    mark.style.top = `${kind === 'deleted' ? this.top - 5 : this.top + 3}px`
    if (kind !== 'deleted') mark.style.height = `${Math.max(2, this.height - 6)}px`
    mark.onmousedown = (event) => {
      event.preventDefault()
      this.view.plugin(rediffer)?.openPeek(this.mark)
    }
    return mark
  }
}

/** Where the layer's corner is in the window, as CodeMirror's own layers work it out. */
function layerCorner(view: EditorView): { left: number; top: number } {
  const box = view.scrollDOM.getBoundingClientRect()
  return { left: box.left - view.scrollDOM.scrollLeft * view.scaleX, top: box.top - view.scrollDOM.scrollTop * view.scaleY }
}

function drawnMarks(view: EditorView): DrawnMark[] {
  const marks = view.state.field(changeMarks)
  const corner = layerCorner(view)
  const content = view.contentDOM.getBoundingClientRect().left + parseFloat(getComputedStyle(view.contentDOM).paddingLeft)
  const left = (content - corner.left) / view.scaleX - MARGIN_PX
  const drawn: DrawnMark[] = []
  let lastBlock = -1
  // The viewport, not the visible ranges, which leave out the lines a block widget is drawn over.
  marks.between(view.viewport.from, view.viewport.to, (at, _end, mark) => {
    const block = view.lineBlockAt(at)
    // One mark for a block drawn as one, standing for its first change.
    if (block.from === lastBlock) return
    lastBlock = block.from
    drawn.push(new DrawnMark(view, mark, left, (view.documentTop + block.top - corner.top) / view.scaleY, block.height))
  })
  return drawn
}

const markLayer = layer({
  above: true,
  class: 'cm-git-marks',
  markers: drawnMarks,
  update: (update) =>
    update.docChanged || update.viewportChanged || update.heightChanged || update.state.field(changeMarks) !== update.startState.field(changeMarks)
})

/** The peek for the change on the line starting at `lineFrom`, if there is one. */
function peekFor(view: EditorView, lineFrom: number, head: string | null, chunks: LineChunk[]): StateEffect<Tooltip | null>[] {
  const chunk = chunkAtLine(chunks, view.state.doc.lineAt(lineFrom).number - 1, view.state.doc.lines)
  return head === null || !chunk ? [] : [setPeek.of(peekAt(view, lineFrom, head, chunk))]
}

function marksFor(chunks: LineChunk[], doc: Text): RangeSet<ChangeMark> {
  return RangeSet.of(
    lineMarks(chunks, doc.lines).map((mark) => new ChangeMark(mark.kind, mark.line + 1).range(doc.line(mark.line + 1).from)),
    true
  )
}

const changeMarks = StateField.define<RangeSet<ChangeMark>>({
  create: () => RangeSet.empty,
  update(marks, tr) {
    const diff = tr.state.field(diffField)
    if (diff !== tr.startState.field(diffField) && !diff.stale) return marksFor(diff.chunks, tr.state.doc)
    return marks.map(tr.changes)
  }
})

/** Where a mark is now, typing having moved it since it was drawn; null once its line has gone. */
function placeOf(state: EditorView['state'], mark: ChangeMark): number | null {
  let place: number | null = null
  state.field(changeMarks).between(0, state.doc.length, (from, _to, value) => {
    if (value !== mark) return
    place = from
    return false
  })
  return place
}

/** Asks the worker for the marks once typing pauses, and at once for a new commit or a click on an out-of-date mark. */
const rediffer = ViewPlugin.fromClass(
  class {
    private timer: ReturnType<typeof setTimeout> | undefined
    private readonly turns = new DiffTurns<Text>()
    /** The start of a clicked mark's line, while a fresh diff is worked out for it. */
    private peekLine: number | null = null
    private gone = false
    constructor(private readonly view: EditorView) {}

    update(update: ViewUpdate): void {
      if (update.docChanged) this.peekLine = null
      const diff = update.state.field(diffField)
      if (!diff.stale) return
      if (diff.head !== update.startState.field(diffField).head) this.askNow()
      else if (update.docChanged) {
        clearTimeout(this.timer)
        this.timer = setTimeout(() => this.ask(), REDIFF_AFTER_MS)
      }
    }

    /** The mark's own place counts, since one carried along by typing keeps the line number it was drawn with. */
    openPeek(mark: ChangeMark): void {
      const place = placeOf(this.view.state, mark)
      if (place === null) return
      const lineFrom = this.view.state.doc.lineAt(place).from
      const { head, chunks, stale } = this.view.state.field(diffField)
      if (stale) {
        this.peekLine = lineFrom
        this.askNow()
        return
      }
      const peek = peekFor(this.view, lineFrom, head, chunks)
      if (peek.length > 0) this.view.dispatch({ effects: peek })
    }

    private askNow(): void {
      clearTimeout(this.timer)
      this.ask()
    }

    private ask(): void {
      const { head, stale } = this.view.state.field(diffField)
      const job = head !== null && stale ? this.turns.ask({ head, doc: this.view.state.doc }) : null
      if (job) this.send(job)
    }

    private send(job: DiffJob<Text>): void {
      void diffOffThePage(job.head, job.doc.toString()).then((chunks) => {
        if (this.gone) return
        const { head } = this.view.state.field(diffField)
        const { fits, next } = this.turns.answered(head, this.view.state.doc)
        if (fits) {
          const peek = this.peekLine === null ? [] : peekFor(this.view, this.peekLine, head, chunks)
          this.peekLine = null
          this.view.dispatch({ effects: [setChunks.of(chunks), ...peek] })
        }
        if (next) this.send(next)
      })
    }

    destroy(): void {
      this.gone = true
      clearTimeout(this.timer)
    }
  }
)

function button(text: string, run: () => void): HTMLButtonElement {
  const element = document.createElement('button')
  element.type = 'button'
  element.className = 'cm-git-peek__button'
  element.textContent = text
  element.onmousedown = (event) => {
    event.preventDefault()
    run()
  }
  return element
}

function peekAt(view: EditorView, pos: number, head: string, chunk: LineChunk): Tooltip {
  return {
    pos,
    above: false,
    create: () => {
      const dom = document.createElement('div')
      dom.className = 'cm-git-peek'
      const old = document.createElement('pre')
      old.className = 'cm-git-peek__old'
      old.textContent =
        kindOf(chunk) === 'added' ? 'Nothing was here in the last commit.' : head.split('\n').slice(chunk.fromA, chunk.toA).join('\n')
      const close = (): void => view.dispatch({ effects: setPeek.of(null) })
      dom.append(
        old,
        button('Revert', () => view.dispatch({ changes: revertEdit(view.state.doc.toString(), head, chunk), effects: setPeek.of(null) })),
        button('Compare', () => {
          close()
          startComparing(view, head, 'the last commit')
        }),
        button('Close', close)
      )
      return { dom }
    }
  }
}

/** Fetches the note's last committed text whenever Git's state or the note changes. */
const headLoader = ViewPlugin.fromClass(
  class {
    private key = ''
    private readonly off: () => void
    constructor(private readonly view: EditorView) {
      this.off = subscribeGit(() => this.load())
      this.load()
    }
    private load(): void {
      const { allowed, branch } = gitSnapshot()
      const relPath = this.view.state.facet(notePathFacet)
      const key = `${allowed}:${branch?.commit ?? ''}:${relPath}`
      if (key === this.key) return
      this.key = key
      const fetched = allowed && relPath ? window.stone.git.headText(relPath) : Promise.resolve(null)
      void fetched.then((head) => {
        if (this.key === key && this.view.state.field(diffField).head !== head) this.view.dispatch({ effects: setHead.of(head) })
      })
    }
    destroy(): void {
      this.off()
    }
  }
)

export function gitMarks(): Extension {
  return [diffField, peekField, closePeekKey, changeMarks, markLayer, rediffer, headLoader]
}
