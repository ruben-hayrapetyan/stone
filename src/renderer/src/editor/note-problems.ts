import { StateEffect, StateField, type EditorState, type Extension, type Text, type Transaction } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin, showTooltip, type DecorationSet, type Tooltip, type ViewUpdate } from '@codemirror/view'
import { nextProblem, type Problem } from '@shared/problems'
import { useStone } from '../store'
import { dropLiveProblems, problemsIn, setLiveProblems } from '../problems-state'
import { problemsOffThePage } from './problems-client'
import { notePathFacet } from './run-code'

/**
 * Problems in the note being edited, underlined as VS Code underlines them in
 * code, and F8 to step through them with the message shown under each. The
 * checking is `@shared/problems`; this reruns it a moment after typing stops,
 * and when the notes a link may point at change.
 */

const TYPING_PAUSE_MS = 250

/** Where a problem sits in the document, or null when its line has gone. */
function rangeOf(doc: Text, problem: Problem): { from: number; to: number } | null {
  if (problem.line + 1 > doc.lines) return null
  const line = doc.line(problem.line + 1)
  return { from: line.from + Math.min(problem.from, line.length), to: line.from + Math.min(problem.to, line.length) }
}

/**
 * A link shows as its label until the caret is on it, so a mark on the
 * `#heading` part alone would be hidden with it; the whole link is marked.
 */
function markedRange(doc: Text, problem: Problem): { from: number; to: number } | null {
  const range = rangeOf(doc, problem)
  if (!range || (problem.code !== 'missing-heading' && problem.code !== 'missing-block')) return range
  const line = doc.lineAt(range.from)
  const open = line.text.lastIndexOf('[[', range.from - line.from)
  const close = line.text.indexOf(']]', range.to - line.from)
  if (open === -1 || close === -1) return range
  const bang = open > 0 && line.text[open - 1] === '!' ? 1 : 0
  return { from: line.from + open - bang, to: line.from + close + 2 }
}

function marksFor(state: EditorState, problems: Problem[]): DecorationSet {
  const marks = problems.flatMap((problem) => {
    const range = markedRange(state.doc, problem)
    if (!range) return []
    // A problem on an empty stretch still gets a character to underline, when its line has one.
    const to = range.to > range.from ? range.to : Math.min(range.from + 1, state.doc.lineAt(range.from).to)
    if (to <= range.from) return []
    return [
      Decoration.mark({ class: `cm-problem cm-problem--${problem.severity}`, attributes: { title: problem.message } }).range(range.from, to)
    ]
  })
  return Decoration.set(marks, true)
}

const setMarks = StateEffect.define<DecorationSet>()

const problemMarks = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update: (marks, tr) => {
    for (const effect of tr.effects) if (effect.is(setMarks)) return effect.value
    return marks.map(tr.changes)
  },
  provide: (field) => EditorView.decorations.from(field)
})

/** A problem marked in the note, as what draws over its text shows it. */
export interface MarkedProblem {
  message: string
  severity: string
}

/** The problems marked between two places: the folded frontmatter's chip shows those it hides (decision 173). */
export function problemsBetween(state: EditorState, from: number, to: number): MarkedProblem[] {
  const found: MarkedProblem[] = []
  state.field(problemMarks, false)?.between(from, to, (_from, _to, mark) => {
    const spec = mark.spec as { class: string; attributes: { title: string } }
    found.push({ message: spec.attributes.title, severity: /cm-problem--(\w+)/.exec(spec.class)![1] })
  })
  return found
}

export const problemsChanged = (tr: Transaction): boolean => tr.effects.some((effect) => effect.is(setMarks))

const setPeek = StateEffect.define<Tooltip | null>()

/** The message under the problem F8 went to, until the caret or the text moves. */
const peek = StateField.define<Tooltip | null>({
  create: () => null,
  update: (value, tr) => {
    for (const effect of tr.effects) if (effect.is(setPeek)) return effect.value
    return tr.docChanged || tr.selection ? null : value
  },
  provide: (field) => showTooltip.from(field)
})

function peekAt(pos: number, problem: Problem): Tooltip {
  return {
    pos,
    above: false,
    create: () => {
      const dom = document.createElement('div')
      dom.className = `cm-problem-peek cm-problem-peek--${problem.severity}`
      dom.textContent = problem.message
      return { dom }
    }
  }
}

const checker = ViewPlugin.fromClass(
  class {
    timer: ReturnType<typeof setTimeout> | null = null
    /** What the marks were last drawn from, so a check that finds the same leaves the editor alone. */
    drawn = ''
    relPath: string
    off: () => void

    constructor(readonly view: EditorView) {
      this.relPath = view.state.facet(notePathFacet)
      this.schedule(0)
      this.off = useStone.subscribe((state, before) => {
        if (state.notes !== before.notes || state.settings?.savedViews !== before.settings?.savedViews) this.schedule(TYPING_PAUSE_MS)
      })
    }

    update(update: ViewUpdate): void {
      const relPath = update.state.facet(notePathFacet)
      if (relPath !== this.relPath) {
        dropLiveProblems(this.relPath)
        this.relPath = relPath
        this.drawn = ''
        this.schedule(0)
      } else if (update.docChanged) this.schedule(TYPING_PAUSE_MS)
    }

    schedule(ms: number): void {
      if (this.timer) clearTimeout(this.timer)
      this.timer = setTimeout(() => void this.check(), ms)
    }

    async check(): Promise<void> {
      this.timer = null
      const state = this.view.state
      const relPath = this.relPath
      if (!relPath || !this.view.dom.isConnected) return
      const meta = useStone.getState().notes.find((note) => note.relPath === relPath)
      const problems = await problemsOffThePage(state.doc.toString(), relPath, meta?.frontmatterError ?? null)
      // Typed into, moved to another note or closed meanwhile: a newer check is coming, or none is wanted.
      if (this.view.state.doc !== state.doc || this.relPath !== relPath || !this.view.dom.isConnected) return
      setLiveProblems(relPath, problems)
      const key = JSON.stringify(problems)
      if (key === this.drawn) return
      this.drawn = key
      this.view.dispatch({ effects: setMarks.of(marksFor(state, problems)) })
    }

    destroy(): void {
      if (this.timer) clearTimeout(this.timer)
      this.off()
      dropLiveProblems(this.relPath)
    }
  }
)

export function noteProblemMarks(): Extension {
  return [problemMarks, peek, checker]
}

/** F8 and Shift+F8: select the next problem in the note, or the one before, and say what it is. */
export function goToProblem(view: EditorView, direction: 1 | -1): boolean {
  const relPath = view.state.facet(notePathFacet)
  const caret = view.state.selection.main.from
  const line = view.state.doc.lineAt(caret)
  const problem = nextProblem(problemsIn(relPath), { line: line.number - 1, column: caret - line.from }, direction)
  const range = problem ? rangeOf(view.state.doc, problem) : null
  if (!problem || !range) return false
  view.dispatch({
    selection: { anchor: range.from, head: range.to },
    effects: [setPeek.of(peekAt(range.from, problem)), EditorView.scrollIntoView(range.from, { y: 'center' })],
    userEvent: 'select'
  })
  return true
}
