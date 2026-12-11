import { Prec, StateEffect, StateField, type Extension, type Range, type Text } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin, WidgetType, keymap, showTooltip, type DecorationSet, type Tooltip, type ViewUpdate } from '@codemirror/view'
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
 * gutter, since its text sits in the page's column, so each mark is a widget
 * at the start of its line, drawn out in the margin. A click shows the change's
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

class ChangeMark extends WidgetType {
  constructor(
    readonly kind: ChangeKind,
    readonly line: number
  ) {
    super()
  }
  eq(other: ChangeMark): boolean {
    return other.kind === this.kind && other.line === this.line
  }
  toDOM(view: EditorView): HTMLElement {
    const mark = document.createElement('span')
    mark.className = `cm-git-mark cm-git-mark--${this.kind}`
    mark.dataset.kind = this.kind
    mark.dataset.line = String(this.line)
    mark.title = this.kind === 'added' ? 'Added since the last commit' : this.kind === 'deleted' ? 'Lines removed here since the last commit' : 'Changed since the last commit'
    mark.onmousedown = (event) => {
      event.preventDefault()
      view.plugin(rediffer)?.openPeek(mark)
    }
    return mark
  }
  ignoreEvent(): boolean {
    return true
  }
}

/** The peek for the change on the line starting at `lineFrom`, if there is one. */
function peekFor(view: EditorView, lineFrom: number, head: string | null, chunks: LineChunk[]): StateEffect<Tooltip | null>[] {
  const chunk = chunkAtLine(chunks, view.state.doc.lineAt(lineFrom).number - 1, view.state.doc.lines)
  return head === null || !chunk ? [] : [setPeek.of(peekAt(view, lineFrom, head, chunk))]
}

function marksFor(chunks: LineChunk[], doc: Text): DecorationSet {
  const ranges: Range<Decoration>[] = []
  for (const mark of lineMarks(chunks, doc.lines)) {
    const from = doc.line(mark.line + 1).from
    ranges.push(Decoration.line({ class: 'cm-git-line' }).range(from))
    ranges.push(Decoration.widget({ widget: new ChangeMark(mark.kind, mark.line + 1), side: -1 }).range(from))
  }
  return Decoration.set(ranges, true)
}

const changeMarks = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, tr) {
    const diff = tr.state.field(diffField)
    if (diff !== tr.startState.field(diffField) && !diff.stale) return marksFor(diff.chunks, tr.state.doc)
    return marks.map(tr.changes)
  },
  provide: (field) => EditorView.decorations.from(field)
})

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
    openPeek(mark: HTMLElement): void {
      const lineFrom = this.view.state.doc.lineAt(this.view.posAtDOM(mark)).from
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
  return [diffField, peekField, closePeekKey, changeMarks, rediffer, headLoader]
}
