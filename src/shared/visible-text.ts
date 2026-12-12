/**
 * A line as links and tags see it: `%%asides%%` and `inline code` blanked to spaces, so nothing inside them
 * counts and what is found keeps its columns (decision 216). The problem marks read lines this way, but the
 * vault's index read links and tags inside inline code, so a note that showed `[[Plan]]` as code was listed
 * among Plan's links.
 */

import { closesFence, fenceOpening, type FenceOpening } from './fences'

const INLINE_COMMENT = /%%.*?%%/g
const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/
const COMMENT_FENCE = /^\s*%%\s*$/

const blank = (match: string): string => ' '.repeat(match.length)

/** A `code span`, closed by as many ticks as opened it, so ``` ``a `b` c`` ``` is one span. A new one each time, as it is global. */
export function inlineCodePattern(): RegExp {
  return /(`+)(?:[^`]|(?!\1)`)+\1/g
}

/** Code spans before asides: a `%%` inside code is code, as the editor and the exporter read it (decision 235). */
export function visibleText(line: string): string {
  return line.replace(inlineCodePattern(), blank).replace(INLINE_COMMENT, blank)
}

/** The frontmatter block a note starts with, closing line and all, or '' when it has none. */
export function frontmatterBlock(raw: string): string {
  return FRONTMATTER.exec(raw)?.[0] ?? ''
}

/** Whether each line is prose as the note's parser reads it: not in a code block or a `%%` block, nor their fences. */
export function proseLines(lines: readonly string[]): boolean[] {
  let fence: FenceOpening | null = null
  let inComment = false
  return lines.map((line) => {
    if (fence) {
      if (closesFence(line, fence)) fence = null
      return false
    }
    const opening = fenceOpening(line)
    if (opening) fence = opening
    else if (COMMENT_FENCE.test(line)) inComment = !inComment
    else return !inComment
    return false
  })
}
