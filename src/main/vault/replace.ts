/**
 * Counting and replacing a search's matches in a note, and undoing it.
 *
 * Replace all used to confirm a count taken from the first few matches of each
 * note (4, 6 or 12 lines) and then rewrite every match, with no way back. The
 * count and the rewrite now come from the same pattern over the whole note,
 * and each rewrite keeps the text it replaced so it can be put back.
 */

import type { ReplaceChange } from '@shared/types'

/** Every match in the text. The pattern must be global; its position is reset first. */
export function countMatches(text: string, matcher: RegExp): number {
  matcher.lastIndex = 0
  return text.match(matcher)?.length ?? 0
}

/**
 * Replace every match. A plain-text replacement is inserted as typed: `$&` in
 * it is a dollar sign and an ampersand, not "the match". A regex replacement
 * may use its groups.
 */
export function replaceIn(text: string, matcher: RegExp, replacement: string, regex: boolean): { after: string; count: number } {
  const count = countMatches(text, matcher)
  matcher.lastIndex = 0
  const after = regex ? text.replace(matcher, replacement) : text.replace(matcher, () => replacement)
  return { after, count }
}

/** A note can be put back only while it still reads as the replace left it; a later edit is not ours to undo. */
export function undoable(current: string, change: ReplaceChange): boolean {
  return current === change.after
}
