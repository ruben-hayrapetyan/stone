/**
 * What quick open was asked for. As in VS Code: plain text finds a file, `@`
 * a heading in the note in front, `#` a heading anywhere in the vault (VS
 * Code's workspace symbols, and a note's symbols are its headings), and `:` a
 * line of the note in front. A name with `:line` after it opens that file at
 * the line (decision 179).
 */
import { fuzzyWords } from './fuzzy'
import { blankHtmlComments, frontmatterLines, proseLines, withoutAsides } from '@shared/visible-text'
import { setextAsAtx } from '@shared/setext'
import { headingWords } from '@shared/without-formatting'
import { headingText } from '@shared/sections'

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

const HEADING = /^ {0,3}(#{1,6})\s+(.*\S)\s*$/

/**
 * A note's headings as the index lists them, for the Outline and "go to heading": not in the frontmatter, a code
 * block or a `%%` comment, with their asides cut, and only with words. They had skipped code alone, so a heading
 * parked in a comment, or a YAML comment, was listed in the open note's Outline and not once it closed
 * (decision 247).
 */
export function headingsOf(content: string): Heading[] {
  // A heading in an HTML comment is no heading (decision 486).
  const lines = blankHtmlComments(content.split('\n'))
  const firstBodyLine = frontmatterLines(content)
  const prose = proseLines(lines)
  // A setext heading is listed as a `#` one is (decision 490).
  return setextAsAtx(lines).flatMap((line, index) => {
    const heading = index >= firstBodyLine && prose[index] ? HEADING.exec(withoutAsides(line)) : null
    const text = heading ? headingText(heading[2]) : ''
    return heading && text ? [{ level: heading[1].length, text, line: index }] : []
  })
}

/** Headings that match, best first, each with the spans to mark; all of them in order with nothing typed. */
export function matchHeadings(headings: Heading[], text: string): (Heading & { ranges: [number, number][] })[] {
  return matchHeadingsScored(headings, text)
    .sort((a, b) => b.score - a.score)
    .map(({ score: _score, ...heading }) => heading)
}

/**
 * Headings named by the words the note shows for them, for the Outline and the palette: marks, link markup and a
 * trailing block id off. They listed the markdown, so "## **Bold** part" showed its stars and a link its brackets
 * (decision 258). Links still compare with the raw text, which the index keeps.
 */
export function shownHeadings<T extends Heading>(headings: T[]): T[] {
  return headings.map((heading) => ({ ...heading, text: headingWords(heading.text) }))
}

function matchHeadingsScored(headings: Heading[], text: string): (Heading & { ranges: [number, number][]; score: number })[] {
  return shownHeadings(headings).flatMap((heading) => {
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
