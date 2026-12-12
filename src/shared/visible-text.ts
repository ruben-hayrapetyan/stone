/**
 * A line as links and tags see it: `%%asides%%` and `inline code` blanked to spaces, so nothing inside them
 * counts and what is found keeps its columns (decision 216). The problem marks read lines this way, but the
 * vault's index read links and tags inside inline code, so a note that showed `[[Plan]]` as code was listed
 * among Plan's links.
 */

const INLINE_COMMENT = /%%.*?%%/g
const INLINE_CODE = /(`+)[^`]*?\1/g
const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/
const FENCE = /^\s*(```|~~~)/
const COMMENT_FENCE = /^\s*%%\s*$/

const blank = (match: string): string => ' '.repeat(match.length)

export function visibleText(line: string): string {
  return line.replace(INLINE_COMMENT, blank).replace(INLINE_CODE, blank)
}

/** The frontmatter block a note starts with, closing line and all, or '' when it has none. */
export function frontmatterBlock(raw: string): string {
  return FRONTMATTER.exec(raw)?.[0] ?? ''
}

/** Whether each line is prose as the note's parser reads it: not in a code block or a `%%` block, nor their fences. */
export function proseLines(lines: readonly string[]): boolean[] {
  let inFence = false
  let inComment = false
  return lines.map((line) => {
    if (FENCE.test(line)) inFence = !inFence
    else if (!inFence && COMMENT_FENCE.test(line)) inComment = !inComment
    else return !inFence && !inComment
    return false
  })
}
