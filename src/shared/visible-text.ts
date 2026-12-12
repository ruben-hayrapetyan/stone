/**
 * A line as links and tags see it: `%%asides%%` and `inline code` blanked to spaces, so nothing inside them
 * counts and what is found keeps its columns (decision 216). The problem marks read lines this way, but the
 * vault's index read links and tags inside inline code, so a note that showed `[[Plan]]` as code was listed
 * among Plan's links.
 */

const INLINE_COMMENT = /%%.*?%%/g
const INLINE_CODE = /(`+)[^`]*?\1/g

const blank = (match: string): string => ' '.repeat(match.length)

export function visibleText(line: string): string {
  return line.replace(INLINE_COMMENT, blank).replace(INLINE_CODE, blank)
}
