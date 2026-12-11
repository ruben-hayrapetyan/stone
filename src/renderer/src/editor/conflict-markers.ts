import type { BlockContext, Line, MarkdownConfig } from '@lezer/markdown'
import { CONFLICT_MARKER_RE } from './line-facts'

/**
 * The lines Git writes around a conflict (decision 172). As markdown, `>>>>>>> origin/main` was a quote, and the
 * others ran on as lines of the paragraph above, so a note with a conflict read as if it had none. Each is a block
 * of its own here, which nothing draws over, so it shows as Git wrote it.
 */
const isMarker = (line: Line): boolean => line.pos === 0 && CONFLICT_MARKER_RE.test(line.text)

export const conflictMarkers: MarkdownConfig = {
  defineNodes: [{ name: 'ConflictMarker', block: true }],
  parseBlock: [
    {
      name: 'ConflictMarker',
      before: 'Blockquote',
      parse(cx: BlockContext, line: Line): boolean {
        if (!isMarker(line)) return false
        cx.addElement(cx.elt('ConflictMarker', cx.lineStart, cx.lineStart + line.text.length))
        cx.nextLine()
        return true
      },
      endLeaf: (_cx, line) => isMarker(line)
    }
  ]
}
