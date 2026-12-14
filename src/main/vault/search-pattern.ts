/**
 * The pattern a vault search looks for, which its rows, its count and its replace all read, and the notes it
 * looks in.
 */

import path from 'node:path'
import type { NoteMeta, SearchOptions } from '@shared/types'
import { noteStem } from '@shared/file-names'
import { isWithinTag } from '@shared/note-tags'
import { eitherForm, folded } from '@shared/folded'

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
  // Typed text matches a letter written in either Unicode form; a regular expression is left as typed (third audit,
  // files-search 4).
  const source = options.regex ? text : eitherForm(escapeRegex(text))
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

/**
 * Why a regular-expression search can't run, for under the field, or null when it can or is no regular expression.
 * A pattern that does not compile found nothing, and the search said "Nothing found" and offered its operator tips,
 * never that the pattern was wrong (decision 589). The pattern is read as the search reads it, its operators out.
 */
export function patternProblem(query: string, options: SearchOptions): string | null {
  if (!options.regex) return null
  const { text } = extractOperators(query, true)
  if (!text) return null
  try {
    new RegExp(text, 'm')
    return null
  } catch (err) {
    // "Invalid regular expression: /talo(/m: Unterminated group", told by what is wrong.
    const reason = (err as Error).message.replace(/^.*: /, '')
    return `Not a valid regular expression: ${reason}.`
  }
}

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** A `path:`, `file:` or `tag:` of a query, by its value as compared, and whether a `-` before it leaves out. */
export interface ScopeFilter {
  kind: 'path' | 'file' | 'tag'
  value: string
  negated: boolean
}

/** What a query searches for, the operators that narrow where, and the words a note must not hold. */
export interface SearchScope {
  text: string
  filters: ScopeFilter[]
  without: string[]
}

/**
 * `path:`, `file:` or `tag:` after a space or the start, a `-` before it to leave out what it names. Only the first of
 * each kind was taken, so `tag:proj tag:home` searched the words "tag:home"; and `-path:Notes` was a word to leave
 * out that no note holds, so it left out nothing (third audit, files-search 5 and 6).
 */
const OPERATOR = /(^|\s+)(-?)(path|file|tag):("[^"]+"|\S+)(\s+|$)/i

/** `-word`: a dash after a space or the start, then a word; a dash inside a word, alone or doubled is text. */
const WITHOUT = /(^|\s+)-([^\s"-]\S*)(\s+|$)/
/** `"-word"`, which searches the text -word. */
const QUOTED_DASH = /(^|\s)"(-[^"]*)"(?=\s|$)/g

/**
 * The query with its `path:`, `file:` and `tag:` taken out, with the spaces around each; the rest is searched as
 * typed. It made every run of spaces one and trimmed the ends, so `^    - ` looked for `^ -` (decision 275). A word
 * with a colon inside it stays part of the text, so a stray colon never swallows half the search.
 *
 * Outside a regular expression `-word` is taken out too, as a word a note must not hold, as in Obsidian; it was
 * searched as one more word, so `café -résumé` ranked a note with both first. A regular expression is searched as
 * typed, since a dash in one is part of the pattern (decision 495).
 */
export function extractOperators(query: string, regex = false): SearchScope {
  let text = query
  const cut = (match: RegExpExecArray): void => {
    const before = text.slice(0, match.index)
    const after = text.slice(match.index + match[0].length)
    // One space keeps apart the parts the operator stood between.
    text = before && after ? `${before} ${after}` : before + after
  }
  const filters: ScopeFilter[] = []
  for (let match = OPERATOR.exec(text); match; match = OPERATOR.exec(text)) {
    cut(match)
    const kind = match[3].toLowerCase() as ScopeFilter['kind']
    const value = folded(match[4].replace(/^"|"$/g, ''))
    filters.push({ kind, value: kind === 'tag' ? value.replace(/^#/, '') : value, negated: match[2] === '-' })
  }
  const without: string[] = []
  for (let match = WITHOUT.exec(text); !regex && match; match = WITHOUT.exec(text)) {
    cut(match)
    without.push(match[2])
  }
  if (!regex) text = text.replace(QUOTED_DASH, '$1$2')
  return { text, filters, without }
}

/** Whether a note's text holds none of the words its query leaves out, by the search's case and whole-word options. */
export function holdsNoneOf(text: string, scope: SearchScope, options: SearchOptions): boolean {
  return scope.without.every((word) => !searchPattern(word, { ...options, regex: false })!.test(text))
}

/** Whether a note is inside each of a query's operators, and outside each it leaves out. Search and replace share it. */
export function inSearchScope(meta: NoteMeta, scope: SearchScope): boolean {
  return scope.filters.every((filter) => named(meta, filter) !== filter.negated)
}

/** Whether a note is what an operator names, its path, its name or a tag, in either Unicode form. */
function named(meta: NoteMeta, { kind, value }: ScopeFilter): boolean {
  if (kind === 'path') return folded(meta.relPath).includes(value)
  if (kind === 'file') return folded(noteStem(path.basename(meta.relPath))).includes(value)
  // A tag takes in the tags nested under it, as renaming it renames them (decision 366).
  return meta.tags.some((tag) => isWithinTag(folded(tag), value))
}
