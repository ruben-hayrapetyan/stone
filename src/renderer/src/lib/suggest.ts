/**
 * Suggestions under a text field, chosen and moved through in the page.
 *
 * Fields used the browser's own `<datalist>` popup, and in this Electron one
 * key press in such a field took the whole app down. The list is now drawn by
 * the page, and these rules decide what it offers and where the highlight goes.
 */
import { matchScore } from './palette-rank'

export const SUGGESTION_LIMIT = 8

/** The options that match what was typed, best first, each once, without the one already typed in full. */
export function pickSuggestions(typed: string, options: string[], limit = SUGGESTION_LIMIT): string[] {
  const query = typed.trim().toLowerCase()
  const seen = new Set<string>()
  const scored: { option: string; score: number }[] = []
  for (const option of options) {
    const key = option.toLowerCase()
    if (seen.has(key) || key === query) continue
    seen.add(key)
    const score = matchScore(option, query)
    if (score !== null) scored.push({ option, score })
  }
  // Array sort is stable, so options that match equally well keep their order.
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ option }) => option)
}

/** The row highlighted after an arrow key: wrapping, starting from the top or bottom, and nowhere in an empty list. */
export function moveHighlight(current: number | null, delta: 1 | -1, count: number): number | null {
  if (count === 0) return null
  if (current === null || current >= count) return delta === 1 ? 0 : count - 1
  return (current + delta + count) % count
}
