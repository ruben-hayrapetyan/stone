import { StateEffect, StateField, type Extension, type Range } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin, WidgetType, showTooltip, type Tooltip } from '@codemirror/view'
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
 */

interface Diff {
  /** The note as last committed; null when Git is off or the note is not in the last commit. */
  head: string | null
  chunks: LineChunk[]
}

const setHead = StateEffect.define<string | null>()
const setPeek = StateEffect.define<Tooltip | null>()

const diffField = StateField.define<Diff>({
  create: () => ({ head: null, chunks: [] }),
  update(diff, tr) {
    let head = diff.head
    for (const effect of tr.effects) if (effect.is(setHead)) head = effect.value
    if (head === diff.head && !tr.docChanged) return diff
    return { head, chunks: head === null ? [] : lineDiff(head, tr.state.doc.toString()) }
  }
})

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
      openPeek(view, this.line)
    }
    return mark
  }
  ignoreEvent(): boolean {
    return true
  }
}

function openPeek(view: EditorView, lineNumber: number): void {
  const { head, chunks } = view.state.field(diffField)
  const chunk = chunkAtLine(chunks, lineNumber - 1, view.state.doc.lines)
  if (head === null || !chunk) return
  view.dispatch({ effects: setPeek.of(peekAt(view, view.state.doc.line(lineNumber).from, head, chunk)) })
}

const changeMarks = EditorView.decorations.compute([diffField], (state) => {
  const { doc } = state
  const ranges: Range<Decoration>[] = []
  for (const mark of lineMarks(state.field(diffField).chunks, doc.lines)) {
    const from = doc.line(mark.line + 1).from
    ranges.push(Decoration.line({ class: 'cm-git-line' }).range(from))
    ranges.push(Decoration.widget({ widget: new ChangeMark(mark.kind, mark.line + 1), side: -1 }).range(from))
  }
  return Decoration.set(ranges, true)
})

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
  return [diffField, peekField, changeMarks, headLoader]
}
