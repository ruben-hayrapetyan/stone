import { Prec, type EditorState, type Extension } from '@codemirror/state'
import { indentUnit, syntaxTree } from '@codemirror/language'
import type { SyntaxNode } from '@lezer/common'
import { fenceInfo } from '@shared/code-langs'
import { indentUnitFor } from '../lib/code-indent'

/** Prose keeps two spaces, which is how far a list item nests. */
const PROSE_UNIT = '  '
/**
 * For list layout, which must not follow the caret: the indent unit is a code
 * block's own width while the caret is in one, and a list drawn with it would shift.
 */
export const PROSE_INDENT_WIDTH = PROSE_UNIT.length
const FENCE = /^\s*(`{3,}|~{3,})/

/** The indent unit where the caret is: its code block's own width, or the prose one. */
function unitAt(state: EditorState): string {
  let node: SyntaxNode | null = syntaxTree(state).resolve(state.selection.main.head, -1)
  while (node && node.name !== 'FencedCode') node = node.parent
  if (!node) return PROSE_UNIT

  const info = node.getChild('CodeInfo')
  const language = fenceInfo(info ? state.sliceDoc(info.from, info.to) : '').name
  const first = state.doc.lineAt(node.from).number + 1
  let last = state.doc.lineAt(node.to).number
  if (last >= first && FENCE.test(state.doc.line(last).text)) last--
  const body: string[] = []
  for (let n = first; n <= last; n++) body.push(state.doc.line(n).text)
  return indentUnitFor(body, language)
}

/** Enter and Tab in a code block indent by that block's width; see `lib/code-indent`. */
export function codeBlockIndent(): Extension {
  return Prec.high(indentUnit.compute(['doc', 'selection'], unitAt))
}
