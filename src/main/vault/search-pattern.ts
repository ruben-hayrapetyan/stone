/**
 * The pattern a vault search looks for, which its rows, its count and its replace all read.
 */

import type { SearchOptions } from '@shared/types'

/**
 * A word's edges in any alphabet, as a letter, a mark, a digit or an underscore does not stand on the other side.
 * `\b` knows only the letters A to Z: a whole-word search for "café" or an Armenian word found nothing, and "caf" was
 * a whole word in "café" (decision 274).
 */
const WORD_START = String.raw`(?<![\p{L}\p{M}\p{N}_])`
const WORD_END = String.raw`(?![\p{L}\p{M}\p{N}_])`

/** The query as a pattern, honouring the regex, case and whole-word options; null when it is no pattern yet. */
export function searchPattern(text: string, options: SearchOptions, global = false): RegExp | null {
  if (!text) return null
  const source = options.regex ? text : escapeRegex(text)
  // `^` and `$` are a line's start and end, as in the find bar and VS Code; the rows are read a line at a time,
  // and the count and the replace read the whole note (decision 272).
  const flags = `m${global ? 'g' : ''}${options.caseSensitive ? '' : 'i'}`
  if (!options.wholeWord) return compiled(source, flags)
  // The edges need the `u` flag, which refuses some expressions that read well without it, such as `\-`; those keep `\b`.
  return compiled(`${WORD_START}(?:${source})${WORD_END}`, `${flags}u`) ?? compiled(String.raw`\b(?:${source})\b`, flags)
}

function compiled(source: string, flags: string): RegExp | null {
  try {
    return new RegExp(source, flags)
  } catch {
    // An unfinished regex is normal while typing; treat it as no match.
    return null
  }
}

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
