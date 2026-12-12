import type { Text } from '@codemirror/state'
import type { SyntaxNode } from '@lezer/common'

/**
 * The `(address "title")` after an inline link's words, which the editor hides with the brackets so the link reads
 * as its words; it showed against them, "sitehttps://…", on every line the caret was not on (decision 299). Null
 * for a link with no address, and for one whose title runs onto another line, since a view plugin may not hide a
 * line break.
 */
export function addressPart(link: SyntaxNode, doc: Text): { from: number; to: number } | null {
  if (!link.getChild('URL')) return null
  const [, close] = link.getChildren('LinkMark')
  return doc.lineAt(close.to).to >= link.to ? { from: close.to, to: link.to } : null
}

/**
 * Whether a link-like node keeps its brackets as typed: `[1]`, `[TODO]`, `[a note][ref]`, `![pic]`, and a
 * `[ref]: address` line. Stone follows none of them, and GitHub shows them as typed unless a definition names them;
 * the editor drew each as a link with its brackets gone, "See 1" (decision 300). A footnote's `[^1]` is drawn as
 * one.
 */
export function typedAsIs(node: SyntaxNode, doc: Text): boolean {
  if (node.name === 'LinkReference') return true
  if (node.name !== 'Link' && node.name !== 'Image') return false
  return !node.getChild('URL') && doc.sliceString(node.from, node.from + 2) !== '[^'
}
