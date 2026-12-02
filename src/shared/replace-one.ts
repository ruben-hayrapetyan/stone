/**
 * Replacing one search match at a time, as VS Code's search view does: the
 * match is named by its line, its place on the line and the text it had, so a
 * note edited since the search is left alone rather than changed somewhere else.
 */

export interface MatchSpan {
  /** From 0. */
  line: number
  from: number
  to: number
  matched: string
}

/** What one match becomes: the replacement as typed, or with a regular expression's groups filled in. */
export function replacementFor(matched: string, matcher: RegExp, replacement: string, regex: boolean): string {
  if (!regex) return replacement
  const one = new RegExp(matcher.source, matcher.flags.replace(/[gy]/g, ''))
  return matched.replace(one, replacement)
}

export function replaceMatchAt(text: string, span: MatchSpan, insert: string): string | null {
  const lines = text.split('\n')
  const line = lines[span.line]
  if (line === undefined || line.slice(span.from, span.to) !== span.matched) return null
  lines[span.line] = line.slice(0, span.from) + insert + line.slice(span.to)
  return lines.join('\n')
}
