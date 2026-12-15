import { embedKind } from './attachments'
import { buildLinkIndex, resolveName, type Nameable } from './link-index'
import { blankHtmlComments, proseLines, visibleText, withoutAsides } from './visible-text'
import { parseQuery } from './query'
import { headingIndex, headingText, linkTarget, splitTarget, type Target } from './sections'
import { decodePath, LINK_INSIDE, linkDestination, markdownLinkGoal } from './markdown-link'
import { setextAsAtx } from './setext'
import type { LspDiagnostic } from './lsp-docs'
import { closesFence, fenceBodyLines, fenceOpening, type FenceOpening } from './fences'

/**
 * What is wrong in a note, as VS Code's Problems panel lists it for code: a
 * link to a heading or block that is not there, frontmatter that does not
 * parse or that YAML quietly turns into something else, a task date that is
 * not on the calendar, and a query block that cannot be read. A link to a note
 * that does not exist yet is only information, since following it is how a
 * note gets written.
 */

export type ProblemSeverity = 'error' | 'warning' | 'info'

export type ProblemCode =
  | 'missing-note'
  | 'missing-heading'
  | 'missing-block'
  | 'frontmatter'
  | 'unquoted-time'
  | 'bad-date'
  | 'query'
  /** Said by a code block's language server (decision 158). */
  | 'server'

export interface Problem {
  /** From 0. */
  line: number
  /** Columns on that line, `to` exclusive. */
  from: number
  to: number
  severity: ProblemSeverity
  code: ProblemCode
  message: string
}

export interface ProblemLookup {
  /** The headings and block ids of the note a link names, or null when there is none. */
  note(name: string): { headings: string[]; blocks: string[] } | null
  /** Whether a saved view has this name or id. */
  view(name: string): boolean
  /** Whether a vault path, `.md` and all, is a note, as following a markdown link asks (decision 488). */
  isNote(relPath: string): boolean
}

const COMMENT_FENCE = /^\s*%%\s*$/
const WIKILINK = /(!?)\[\[([^\]]*)\]\]/g
/** A markdown link, not a picture; its destination may hold balanced brackets (decision 199). */
const MARKDOWN_LINK = new RegExp(String.raw`(?<!!)\[[^\]]*\]\((${LINK_INSIDE})\)`, 'g')
const HEADING = /^ {0,3}(#{1,6})\s+(.*)$/
const BLOCK_ID = /\s\^([A-Za-z0-9-]+)\s*$/
/** A task line, in a quote or a callout too (decision 491). */
const TASK = /^(?:[ \t]*>[ \t]?)*\s*([-*+]|\d+[.)])\s+\[[ xX/-]\](?=[ \t]|$)/
const QUERY_FENCES = new Set(['query', 'stone'])

const RANK: Record<ProblemSeverity, number> = { error: 0, warning: 1, info: 2 }

/** Worst first, then in reading order. */
export function compareProblems(a: Problem, b: Problem): number {
  return RANK[a.severity] - RANK[b.severity] || a.line - b.line || a.from - b.from
}

export function countBySeverity(problems: Problem[]): Record<ProblemSeverity, number> {
  const counts = { error: 0, warning: 0, info: 0 }
  for (const p of problems) counts[p.severity]++
  return counts
}

/** The line that closes frontmatter opened on the first line, or -1 when there is none. */
function frontmatterEnd(lines: string[]): number {
  if (lines[0]?.trimEnd() !== '---') return -1
  for (let i = 1; i < lines.length; i++) if (lines[i].trimEnd() === '---') return i
  return -1
}

/**
 * The line a frontmatter parse error is shown on. YAML often notices a fault
 * only further on, even after the block ends, so it is kept within the block;
 * the Problems and Properties panels both name this line (decision 125).
 */
export function frontmatterFaultLine(content: string, fault: { line: number }): number {
  return faultLineIn(content.split('\n'), fault)
}

function faultLineIn(lines: string[], fault: { line: number }): number {
  const fmEnd = frontmatterEnd(lines)
  return fmEnd > 0 && fault.line > 0 ? Math.min(fault.line, fmEnd - 1) : 0
}

