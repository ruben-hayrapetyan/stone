import type { EditorView } from '@codemirror/view'
import { cycleStatus, isTaskLine, linesWithStatus, parseTaskLine } from '@shared/task-syntax'
import { inProse } from './intellisense'
import { isFoldable, toggleFold } from './live-preview'

/** ⌘⏎ and ⇧⌘H at the caret, the editor's own keys and, since decision 638, commands too. */

export function toggleTaskAtCursor(view: EditorView): boolean {
  const { state } = view
  // In a code block a task is broken code; the key falls through to a new line below, as in VS Code.
  if (!inProse(state, state.selection.main.head)) return false
  const line = state.doc.lineAt(state.selection.main.head)

  if (!isTaskLine(line.text)) {
    // Turn a plain line into a task rather than doing nothing; in a quote, after its `>` marks (decision 491).
    const indent = /^(?:[ \t]*>[ \t]?)*[ \t]*/.exec(line.text)?.[0] ?? ''
    const body = line.text.slice(indent.length).replace(/^[-*+]\s+/, '')
    view.dispatch({
      changes: { from: line.from, to: line.to, insert: `${indent}- [ ] ${body}` },
      selection: { anchor: line.from + indent.length + 6 + body.length }
    })
    return true
  }

  const task = parseTaskLine(line.text, '', 0)
  if (!task) return false
  const head = state.selection.main.head
  view.dispatch({
    changes: {
      from: line.from,
      to: line.to,
      insert: linesWithStatus(line.text, cycleStatus(task.status)).join('\n')
    },
    selection: { anchor: Math.min(head, line.from + line.text.length) }
  })
  return true
}

/** Collapse or expand the section the caret sits in. */
export function toggleFoldAtCursor(view: EditorView): boolean {
  const line = view.state.doc.lineAt(view.state.selection.main.head)
  if (!isFoldable(view.state, line.number)) return false
  view.dispatch({ effects: toggleFold.of(line.number) })
  return true
}
