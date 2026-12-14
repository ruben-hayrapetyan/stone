import { CARET } from '../lib/latex'

/** The quote or callout marks a line sits in, then its indent. */
const CONTAINER_RE = /^(?:[ \t]*>[ \t]?)*[ \t]*/
/** The line's own block mark, which the picked block takes the place of: a heading's, a list item's or a task's. */
const OWN_MARK_RE = /^(?:#{1,6}[ \t]+|(?:[-*+]|\d{1,9}[.)])[ \t]+(?:\[[^\]\n]\][ \t]+)?)/

export interface LineBlock {
  /** What replaces the line from its start to the end of the slash command. */
  insert: string
  /** Where the caret goes, within `insert`. */
  caret: number
}

/**
 * The line a whole-line block from the slash menu makes, from `before`, the line's text up to the slash. It took the
 * line from its start, so `Keep these words. /heading 2` left `## ` and a task picked in a callout left the callout
 * (third audit, editor 2). The line now becomes the block with its words kept, inside the quote marks and indent it
 * sits in; a block of several lines goes on the line below the words, each of its lines in the same marks.
 */
export function lineBlock(before: string, snippet: string): LineBlock {
  const container = CONTAINER_RE.exec(before)![0]
  const rest = before.slice(container.length)
  const words = rest.slice(OWN_MARK_RE.exec(rest)?.[0].length ?? 0).trimEnd()
  const at = snippet.indexOf(CARET)
  const text = at === -1 ? snippet : snippet.slice(0, at) + snippet.slice(at + CARET.length)
  const caret = at === -1 ? text.length : at
  if (!snippet.includes('\n')) {
    const insert = container + text.slice(0, caret) + words + text.slice(caret)
    return { insert, caret: container.length + caret + words.length }
  }
  const lead = words ? `${container}${rest.trimEnd()}\n` : ''
  const lines = text.split('\n')
  const caretLine = text.slice(0, caret).split('\n').length - 1
  const block = lines.map((line) => container + line).join('\n')
  return { insert: lead + block, caret: lead.length + caret + container.length * (caretLine + 1) }
}
