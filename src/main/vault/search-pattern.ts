/**
 * The pattern a vault search looks for, which its rows, its count and its replace all read, and the notes it
 * looks in.
 */

import path from 'node:path'
import type { NoteMeta, SearchOptions } from '@shared/types'
import { noteStem } from '@shared/file-names'
import { isWithinTag } from '@shared/note-tags'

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

/** What a query searches for, and the `path:`, `file:` and `tag:` that narrow where. */
export interface SearchScope {
  text: string
  path: string | null
  file: string | null
  tag: string | null
}

/**
 * The query with its `path:`, `file:` and `tag:` taken out, with the spaces around each; the rest is searched as
 * typed. It made every run of spaces one and trimmed the ends, so `^    - ` looked for `^ -` (decision 275). A word
 * with a colon inside it stays part of the text, so a stray colon never swallows half the search.
 */
export function extractOperators(query: string): SearchScope {
  let text = query
  const take = (name: string): string | null => {
    const match = new RegExp(String.raw`(^|\s+)${name}:("[^"]+"|\S+)(\s+|$)`, 'i').exec(text)
    if (!match) return null
    const before = text.slice(0, match.index)
    const after = text.slice(match.index + match[0].length)
    // One space keeps apart the parts the operator stood between.
    text = before && after ? `${before} ${after}` : before + after
    return match[2].replace(/^"|"$/g, '').toLowerCase()
  }
  const pathScope = take('path')
  const fileScope = take('file')
  const tagScope = take('tag')
  return { text, path: pathScope, file: fileScope, tag: tagScope ? tagScope.replace(/^#/, '') : null }
}

/** Whether a note is inside a query's `path:`, `file:` and `tag:` filters. Search and replace share it. */
export function inSearchScope(meta: NoteMeta, scope: SearchScope): boolean {
  if (scope.path && !meta.relPath.toLowerCase().includes(scope.path)) return false
  if (scope.file && !noteStem(path.basename(meta.relPath)).toLowerCase().includes(scope.file)) return false
  // A tag takes in the tags nested under it, as renaming it renames them (decision 366).
  const { tag } = scope
  if (tag && !meta.tags.some((t) => isWithinTag(t.toLowerCase(), tag))) return false
  return true
}
