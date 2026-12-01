/**
 * Finding inline tokens (tags, dates, web addresses) in a line of a note.
 *
 * The live preview's scanner read capture group 1 by default, and the web
 * address pattern has no group, so any note with a URL threw and CodeMirror
 * switched the whole preview off. The group is now a required argument, and a
 * group the match does not have is skipped rather than read.
 */

/** A bare web address. Brackets end it, so the target of `[text](https://…)` is found without the `)`. */
export const URL_RE = /https?:\/\/[^\s<>()[\]]+/g

export interface Token {
  from: number
  to: number
  value: string
}

// Each pattern is compiled once more with the `d` flag, which gives every
// group's own position; searching the match for the group's text could find
// an earlier copy of it.
const withIndices = new WeakMap<RegExp, RegExp>()

function indexed(re: RegExp): RegExp {
  let found = withIndices.get(re)
  if (!found) {
    found = new RegExp(re.source, re.flags.includes('d') ? re.flags : `${re.flags}d`)
    withIndices.set(re, found)
  }
  return found
}

/** Every non-empty match of `group` in the text, in order, with positions in the text. */
export function scanTokens(text: string, re: RegExp, group: number): Token[] {
  const pattern = indexed(re)
  pattern.lastIndex = 0
  const tokens: Token[] = []
  let match: RegExpExecArray | null
  while ((match = pattern.exec(text)) !== null) {
    // The `d` flag above means indices are always there.
    const span = match.indices![group]
    if (span && span[1] > span[0]) tokens.push({ from: span[0], to: span[1], value: text.slice(span[0], span[1]) })
    if (!pattern.global) break
    // An empty match would otherwise be found again at the same place forever.
    if (match[0] === '') pattern.lastIndex++
  }
  return tokens
}
