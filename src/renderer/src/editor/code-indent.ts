import { Prec, type EditorState, type Extension } from '@codemirror/state'
import { indentUnit } from '@codemirror/language'
import { blockAt } from '@shared/code-format'
import { fenceInfo } from '@shared/code-langs'
import { indentUnitFor } from '../lib/code-indent'

/** Prose keeps two spaces, which is how far a list item nests. */
const PROSE_UNIT = '  '
/**
 * For list layout, which must not follow the caret: the indent unit is a code
 * block's own width while the caret is in one, and a list drawn with it would shift.
 */
export const PROSE_INDENT_WIDTH = PROSE_UNIT.length

/**
 * The indent unit where the caret is: its code block's own width, or the prose one.
 *
 * Read from the text rather than the syntax tree. This is a facet, and the
 * tree's own state field can depend on the indent unit, so asking the tree
 * from here makes a cycle CodeMirror refuses: the editor threw, and the window
 * went blank, when a note was opened at a line inside a code block.
 */
function unitAt(state: EditorState): string {
  const block = blockAt(state.doc.toJSON(), state.doc.lineAt(state.selection.main.head).number - 1)
  if (!block) return PROSE_UNIT
  return indentUnitFor(block.body.split('\n'), fenceInfo(block.lang).name)
}

/** Enter and Tab in a code block indent by that block's width; see `lib/code-indent`. */
export function codeBlockIndent(): Extension {
  return Prec.high(indentUnit.compute(['doc', 'selection'], unitAt))
}
