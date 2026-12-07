/**
 * Hides a note's first heading while it only repeats the title above it, as the
 * frontmatter fold hides YAML: until the selection touches it in a focused editor.
 */
import { type EditorState, StateField, type Transaction } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView } from '@codemirror/view'
import { notePathFacet } from './run-code'
import { repeatedTitle } from './title-line'
import { changesReveal, revealing } from './live-lines'

function hideTitle(state: EditorState): DecorationSet {
  const title = repeatedTitle(state.doc, state.facet(notePathFacet))
  if (!title) return Decoration.none
  const from = state.doc.line(title.fromLine).from
  const to = state.doc.line(title.toLine).to
  const shown = revealing(state)
  if (shown.focused && shown.selection.ranges.some((r) => r.from <= to && r.to >= from)) return Decoration.none
  // A block replacement has to come from a state field; CodeMirror refuses one from a view plugin.
  return Decoration.set([Decoration.replace({ block: true }).range(from, to)])
}

// The note's path is set by reconfiguring, when a remembered editor is reused.
const changes = (tr: Transaction): boolean => tr.docChanged || Boolean(tr.selection) || tr.reconfigured || changesReveal(tr)

export const titleFold = StateField.define<DecorationSet>({
  create: hideTitle,
  update: (value, tr) => (changes(tr) ? hideTitle(tr.state) : value),
  provide: (field) => EditorView.decorations.from(field)
})
