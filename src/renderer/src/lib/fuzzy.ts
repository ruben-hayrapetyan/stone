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

/** Text composed, and for each of its characters the span of the text as written that it came from. */
interface Composed {
  text: string
  starts: number[]
  ends: number[]
}

/**
 * An accent may be written apart from its letter, as older Mac disks and some sync tools write file names, while a
 * Mac types it joined, so "café" found no file named the other way (decision 283). Matching is done on the composed
 * text; highlights are drawn on the text as written, so each composed letter keeps where it came from. Null when
 * the text is composed already, which most is.
 */
function composed(text: string): Composed | null {
  if (text.normalize('NFC') === text) return null
  const out: Composed = { text: '', starts: [], ends: [] }
  let start = 0
  const take = (end: number): void => {
    const letter = text.slice(start, end).normalize('NFC')
    for (let i = 0; i < letter.length; i++) {
      out.starts.push(start)
      out.ends.push(end)
    }
    out.text += letter
    start = end
  }
  let at = 0
  for (const char of text) {
    if (at > 0 && !JOINS_PREVIOUS.test(char)) take(at)
    at += char.length
  }
  take(at)
  return out
}

/** Spans of the composed text as spans of the text as written, each widened to the whole letters it touches. */
function asWritten(ranges: [number, number][], form: Composed): [number, number][] {
  return mergeRanges(ranges.map(([start, end]): [number, number] => [form.starts[start], form.ends[end - 1]]))
}

export function fuzzyMatch(query: string, text: string): FuzzyMatch | null {
  const typed = query.normalize('NFC')
  const q = typed.toLowerCase()
  if (!q) return { score: 0, ranges: [] }

  const form = composed(text)
  const written = form?.text ?? text
  const t = written.toLowerCase()
  const ranges: [number, number][] = []
  let score = 0
  let from = 0
  let run = 0

  for (let i = 0; i < q.length; i++) {
    const at = t.indexOf(q[i], from)
    if (at === -1) return null

    score += 1
    // A letter adjacent to the last one continues a run, and each further
    // letter of that run is worth more than the one before it.
    if (i > 0 && at === from) score += 3 + ++run
    else run = 0
    if (at === 0 || BOUNDARY.test(t[at - 1])) score += 6
    if (written[at] === typed[i]) score += 1

    const last = ranges[ranges.length - 1]
    if (last && last[1] === at) last[1] = at + 1
    else ranges.push([at, at + 1])
    from = at + 1
  }

  score -= Math.min(written.length - q.length, 40) * 0.15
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
