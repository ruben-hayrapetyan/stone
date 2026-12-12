/**
 * What quick open was asked for. As in VS Code: plain text finds a file, `@`
 * a heading in the note in front, `#` a heading anywhere in the vault (VS
 * Code's workspace symbols, and a note's symbols are its headings), and `:` a
 * line of the note in front. A name with `:line` after it opens that file at
 * the line (decision 179).
 */
import { fuzzyWords } from './fuzzy'
import { closesFence, fenceOpening, type FenceOpening } from '@shared/fences'

export type QuickQuery =
  /** `line` from 1, when a line followed the name. */
  | { kind: 'files'; text: string; line?: number }
  | { kind: 'heading'; text: string }
  | { kind: 'symbol'; text: string }
  /** From 1, as typed; null until a line number has been typed. */
  | { kind: 'line'; line: number | null }

export function parseQuickQuery(raw: string): QuickQuery {
  const query = raw.trim()
  if (query.startsWith('@')) return { kind: 'heading', text: query.slice(1).trim() }
  if (query.startsWith('#')) return { kind: 'symbol', text: query.slice(1).trim() }
  if (query.startsWith(':')) {
    const line = Number(/^:\s*(\d+)/.exec(query)?.[1] ?? 0)
    return { kind: 'line', line: line > 0 ? line : null }
  }
  const named = /^(.*?\S)\s*:\s*(\d+)(?::\d+)?$/.exec(query)
  if (named && Number(named[2]) > 0) return { kind: 'files', text: named[1], line: Number(named[2]) }
  return { kind: 'files', text: query }
}

export interface Heading {
  level: number
  text: string
  /** From 0. */
  line: number
}

const HEADING = /^(#{1,6})\s+(.*\S)\s*$/

export function headingsOf(content: string): Heading[] {
  const found: Heading[] = []
  let fence: FenceOpening | null = null
  content.split('\n').forEach((line, index) => {
    if (fence) {
      if (closesFence(line, fence)) fence = null
      return
    }
    fence = fenceOpening(line)
    const heading = fence ? null : HEADING.exec(line)
    if (heading) found.push({ level: heading[1].length, text: heading[2], line: index })
  })
  return found
}

/** Headings that match, best first, each with the spans to mark; all of them in order with nothing typed. */
export function matchHeadings(headings: Heading[], text: string): (Heading & { ranges: [number, number][] })[] {
  return matchHeadingsScored(headings, text)
    .sort((a, b) => b.score - a.score)
    .map(({ score: _score, ...heading }) => heading)
}

function matchHeadingsScored(headings: Heading[], text: string): (Heading & { ranges: [number, number][]; score: number })[] {
  return headings.flatMap((heading) => {
    const found = fuzzyWords(text, heading.text)
    return found ? [{ ...heading, ranges: found.ranges, score: found.score }] : []
  })
}

export interface NoteHeadings {
  relPath: string
  headings: Heading[]
}

export type VaultHeadingMatch = Heading & { relPath: string; ranges: [number, number][] }

/** Headings across the vault that match, best first. Nothing is listed before a word is typed: a vault has too many. */
export function matchVaultHeadings(notes: NoteHeadings[], text: string, limit: number): VaultHeadingMatch[] {
  if (!text) return []
  return notes
    .flatMap((note) => matchHeadingsScored(note.headings, text).map((heading) => ({ relPath: note.relPath, ...heading })))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ score: _score, ...heading }) => heading)
}
