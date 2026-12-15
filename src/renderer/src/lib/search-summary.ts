import type { SearchHit } from '@shared/types'

/**
 * What the vault search's results say about themselves (decision 176). A plain query goes through MiniSearch, which
 * also finds notes by a word one letter off or by a word's start; such a note holds no match of what was typed, so
 * it is not counted as one, and it comes after the notes that do. A search of operators alone, `tag:` and the like,
 * lists notes with nothing to match, which are counted as notes.
 */

type Counted = Pick<SearchHit, 'count' | 'matchedTerms'>

const counted = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

/** How many notes the vault search lists. It says so when more match, not counting these as all (decision 651). */
export const SEARCH_LISTED = 200

export function searchSummary(hits: Counted[], more = false): string {
  const holding = hits.filter((hit) => hit.count > 0)
  const similar = hits.filter((hit) => hit.count === 0 && hit.matchedTerms.length > 0).length
  const scoped = hits.length - holding.length - similar
  const matches = holding.reduce((sum, hit) => sum + hit.count, 0)
  const parts: string[] = []
  if (holding.length > 0 || hits.length === 0) {
    parts.push(`${counted(matches, 'match', 'matches')} in ${counted(holding.length, 'note', 'notes')}`)
  }
  if (similar > 0) parts.push(`${counted(similar, 'note', 'notes')} with similar words`)
  if (scoped > 0) parts.push(counted(scoped, 'note', 'notes'))
  const summary = parts.join(', and ')
  return more ? `${summary}. Only the first ${SEARCH_LISTED} notes are listed; type more to narrow them down.` : summary
}

/** The notes that hold the words first, then the rest, each in the order found. */
export function wordsFirst<T extends Counted>(hits: T[]): T[] {
  return [...hits.filter((hit) => hit.count > 0), ...hits.filter((hit) => hit.count === 0)]
}
