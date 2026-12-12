/**
 * Subsequence matching for the go-to-file picker.
 *
 * The rule people actually have in their heads when they type `csnot` at a
 * picker is "these letters, in this order, and I probably typed the starts of
 * words". So: a greedy leftmost subsequence, then bonuses for the two things
 * that make one match better than another — letters that ran together, and
 * letters that began a word. Short names win ties, because a tight match on a
 * short name is what the typist meant.
 */

export interface FuzzyMatch {
  score: number
  /** Half-open [start, end) spans of `text` that matched, for highlighting. */
  ranges: [number, number][]
}

const BOUNDARY = /[\s/\\._-]/

/** A mark, or a Hangul vowel or final consonant, joins the letter before it when the two are composed. */
const JOINS_PREVIOUS = /[\p{M}\u1161-\u1175\u11A8-\u11C2]/u

/** Text as the picker compares it, composed and in lower case, and where each of its characters came from. */
interface Folded {
  lower: string
  /** For each character of `lower`, the span of the text as written that holds it. */
  starts: number[]
  ends: number[]
  /** For each character of `lower`, the composed character it is the lower case of, or '' past the first. */
  cased: string[]
  /** The length of the text composed. */
  length: number
}

/** The text's letters, each with any accent written apart from it, as spans of the text, composed. */
function lettersOf(text: string): { start: number; end: number; letter: string }[] {
  const letters: { start: number; end: number; letter: string }[] = []
  let start = 0
  let at = 0
  const take = (): void => {
    letters.push({ start, end: at, letter: text.slice(start, at).normalize('NFC') })
    start = at
  }
  for (const char of text) {
    if (at > 0 && !JOINS_PREVIOUS.test(char)) take()
    at += char.length
  }
  take()
  return letters
}

/**
 * Matching is done on the text composed and in lower case, and highlights are drawn on the text as written, so each
 * character keeps where it came from. An accent may be written apart from its letter, as older Mac disks and some
 * sync tools write file names, while a Mac types it joined (decision 283); and a dotted capital I is two characters
 * in lower case, which put every highlight after it one letter late (decision 287). Null for text that is composed
 * and keeps its length in lower case, which most does: its characters are where they were.
 */
function folded(text: string): Folded | null {
  if (text.normalize('NFC') === text && text.toLowerCase().length === text.length) return null
  const letters = lettersOf(text)
  const composed = letters.map(({ letter }) => letter).join('')
  // The whole text in lower case keeps a final sigma; letter by letter is needed only when a letter grows.
  const whole = composed.toLowerCase()
  const byLetter = whole.length !== composed.length
  const out: Folded = { lower: '', starts: [], ends: [], cased: [], length: composed.length }
  let at = 0
  for (const { start, end, letter } of letters) {
    const lower = byLetter ? letter.toLowerCase() : whole.slice(at, at + letter.length)
    for (let i = 0; i < lower.length; i++) {
      out.starts.push(start)
      out.ends.push(end)
      out.cased.push(letter[i] ?? '')
    }
    out.lower += lower
    at += letter.length
  }
  return out
}

/** Spans of the folded text as spans of the text as written, each widened to the whole letters it touches. */
function asWritten(ranges: [number, number][], form: Folded): [number, number][] {
  return mergeRanges(ranges.map(([start, end]): [number, number] => [form.starts[start], form.ends[end - 1]]))
}

export function fuzzyMatch(query: string, text: string): FuzzyMatch | null {
  const typed = query.normalize('NFC')
  const q = typed.toLowerCase()
  if (!q) return { score: 0, ranges: [] }

  const form = folded(text)
  const t = form?.lower ?? text.toLowerCase()
  const casedAt = (at: number, length: number): string => (form ? form.cased.slice(at, at + length).join('') : text.slice(at, at + length))
  // A query with a dotted capital I in it is longer in lower case, and has no letters left to compare case with.
  const typedCase = q.length === typed.length ? typed : null
  const ranges: [number, number][] = []
  let score = 0
  let from = 0
  let run = 0
  let qi = 0

  // By character, not by half of one: an emoji's second half matched another emoji's first.
  for (const char of q) {
    const at = t.indexOf(char, from)
    if (at === -1) return null

    score += 1
    // A letter adjacent to the last one continues a run, and each further
    // letter of that run is worth more than the one before it.
    if (qi > 0 && at === from) score += 3 + ++run
    else run = 0
    if (at === 0 || BOUNDARY.test(t[at - 1])) score += 6
    if (typedCase !== null && casedAt(at, char.length) === typedCase.slice(qi, qi + char.length)) score += 1

    const end = at + char.length
    const last = ranges[ranges.length - 1]
    if (last && last[1] === at) last[1] = end
    else ranges.push([at, end])
    from = end
    qi += char.length
  }

  score -= Math.min((form?.length ?? text.length) - q.length, 40) * 0.15
  return { score, ranges: form ? asWritten(ranges, form) : ranges }
}

/**
 * Each word of the query matched on its own, in any order: `proj beta` finds
 * `projects/beta/plan`, which one subsequence across the whole query cannot.
 */
export function fuzzyWords(query: string, text: string): FuzzyMatch | null {
  const words = query.trim().split(/\s+/).filter(Boolean)
  if (words.length <= 1) return fuzzyMatch(words[0] ?? '', text)

  let score = 0
  const spans: [number, number][] = []
  for (const word of words) {
    const found = fuzzyMatch(word, text)
    if (!found) return null
    score += found.score
    spans.push(...found.ranges)
  }
  return { score, ranges: mergeRanges(spans) }
}

function mergeRanges(spans: [number, number][]): [number, number][] {
  const merged: [number, number][] = []
  for (const [start, end] of [...spans].sort((a, b) => a[0] - b[0])) {
    const last = merged[merged.length - 1]
    if (last && start <= last[1]) last[1] = Math.max(last[1], end)
    else merged.push([start, end])
  }
  return merged
}

/** Split `text` into alternating unmatched/matched chunks, for rendering. */
export function highlight(text: string, ranges: [number, number][]): { text: string; hit: boolean }[] {
  const out: { text: string; hit: boolean }[] = []
  let at = 0
  for (const [start, end] of ranges) {
    if (start > at) out.push({ text: text.slice(at, start), hit: false })
    out.push({ text: text.slice(start, end), hit: true })
    at = end
  }
  if (at < text.length) out.push({ text: text.slice(at), hit: false })
  return out
}
