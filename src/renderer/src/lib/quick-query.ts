/**
 * What quick open was asked for. As in VS Code: plain text finds a file, `@`
 * a heading in the note in front, and `:` a line of it.
 */
import { fuzzyWords } from './fuzzy'

export type QuickQuery =
  | { kind: 'files'; text: string }
  | { kind: 'heading'; text: string }
  /** From 1, as typed; null until a line number has been typed. */
  | { kind: 'line'; line: number | null }

export function parseQuickQuery(raw: string): QuickQuery {
  const query = raw.trim()
  if (query.startsWith('@')) return { kind: 'heading', text: query.slice(1).trim() }
  if (query.startsWith(':')) {
    const line = Number(/^:\s*(\d+)/.exec(query)?.[1] ?? 0)
    return { kind: 'line', line: line > 0 ? line : null }
  }
  return { kind: 'files', text: query }
}

export interface Heading {
  level: number
  text: string
  /** From 0. */
  line: number
}

const FENCE = /^\s*(```|~~~)/
const HEADING = /^(#{1,6})\s+(.*\S)\s*$/

export function headingsOf(content: string): Heading[] {
  const found: Heading[] = []
  let inCode = false
  content.split('\n').forEach((line, index) => {
    if (FENCE.test(line)) inCode = !inCode
    const heading = inCode ? null : HEADING.exec(line)
    if (heading) found.push({ level: heading[1].length, text: heading[2], line: index })
  })
  return found
}

/** Headings that match, best first, each with the spans to mark; all of them in order with nothing typed. */
export function matchHeadings(headings: Heading[], text: string): (Heading & { ranges: [number, number][] })[] {
  return headings
    .flatMap((heading) => {
      const found = fuzzyWords(text, heading.text)
      return found ? [{ ...heading, ranges: found.ranges, score: found.score }] : []
    })
    .sort((a, b) => b.score - a.score)
    .map(({ score: _score, ...heading }) => heading)
}
