import { StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin, type DecorationSet } from '@codemirror/view'
import { blockAt } from '@shared/code-format'
import { toFileLine } from '@shared/debug-lines'
import { notePathFacet } from './run-code'

/**
 * Breakpoints on the lines of a note's code blocks, and the line a debugged
 * block is paused on. A breakpoint is a mark at the start of its line, so it
 * moves with the line as the note is edited around it.
 */

const toggle = StateEffect.define<number>()
const breakpointMark = Decoration.line({ class: 'cm-breakpoint' })

const breakpoints = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update: (marks, tr) => {
    marks = marks.map(tr.changes)
    for (const effect of tr.effects) {
      if (!effect.is(toggle)) continue
      const from = effect.value
      let had = false
      marks = marks.update({ filter: (start) => (start === from ? ((had = true), false) : true) })
      if (!had) marks = marks.update({ add: [breakpointMark.range(from)] })
    }
    return marks
  },
  provide: (field) => EditorView.decorations.from(field)
})

/** The note's lines with a breakpoint, counted from 0. */
export function breakpointLines(state: EditorState): number[] {
  const lines: number[] = []
  const field = state.field(breakpoints, false)
  field?.between(0, state.doc.length, (from) => {
    lines.push(state.doc.lineAt(from).number - 1)
  })
  return lines
}

/** False when the caret is not on a line of code in a block. */
export function toggleBreakpointAtCaret(view: EditorView): boolean {
  const line = view.state.doc.lineAt(view.state.selection.main.head)
  const block = blockAt(view.state.doc.toJSON(), line.number - 1)
  if (!block || toFileLine(block, line.number - 1) === null) return false
  view.dispatch({ effects: toggle.of(line.from) })
  return true
}

// ---------------------------------------------------------------- the paused line

const setPaused = StateEffect.define<number | null>()

const pausedLine = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update: (marks, tr) => {
    for (const effect of tr.effects) {
      if (!effect.is(setPaused)) continue
      if (effect.value === null || effect.value >= tr.state.doc.lines) return Decoration.none
      return Decoration.set([Decoration.line({ class: 'cm-debug-paused' }).range(tr.state.doc.line(effect.value + 1).from)])
    }
    return marks.map(tr.changes)
  },
  provide: (field) => EditorView.decorations.from(field)
})

/**
 * Where the debugger is paused, told to every editor. `debug-state` sets it;
 * it lives here so the editor does not import the debugger's store, which
 * imports this module.
 */
let pausedAt: { notePath: string; line: number } | null = null
const listeners = new Set<() => void>()

export function showPausedAt(at: { notePath: string; line: number } | null): void {
  if (at?.notePath === pausedAt?.notePath && at?.line === pausedAt?.line) return
  pausedAt = at
  for (const listener of listeners) listener()
}

const showPaused = ViewPlugin.fromClass(
  class {
    shown: number | null = null
    listener = (): void => this.sync()

    constructor(readonly view: EditorView) {
      listeners.add(this.listener)
      this.sync()
    }

    sync(): void {
      const notePath = this.view.state.facet(notePathFacet)
      const line = pausedAt && pausedAt.notePath === notePath ? pausedAt.line : null
      if (line === this.shown) return
      this.shown = line
      // A frame later: the store can change in the middle of an editor update.
      requestAnimationFrame(() => {
        const effects: StateEffect<unknown>[] = [setPaused.of(line)]
        if (line !== null && line < this.view.state.doc.lines) {
          effects.push(EditorView.scrollIntoView(this.view.state.doc.line(line + 1).from, { y: 'center' }))
        }
        this.view.dispatch({ effects })
      })
    }

    destroy(): void {
      listeners.delete(this.listener)
    }
  }
)

export const debuggerMarks: Extension = [breakpoints, pausedLine, showPaused]
