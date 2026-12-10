import { StateEffect, StateField, type Extension, type Range, type Text } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin, WidgetType, showTooltip, type DecorationSet, type Tooltip, type ViewUpdate } from '@codemirror/view'
import { chunkAtLine, kindOf, lineDiff, lineMarks, revertEdit, type ChangeKind, type LineChunk } from '@shared/line-changes'
import { gitSnapshot, subscribeGit } from '../git-state'
import { notePathFacet } from './run-code'
import { startComparing } from './compare'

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
 * typed and are worked out again once typing pauses, as VS Code's are. A click
 * on a mark works them out first, so Revert never acts on lines that moved.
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
    if (head !== diff.head) return { head, chunks: head === null ? [] : lineDiff(head, tr.state.doc.toString()), stale: false }
    if (chunks !== null) return { head, chunks, stale: false }
    return tr.docChanged && head !== null ? { ...diff, stale: true } : diff
  }
})

/** Works the marks out again for the note as it stands, unless nothing has changed since they were. */
function freshDiff(view: EditorView): Diff {
  const { head, stale } = view.state.field(diffField)
  if (stale && head !== null) view.dispatch({ effects: setChunks.of(lineDiff(head, view.state.doc.toString())) })
  return view.state.field(diffField)
}

const peekField = StateField.define<Tooltip | null>({
  create: () => null,
  update(value, tr) {
    for (const effect of tr.effects) if (effect.is(setPeek)) return effect.value
    return tr.docChanged ? null : value
  },
  provide: (field) => showTooltip.from(field)
})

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
      openPeek(view, mark)
    }
    return mark
  }
  ignoreEvent(): boolean {
    return true
  }
}

/** The mark's own place, since one carried along by typing keeps the line number it was drawn with. */
function openPeek(view: EditorView, mark: HTMLElement): void {
  const line = view.state.doc.lineAt(view.posAtDOM(mark))
  const { head, chunks } = freshDiff(view)
  const chunk = chunkAtLine(chunks, line.number - 1, view.state.doc.lines)
  if (head === null || !chunk) return
  view.dispatch({ effects: setPeek.of(peekAt(view, line.from, head, chunk)) })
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

/** Works the marks out again once typing has paused. */
const rediffer = ViewPlugin.fromClass(
  class {
    private timer: ReturnType<typeof setTimeout> | undefined
    constructor(private readonly view: EditorView) {}
    update(update: ViewUpdate): void {
      if (!update.state.field(diffField).stale || !update.docChanged) return
      clearTimeout(this.timer)
      this.timer = setTimeout(() => freshDiff(this.view), REDIFF_AFTER_MS)
    }
    destroy(): void {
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
  return [diffField, peekField, changeMarks, rediffer, headLoader]
}