/** `notePath` is where the note is in the vault, as a markdown link's path is read from its folder (decision 488). */
export function noteProblems(
  content: string,
  lookup: ProblemLookup,
  frontmatterError: { message: string; line: number } | null = null,
  notePath = ''
): Problem[] {
  // An HTML comment is an aside, read as blank at the same columns (decision 486).
  const lines = blankHtmlComments(content.split('\n'))
  const problems: Problem[] = []
  const add = (line: number, from: number, to: number, severity: ProblemSeverity, code: ProblemCode, message: string): void => {
    problems.push({ line, from, to, severity, code, message })
  }

  const fmEnd = frontmatterEnd(lines)
  if (frontmatterError) {
    const at = faultLineIn(lines, frontmatterError)
    add(at, 0, lines[at].length, 'error', 'frontmatter', `The frontmatter does not parse: ${frontmatterError.message}`)
  }
  for (let i = 1; i < fmEnd; i++) unquotedTime(lines[i], i, add)

  const own = ownAnchors(lines, fmEnd)
  let fence: { line: number; query: boolean; opening: FenceOpening } | null = null
  let queryLines: number[] = []
  let inComment = false
  for (let i = fmEnd + 1; i < lines.length; i++) {
    const text = lines[i]
    if (fence) {
      if (!closesFence(text, fence.opening)) queryLines.push(i)
      else {
        if (fence.query) queryProblems(lines, fence.line, queryLines, lookup, add)
        fence = null
      }
      continue
    }
    const opening = inComment ? null : fenceOpening(text)
    if (opening) {
      fence = { line: i, query: QUERY_FENCES.has(opening.info.split(/\s/)[0].toLowerCase()), opening }
      queryLines = []
      continue
    }
    if (COMMENT_FENCE.test(text)) {
      inComment = !inComment
      continue
    }
    if (inComment) continue
    const visible = visibleText(text)
    const check = { line: i, own, lookup, add }
    linkProblems(visible, check)
    markdownLinkProblems(visible, notePath, check)
    if (TASK.test(visible)) dateProblems(visible, i, add)
  }
  if (fence?.query) queryProblems(lines, fence.line, queryLines, lookup, add)

  return problems.sort((a, b) => a.line - b.line || a.from - b.from)
}

type Add = (line: number, from: number, to: number, severity: ProblemSeverity, code: ProblemCode, message: string) => void

/**
 * The note's own headings and block ids, for `[[#Heading]]` and `[[^block]]`, read as the index reads them for a
 * link from another note: not in a code block or a `%%` comment, asides cut. Code alone was skipped, so
 * `[[#Goals]]` was marked for "## Goals %%v2%%" and a heading parked in a comment still answered (decision 252).
 */
function ownAnchors(lines: string[], fmEnd: number): { headings: string[]; blocks: string[] } {
  const body = lines.slice(fmEnd + 1)
  const prose = proseLines(body)
  // A setext heading answers a link as a `#` one does (decision 490).
  const headingLines = setextAsAtx(body)
  const headings: string[] = []
  const blocks: string[] = []
  body.forEach((line, i) => {
    if (!prose[i]) return
    const text = withoutAsides(line)
    const heading = HEADING.exec(withoutAsides(headingLines[i]))
    if (heading) headings.push(headingText(heading[2]))
    const block = BLOCK_ID.exec(text)
    if (block) blocks.push(block[1])
  })
  return { headings, blocks }
}

type Span = { from: number; to: number }

/** A line's links are checked against the note's own anchors and the vault's notes. */
interface LinkCheck {
  line: number
  own: { headings: string[]; blocks: string[] }
  lookup: ProblemLookup
  add: Add
}

