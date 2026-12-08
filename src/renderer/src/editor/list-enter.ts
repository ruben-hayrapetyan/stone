import { EditorSelection, type Text } from '@codemirror/state'
import type { Command } from '@codemirror/view'
import { itemAt, outsideCode, type Item } from './lists'

/**
 * The item an indented one hangs from: the nearest item above it that is less
 * indented. A paragraph on the margin in between means the list ended there.
 */
function parentItem(doc: Text, lineNumber: number, indent: number): Item | null {
  for (let n = lineNumber - 1; n >= 1; n--) {
    const line = doc.line(n)
    const item = itemAt(line)
    if (item) {
      if (item.indent.length < indent) return item
      continue
    }
    if (/^\S/.test(line.text)) return null
  }
  return null
}

/** The opening of a new item in `parent`'s list, numbered after it when the list is ordered. */
function siblingOpening(parent: Item): string {
  const marker = parent.ordinal === null ? parent.marker : `${parent.ordinal + 1}${parent.marker.slice(-1)}`
  return `${parent.indent}${marker}${parent.space}`
}

/**
 * Enter on an empty list item: nested, the item steps out to its parent's list;
 * at the margin the marker goes and the list ends. The stock command instead put
 * a blank line above the item, holding a space when the item was nested, and
 * needed a second Enter to do either. Tasks are `continueTask`'s.
 */
export const endEmptyItem: Command = (view) => {
  const { state } = view
  const range = state.selection.main
  if (!range.empty || state.selection.ranges.length > 1) return false

  const line = state.doc.lineAt(range.head)
  const item = itemAt(line)
  if (!item || item.checkbox !== null || item.body !== '') return false
  if (range.head - line.from < item.contentStart) return false
  if (!outsideCode(state, range.head)) return false

  const parent = item.indent === '' ? null : parentItem(state.doc, line.number, item.indent.length)
  const insert = parent === null ? '' : siblingOpening(parent)
  view.dispatch({
    changes: { from: line.from, to: line.to, insert },
    selection: EditorSelection.cursor(line.from + insert.length),
    scrollIntoView: true,
    userEvent: 'input'
  })
  return true
}