function linkProblems(visible: string, check: LinkCheck): void {
  WIKILINK.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = WIKILINK.exec(visible)) !== null) {
    const raw = linkTarget(match[2])
    const target = splitTarget(raw)
    if (!raw.trim() || embedKind(target.name || 'x') !== 'note') continue
    const start = match.index + match[1].length + 2
    const whole = { from: match.index, to: match.index + match[0].length }
    targetProblems(target, whole, { from: start + raw.search(/[#^]/), to: start + raw.length }, check)
  }
}

/**
 * A markdown link to a note, read as following it reads it: its path from the note's folder, then by name, and its
 * fragment unescaped (decision 488). A link to a file or an address is not checked, as a wikilink to a file is not.
 */
function markdownLinkProblems(visible: string, notePath: string, check: LinkCheck): void {
  for (const match of visible.matchAll(MARKDOWN_LINK)) {
    const inside = match[1]
    const { href } = linkDestination(inside)
    const goal = markdownLinkGoal(href, notePath, (relPath) => check.lookup.isNote(relPath))
    if (goal?.kind !== 'note') continue
    const hash = href.indexOf('#')
    // A link to its own note's heading, `[t](#Top)`, is checked against the note as it is now, as `[[#Top]]` is.
    const self = hash !== -1 && href.slice(0, hash).trim() === ''
    const target = splitTarget(self ? `#${decodePath(href.slice(hash + 1))}` : goal.target)
    const at = match.index! + match[0].length - 1 - inside.length + inside.indexOf(href)
    const whole = { from: match.index!, to: match.index! + match[0].length }
    targetProblems(target, whole, { from: at + hash, to: at + href.length }, check)
  }
}

/** What a link's target lacks: its note, marked over the whole link, or its heading or block, at its fragment. */
function targetProblems(target: Target, whole: Span, fragment: Span, { line, own, lookup, add }: LinkCheck): void {
  const self = target.name === ''
  const note = self ? own : lookup.note(target.name)
  if (!note) {
    const message = `No note named "${target.name}" yet. Following the link creates it.`
    add(line, whole.from, whole.to, 'info', 'missing-note', message)
    return
  }
  const whose = self ? 'This note has' : `"${target.name}" has`
  if (target.block !== null) {
    if (!note.blocks.includes(target.block)) {
      add(line, fragment.from, fragment.to, 'warning', 'missing-block', `${whose} no block ^${target.block}.`)
    }
  } else if (target.heading !== null) {
    const wanted = target.heading.split('#').pop() as string
    if (headingIndex(note.headings, wanted) === -1) {
      add(line, fragment.from, fragment.to, 'warning', 'missing-heading', `${whose} no heading "${wanted.trim()}".`)
    }
  }
}

/** YAML 1.1 reads `17:00` as base-60 minutes; minutes and seconds must be under 60 for that. */
const SEXAGESIMAL = /^\d+(?::[0-5]?\d)+$/
const FRONTMATTER_VALUE = /^(\s*(?:[\w-]+:|-)\s+)([^\s#"']+)\s*(?:#.*)?$/

function unquotedTime(text: string, line: number, add: Add): void {
  const match = FRONTMATTER_VALUE.exec(text)
  if (!match || !SEXAGESIMAL.test(match[2])) return
  const value = match[2]
  const number = value.split(':').reduce((sum, part) => sum * 60 + Number(part), 0)
  const from = match[1].length
  add(line, from, from + value.length, 'warning', 'unquoted-time', `${value} is read as the number ${number}. Write "${value}" to keep it a time.`)
}

const TASK_DATES: { re: RegExp; what: string }[] = [
  { re: /@(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/g, what: 'due date' },
  { re: /~(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/g, what: 'scheduled date' },
  { re: /📅\s*(\d{4}-\d{2}-\d{2})()/gu, what: 'due date' },
  { re: /[⏳🛫]\s*(\d{4}-\d{2}-\d{2})()/gu, what: 'scheduled date' },
  { re: /✅\s*(\d{4}-\d{2}-\d{2})()/gu, what: 'done date' }
]

function realDate(date: string): boolean {
  const [y, m, d] = date.split('-').map(Number)
  const day = new Date(Date.UTC(y, m - 1, d))
  return day.getUTCFullYear() === y && day.getUTCMonth() === m - 1 && day.getUTCDate() === d
}

const realTime = (time: string): boolean => Number(time.slice(0, 2)) < 24 && Number(time.slice(3)) < 60

function dateProblems(visible: string, line: number, add: Add): void {
  for (const { re, what } of TASK_DATES) {
    re.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = re.exec(visible)) !== null) {
      const [whole, date, time] = match
      const dateFrom = match.index + whole.indexOf(date)
      if (!realDate(date)) {
        add(line, dateFrom, dateFrom + date.length, 'warning', 'bad-date', `${date} is not a date, so the task has no ${what}.`)
      } else if (time && !realTime(time)) {
        const timeFrom = match.index + whole.length - time.length
        add(line, timeFrom, timeFrom + time.length, 'warning', 'bad-date', `${time} is not a time, so the task has no ${what}.`)
      }
    }
  }
}

/**
 * Each line of a query block is read on its own, so a warning lands on the
 * line it is about; what only the whole block can say goes on its fence.
 */
function queryProblems(lines: string[], fenceLine: number, body: number[], lookup: ProblemLookup, add: Add): void {
  const placed = new Set<string>()
  // A query in a callout is read without its quote marks (decision 664).
  const texts = fenceBodyLines(lines[fenceLine], body.map((i) => lines[i]))
  for (const [at, i] of body.entries()) {
    const text = texts[at]
    const alone = parseQuery(text)
    for (const warning of alone.warnings) {
      placed.add(warning)
      add(i, 0, lines[i].length, 'warning', 'query', warning)
    }
    if (alone.viewRef && !lookup.view(alone.viewRef)) {
      add(i, 0, lines[i].length, 'error', 'query', `There is no saved view named "${alone.viewRef}".`)
    }
  }
  const whole = parseQuery(texts.join('\n'))
  for (const warning of whole.warnings) {
    if (!placed.has(warning)) add(fenceLine, 0, lines[fenceLine].length, 'warning', 'query', warning)
  }
}

export interface NoteProblems {
  relPath: string
  problems: Problem[]
}

/** The next problem after the caret (or before it, going back), wrapping round the note as VS Code's F8 does. */
export function nextProblem(problems: Problem[], caret: { line: number; column: number }, direction: 1 | -1): Problem | null {
  if (problems.length === 0) return null
  const ordered = [...problems].sort((a, b) => a.line - b.line || a.from - b.from)
  const after = (p: Problem): boolean => p.line > caret.line || (p.line === caret.line && p.from > caret.column)
  const before = (p: Problem): boolean => p.line < caret.line || (p.line === caret.line && p.from < caret.column)
  if (direction === 1) return ordered.find(after) ?? ordered[0]
  return [...ordered].reverse().find(before) ?? ordered[ordered.length - 1]
}

/**
 * The index reads a note when it is saved; an open editor knows sooner. What
 * the editor sees replaces the index's list for that note.
 */
/**
 * A language server's problems as the note's own, for the Problems panel, its counts and F8 (decision 158). A
 * problem runs on one line here; one a server marks across lines is taken to its first line's end.
 */
export function serverProblems(items: LspDiagnostic[]): Problem[] {
  return items.map((item) => ({
    line: item.line,
    from: item.from,
    to: item.toLine === item.line ? item.to : Number.MAX_SAFE_INTEGER,
    severity: item.severity,
    code: 'server',
    message: item.message
  }))
}

export function mergeNoteProblems(
  indexed: NoteProblems[],
  live: Map<string, Problem[]>,
  server: Map<string, Problem[]> = new Map()
): NoteProblems[] {
  const byPath = new Map(indexed.map((note) => [note.relPath, note.problems]))
  for (const [relPath, problems] of live) byPath.set(relPath, problems)
  for (const [relPath, problems] of server) byPath.set(relPath, [...(byPath.get(relPath) ?? []), ...problems])
  return [...byPath]
    .filter(([, problems]) => problems.length > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([relPath, problems]) => ({ relPath, problems: [...problems].sort(compareProblems) }))
}

export interface Anchored extends Nameable {
  headings: { text: string }[]
  blocks: { id: string }[]
}

/** Links answered from the vault's notes, and query blocks from its saved views (by name or id). */
export function problemLookup(notes: Iterable<Anchored>, savedViews: string[]): ProblemLookup {
  const all = [...notes]
  const index = buildLinkIndex(all)
  const byPath = new Map(all.map((note) => [note.relPath, note]))
  const paths = new Set(all.map((note) => note.relPath.toLowerCase()))
  const views = new Set(savedViews.map((name) => name.toLowerCase()))
  return {
    note: (name) => {
      const relPath = resolveName(index, name)
      const note = relPath ? byPath.get(relPath) : undefined
      return note ? { headings: note.headings.map((h) => h.text), blocks: note.blocks.map((b) => b.id) } : null
    },
    view: (name) => views.has(name.toLowerCase()),
    isNote: (relPath) => paths.has(relPath.toLowerCase())
  }
}

/** Each severity's name, one and many, as the panel and the status bar count them. */
export const SEVERITY_NAMES: Record<ProblemSeverity, [string, string]> = {
  error: ['error', 'errors'],
  warning: ['warning', 'warnings'],
  info: ['note', 'notes']
}

/** "1 error, 3 warnings", for the severities asked for, in that order. */
export function problemCountLabel(counts: Record<ProblemSeverity, number>, severities: ProblemSeverity[]): string {
  return severities.map((s) => `${counts[s]} ${SEVERITY_NAMES[s][counts[s] === 1 ? 0 : 1]}`).join(', ')
}
