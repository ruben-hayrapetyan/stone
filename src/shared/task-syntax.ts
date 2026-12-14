/**
 * Stone's inline task syntax.
 *
 * A task is a plain markdown checkbox. Metadata rides along as tokens that stay
 * readable when the file is opened in any other editor:
 *
 *   - [ ] Finish the parser @2026-08-12 14:30 ~2026-08-10 !high +90m #compilers
 *          ^ text            ^ due            ^ scheduled  ^ pri  ^ est ^ tag
 *
 * Obsidian Tasks emoji syntax is also read (📅 ⏳ ⏫ 🔺 🔽 ✅) so existing vaults
 * import cleanly, but Stone always writes the token form.
 */

import { parseNaturalDate, toISODate, type NLDateOptions, type NLSpan } from './nl-date'
import type { Priority, Task, TaskStatus } from './types'
import { inlineCodePattern } from './visible-text'
import { isWhenDone, nextNamedDay, REPEAT_RULE, withoutWhenDone } from './repeat-rules'
import { TAG_NAME } from './note-tags'

export { toISODate }

/**
 * `- [ ] `, `* [x] `, `1. [/] ` — captures indent, marker, status char, rest. The box ends at a space or the line's
 * end, as GitHub and the editor read it: `- [x]done` is a list item (decision 298).
 */
const TASK_LINE_RE = /^(\s*)([-*+]|\d+[.)])\s+\[([ xX/\-])\](?=[ \t]|$)[ \t]?(.*)$/

const DUE_RE = /@(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/
const SCHED_RE = /~(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/
const REL_DUE_RE = /@(today|tomorrow|yesterday)\b/i
const PRIORITY_RE = /!(urgent|high|medium|med|low)\b/i
const TAG_RE = new RegExp(String.raw`(?:^|\s)#(${TAG_NAME})`, 'gu')
const ESTIMATE_RE = /\+(\d+(?:\.\d+)?)(mins?|m|hrs?|h|d)\b/i

/**
 * Repeat rules. `&weekly` is the short form; `&every 3 days` covers the rest.
 * Kept as prose rather than an RRULE because the line has to stay readable in
 * any other editor — the same reason every other token here is plain text.
 */
export const RECUR_RE =
  /&(daily|weekly|fortnightly|monthly|yearly|annually|weekdays|every\s+\d+\s+(?:day|week|month|year)s?|every\s+(?:day|week|month|year))\b/i

// Obsidian Tasks compatibility.
const EMOJI_DUE_RE = /📅\s*(\d{4}-\d{2}-\d{2})/
// `u`: `🛫` is two halves in a string, and without it the class held each half alone (decision 308).
const EMOJI_SCHED_RE = /[⏳🛫]\s*(\d{4}-\d{2}-\d{2})/u
const EMOJI_DONE_RE = /✅\s*(\d{4}-\d{2}-\d{2})/
/**
 * The Obsidian Tasks fields Stone does not use: created and cancelled days, an id, the ids it waits on, and what
 * to do on completion. They stay on the line; read as words, a task list showed "Pay the rent ➕ 2026-12-01"
 * (decision 310).
 */
const UNUSED_FIELDS_RE = /[➕❌]\s*\d{4}-\d{2}-\d{2}|🆔\s*[\w-]+|⛔\s*[\w-]+(?:\s*,\s*[\w-]+)*|🏁\s*(?:delete|keep)\b/gu
// `every 2 weeks` is read whole first; the lazy form alone stopped at `every 2` (decision 221). A rule starts
// with a word, or `🔁` with nothing after it read as a blank rule (decision 222).
// An Obsidian Tasks rule is read whole, days and "when done" included (decision 493).
const EMOJI_RECUR_RE = new RegExp(String.raw`🔁\s*(${REPEAT_RULE}\b|(?:every\s+)?\w[\w ]*?(?=\s|$))`, 'i')
/**
 * Obsidian Tasks' fields as the editor marks them, the text to mark in group 1: a task reads the same in either
 * syntax (decision 305), and the editor marked only Stone's own, so an overdue `📅` date was plain text (third
 * audit, editor 11). Each stands after a space or at the line's start, as Stone's tokens do.
 */
export const TASKS_PLUGIN_FIELDS = {
  due: /(?:^|\s)(📅\s*\d{4}-\d{2}-\d{2})/gu,
  scheduled: /(?:^|\s)([⏳🛫]\s*\d{4}-\d{2}-\d{2})/gu,
  priority: /(?:^|\s)([🔺⏫🔼🔽⏬])(?=\s|$)/gu,
  recur: new RegExp(String.raw`(?:^|\s)(${EMOJI_RECUR_RE.source})`, 'giu')
}

// Obsidian Tasks' lowest, `⏬`, is Stone's low, as Stone has no level below it (decision 309).
export const EMOJI_PRIORITY: Record<string, Priority> = {
  '🔺': 'urgent',
  '⏫': 'high',
  '🔼': 'medium',
  '🔽': 'low',
  '⏬': 'low'
}
const MARK_BY_PRIORITY: Record<Priority, string> = {
  urgent: '🔺',
  high: '⏫',
  medium: '🔼',
  low: '🔽',
  none: ''
}

const STATUS_BY_CHAR: Record<string, TaskStatus> = {
  ' ': 'todo',
  x: 'done',
  X: 'done',
  '/': 'doing',
  '-': 'cancelled'
}

const CHAR_BY_STATUS: Record<TaskStatus, string> = {
  todo: ' ',
  done: 'x',
  doing: '/',
  cancelled: '-'
}

/** A quote's or a callout's `>` marks at a line's start: a task inside one is read past them (decision 491). */
const QUOTE_MARKS = /^(?:[ \t]*>[ \t]?)*/

const quoteMarksOf = (raw: string): string => QUOTE_MARKS.exec(raw)![0]

/** The line with its quote marks set aside, `change` made to the rest, and the marks put back. */
function pastQuote(raw: string, change: (line: string) => string): string {
  const marks = quoteMarksOf(raw)
  return marks + change(raw.slice(marks.length))
}

export function isTaskLine(line: string): boolean {
  return TASK_LINE_RE.test(line.slice(quoteMarksOf(line).length))
}

function resolveRelative(word: string, today = new Date()): string {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const w = word.toLowerCase()
  if (w === 'tomorrow') d.setDate(d.getDate() + 1)
  else if (w === 'yesterday') d.setDate(d.getDate() - 1)
  return toISODate(d)
}

function normalizePriority(word: string): Priority {
  const w = word.toLowerCase()
  if (w === 'med') return 'medium'
  return w as Priority
}

function minutesFrom(value: string, unit: string): number {
  const n = parseFloat(value)
  const u = unit.toLowerCase()
  if (u.startsWith('d')) return Math.round(n * 60 * 24)
  if (u.startsWith('h')) return Math.round(n * 60)
  return Math.round(n)
}

/**
 * Inline code is set aside while a task line is read or changed, so a `#word` or a date in it stays code and a
 * change never lands inside it (decision 220). Each span becomes a stand-in no token pattern takes.
 */
const CODE_PLACE = /\u0000(\d+)\u0000/g

function setCodeAside(text: string, code: string[]): string {
  return text.replace(inlineCodePattern(), (span) => `\u0000${code.push(span) - 1}\u0000`)
}

function outsideCode(raw: string, change: (line: string) => string): string {
  const code: string[] = []
  return change(setCodeAside(raw, code)).replace(CODE_PLACE, (_, index: string) => code[Number(index)])
}

/**
 * Parse one line into a Task. Returns null when the line is not a checkbox.
 * `relPath` and `line` only build the id; parsing itself is position-free.
 */
export function parseTaskLine(
  raw: string,
  relPath: string,
  line: number,
  today = new Date()
): Task | null {
  const m = TASK_LINE_RE.exec(raw.slice(quoteMarksOf(raw).length))
  if (!m) return null

  const [, indent, , statusChar, body] = m
  const code: string[] = []
  let rest = setCodeAside(body, code)
  let due: string | null = null
  let scheduled: string | null = null
  let priority: Priority = 'none'
  let estimate: number | null = null
  const tags: string[] = []

  const dueMatch = DUE_RE.exec(rest)
  if (dueMatch) {
    due = dueMatch[2] ? `${dueMatch[1]}T${dueMatch[2]}` : dueMatch[1]
    rest = rest.replace(dueMatch[0], '')
  } else {
    const rel = REL_DUE_RE.exec(rest)
    if (rel) {
      due = resolveRelative(rel[1], today)
      rest = rest.replace(rel[0], '')
    } else {
      const emoji = EMOJI_DUE_RE.exec(rest)
      if (emoji) {
        due = emoji[1]
        rest = rest.replace(emoji[0], '')
      }
    }
  }

  const schedMatch = SCHED_RE.exec(rest)
  if (schedMatch) {
    scheduled = schedMatch[2] ? `${schedMatch[1]}T${schedMatch[2]}` : schedMatch[1]
    rest = rest.replace(schedMatch[0], '')
  } else {
    const emoji = EMOJI_SCHED_RE.exec(rest)
    if (emoji) {
      scheduled = emoji[1]
      rest = rest.replace(emoji[0], '')
    }
  }

  const priMatch = PRIORITY_RE.exec(rest)
  if (priMatch) {
    priority = normalizePriority(priMatch[1])
    rest = rest.replace(priMatch[0], '')
  } else {
    for (const [glyph, level] of Object.entries(EMOJI_PRIORITY)) {
      if (rest.includes(glyph)) {
        priority = level
        rest = rest.replace(glyph, '')
        break
      }
    }
  }

  const estMatch = ESTIMATE_RE.exec(rest)
  if (estMatch) {
    estimate = minutesFrom(estMatch[1], estMatch[2])
    rest = rest.replace(estMatch[0], '')
  }

  let recurrence: string | null = null
  const recurMatch = RECUR_RE.exec(rest)
  if (recurMatch) {
    recurrence = recurMatch[1].toLowerCase()
    rest = rest.replace(recurMatch[0], '')
  } else {
    const emoji = EMOJI_RECUR_RE.exec(rest)
    if (emoji) {
      recurrence = emoji[1].trim().toLowerCase()
      rest = rest.replace(emoji[0], '')
    }
  }

  const doneStamp = EMOJI_DONE_RE.exec(rest)
  if (doneStamp) rest = rest.replace(doneStamp[0], '')
  rest = rest.replace(UNUSED_FIELDS_RE, ' ')

  TAG_RE.lastIndex = 0
  let tagMatch: RegExpExecArray | null
  while ((tagMatch = TAG_RE.exec(rest)) !== null) tags.push(tagMatch[1])
  rest = rest.replace(TAG_RE, ' ')

  return {
    id: `${relPath}:${line}`,
    relPath,
    line,
    text: rest
      .replace(/\s{2,}/g, ' ')
      .trim()
      .replace(CODE_PLACE, (_, index: string) => code[Number(index)]),
    raw,
    // The line pattern takes only the five characters this table holds.
    status: STATUS_BY_CHAR[statusChar],
    priority,
    due,
    scheduled,
    tags,
    estimate,
    depth: Math.floor(indent.replace(/\t/g, '    ').length / 2),
    recurrence
  }
}

/**
 * Advance a date by a repeat rule. Returns null when the rule is unreadable, so
 * an unrecognised token can never silently reschedule something to the wrong day.
 */
export function nextOccurrence(from: string, rule: string): string | null {
  const iso = from.slice(0, 10)
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return null
  const date = new Date(y, m - 1, d)
  const normalized = withoutWhenDone(rule.trim().toLowerCase())
  const named = nextNamedDay(date, normalized)
  if (named !== undefined) return named && written(named, from)

  const every = /^every\s+(\d+)?\s*(day|week|month|year)s?$/.exec(normalized)
  const unit = every ? every[2] : null
  const count = every ? Number(every[1] ?? 1) : 1
  // A count of none left a copy due the same day, so the task never went away (decision 419).
  if (count === 0) return null

  if (normalized === 'weekdays' || normalized === 'every weekday') {
    // Friday and Saturday both land on the following Monday.
    do {
      date.setDate(date.getDate() + 1)
    } while (date.getDay() === 0 || date.getDay() === 6)
  } else if (normalized === 'daily' || unit === 'day') {
    date.setDate(date.getDate() + count)
  } else if (normalized === 'weekly' || unit === 'week') {
    date.setDate(date.getDate() + 7 * count)
  } else if (normalized === 'fortnightly') {
    date.setDate(date.getDate() + 14)
  } else if (normalized === 'monthly' || unit === 'month') {
    addMonths(date, count)
  } else if (normalized === 'yearly' || normalized === 'annually' || unit === 'year') {
    addMonths(date, 12 * count)
  } else {
    return null
  }

  return written(date, from)
}

/** The next day as a task writes it, at the time `from` holds. */
function written(date: Date, from: string): string | null {
  // Past the year 9999, or past what a Date holds, the copy was written due `NaN-NaN-NaN` (decision 419).
  if (!(date.getFullYear() <= 9999)) return null
  const next = toISODate(date)
  // Preserve a time component so a 09:00 standup stays at 09:00.
  return from.includes('T') ? `${next}T${from.slice(11, 16)}` : next
}

/**
 * Months later, on the same day or the month's last when it is shorter: 31 January goes to 28 February. Date's
 * own arithmetic ran on into March, so a task due at each month's end skipped February (decision 221).
 */
function addMonths(date: Date, months: number): void {
  const day = date.getDate()
  date.setDate(1)
  date.setMonth(date.getMonth() + months)
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  date.setDate(Math.min(day, last))
}

/**
 * Completing a repeating task should leave the next one behind, not just tick
 * this one off. Returns the line to keep and the line to insert above it, or
 * null when the task does not repeat.
 */
export function rollRecurrence(
  raw: string,
  today = toISODate(new Date())
): { completed: string; next: string } | null {
  const task = parseTaskLine(raw, '', 0)
  if (!task?.recurrence) return null
  const anchor = task.due ?? task.scheduled
  if (!anchor) return null
  // "When done" counts from the day the task is ticked, at the time it was due (decision 493).
  const next = nextOccurrence(isWhenDone(task.recurrence) ? today + anchor.slice(10) : anchor, task.recurrence)
  if (!next) return null

  const completed = setStatusOnLine(raw, 'done')
  const fresh = setStatusOnLine(raw, 'todo')
  if (!task.due) return { completed, next: setScheduledOnLine(fresh, next) }
  // The scheduled day keeps its distance from the due day, as Obsidian Tasks moves them; left where it was, the
  // next one was due in February and scheduled for December (decision 306).
  const scheduled = task.scheduled ? setScheduledOnLine(fresh, movedAlong(task.scheduled, task.due, next)) : fresh
  return { completed, next: setDueOnLine(scheduled, next) }
}

/**
 * The lines a task becomes when given a status: a repeating task made done leaves the next one above it, wherever it
 * is ticked. The note's box and Mod+Enter set the status alone, and ended the series (decision 494).
 */
export function linesWithStatus(raw: string, status: TaskStatus, today = toISODate(new Date())): string[] {
  const rolled = status === 'done' ? rollRecurrence(raw, today) : null
  if (rolled) return [withDoneDay(rolled.next, 'todo', today), withDoneDay(rolled.completed, 'done', today)]
  return [withDoneDay(setStatusOnLine(raw, status), status, today)]
}

const DONE_DAY_RE = /[ \t]*✅[ \t]*\d{4}-\d{2}-\d{2}/gu
const ENDING_BLOCK_ID_RE = /[ \t]+\^[A-Za-z0-9-]+[ \t]*$/

/**
 * A task's line with the day it was done, `✅ 2026-12-14`, when it is done, and without one when it is not, as
 * Obsidian Tasks writes it: Stone read the day but never wrote it, and a task unticked kept its old one (decision
 * 604). The day goes at the end, before a block id, which has to stay last; one written already is kept.
 */
function withDoneDay(line: string, status: TaskStatus, today: string): string {
  if (!isTaskLine(line)) return line
  if (status !== 'done') return line.replace(DONE_DAY_RE, '')
  if (EMOJI_DONE_RE.test(line)) return line
  const end = line.trimEnd()
  const blockId = ENDING_BLOCK_ID_RE.exec(end)
  const at = blockId ? blockId.index : end.length
  return `${end.slice(0, at)} ✅ ${today}${end.slice(at)}`
}

const DAY_MS = 86_400_000
const dayNumber = (iso: string): number => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / DAY_MS

/**
 * `date` moved by as many days as `from` to `to`, keeping its time. Counted in whole days, so a change of clocks
 * between them puts it no hour off.
 */
function movedAlong(date: string, from: string, to: string): string {
  const day = new Date((dayNumber(date) + dayNumber(to) - dayNumber(from)) * DAY_MS).toISOString().slice(0, 10)
  return day + date.slice(10)
}

/** Rewrite the checkbox character on a task line, leaving the rest untouched. */
export function setStatusOnLine(raw: string, status: TaskStatus): string {
  return pastQuote(raw, (line) => {
    const m = TASK_LINE_RE.exec(line)
    if (!m) return line
    const [, indent, marker, , body] = m
    return `${indent}${marker} [${CHAR_BY_STATUS[status]}] ${body}`
  })
}

export function cycleStatus(status: TaskStatus): TaskStatus {
  switch (status) {
    case 'todo':
      return 'doing'
    case 'doing':
      return 'done'
    case 'done':
      return 'todo'
    case 'cancelled':
      return 'todo'
  }
}

/**
 * The status a click on a task's box gives: a done task, and a cancelled one, go back to to do, as Obsidian and
 * Obsidian Tasks toggle them, and any other is done; with ⌥ the click steps through the cycle. A cancelled task
 * clicked was marked done (third audit, editor 18).
 */
export function clickedStatus(status: TaskStatus, cycle: boolean): TaskStatus {
  if (cycle) return cycleStatus(status)
  return status === 'done' || status === 'cancelled' ? 'todo' : 'done'
}

/**
 * Set or clear the due token on a line. Passing null removes it.
 * An existing token is replaced where it sits so word order is preserved.
 */
export function setDueOnLine(raw: string, due: string | null): string {
  return pastQuote(raw, (task) => outsideCode(task, (line) => dueOnLine(line, due)))
}

function dueOnLine(raw: string, due: string | null): string {
  const m = TASK_LINE_RE.exec(raw)
  if (!m) return raw

  const emoji = EMOJI_DUE_RE.exec(raw)
  const token = dateToken(due, '@', emoji && !DUE_RE.test(raw) && !REL_DUE_RE.test(raw) ? '📅' : null)
  const existing = DUE_RE.exec(raw) ?? REL_DUE_RE.exec(raw) ?? emoji

  if (existing) {
    const replaced = raw.replace(existing[0], token)
    return replaced.replace(/[ \t]{2,}/g, ' ').trimEnd()
  }
  if (!due) return raw
  return `${raw.trimEnd()} ${token}`
}

/**
 * A date in the syntax the line already uses: an Obsidian Tasks line keeps its `📅` or `⏳`, which Obsidian Tasks
 * reads and Stone's `@` is not (decision 305). That syntax holds no time, so a time is written Stone's way.
 */
function dateToken(date: string | null, mark: '@' | '~', emoji: string | null): string {
  if (!date) return ''
  return emoji && !date.includes('T') ? `${emoji} ${date}` : `${mark}${date.replace('T', ' ')}`
}

/** Set or clear the `~scheduled` token, mirroring setDueOnLine. */
export function setScheduledOnLine(raw: string, scheduled: string | null): string {
  return pastQuote(raw, (task) => outsideCode(task, (line) => scheduledOnLine(line, scheduled)))
}

function scheduledOnLine(raw: string, scheduled: string | null): string {
  if (!TASK_LINE_RE.test(raw)) return raw
  const emoji = EMOJI_SCHED_RE.exec(raw)
  const token = dateToken(scheduled, '~', emoji && !SCHED_RE.test(raw) ? [...emoji[0]][0] : null)
  const existing = SCHED_RE.exec(raw) ?? emoji
  if (existing) {
    return raw.replace(existing[0], token).replace(/[ \t]{2,}/g, ' ').trimEnd()
  }
  if (!scheduled) return raw
  return `${raw.trimEnd()} ${token}`
}

export function setPriorityOnLine(raw: string, priority: Priority): string {
  return pastQuote(raw, (task) => outsideCode(task, (line) => priorityOnLine(line, priority)))
}

function priorityOnLine(raw: string, priority: Priority): string {
  if (!TASK_LINE_RE.test(raw)) return raw
  const word = PRIORITY_RE.exec(raw)?.[0]
  // An Obsidian Tasks mark is replaced by its level's mark. `!low` beside it left the old mark for the plugin to
  // read, and clearing the level left it in place (decision 309).
  const mark = word ? undefined : Object.keys(EMOJI_PRIORITY).find((glyph) => raw.includes(glyph))
  const token = priority === 'none' ? '' : mark ? MARK_BY_PRIORITY[priority] : `!${priority}`
  const existing = word ?? mark
  if (existing) {
    return raw.replace(existing, token).replace(/[ \t]{2,}/g, ' ').trimEnd()
  }
  if (!token) return raw
  return `${raw.trimEnd()} ${token}`
}

/** Build a fresh task line from parts. Used by quick-add. */
export function buildTaskLine(input: {
  text: string
  due?: string | null
  scheduled?: string | null
  priority?: Priority
  tags?: string[]
  estimate?: number | null
  recurrence?: string | null
}): string {
  const parts = [`- [ ] ${input.text.trim()}`]
  if (input.due) parts.push(`@${input.due.replace('T', ' ')}`)
  if (input.scheduled) parts.push(`~${input.scheduled.replace('T', ' ')}`)
  if (input.priority && input.priority !== 'none') parts.push(`!${input.priority}`)
  if (input.estimate) {
    parts.push(input.estimate % 60 === 0 ? `+${input.estimate / 60}h` : `+${input.estimate}m`)
  }
  if (input.recurrence) parts.push(`&${input.recurrence}`)
  for (const tag of input.tags ?? []) parts.push(`#${tag}`)
  return parts.join(' ')
}

export interface QuickAddResult {
  text: string
  due: string | null
  scheduled: string | null
  priority: Priority
  tags: string[]
  estimate: number | null
  recurrence: string | null
  /** Where the natural-language phrases sat in the input, for highlighting. */
  spans: NLSpan[]
}

/**
 * Pull structured fields out of free text typed into quick-add, so
 * "read ch. 4 tomorrow at 6 !high #os" becomes a task with a real due date.
 *
 * Natural language runs first and hands the leftovers to the token parser, so
 * both notations work in one line. Tokens win where they overlap: they were
 * typed deliberately, whereas a phrase is only ever an inference.
 */
export function parseQuickAdd(
  input: string,
  today = new Date(),
  options: NLDateOptions = {}
): QuickAddResult {
  // A task is one line. A clipped selection's line breaks left its tokens unread, and its other lines fell out of
  // the list as loose text (decision 351).
  const line = input.replace(/\s*[\r\n\u2028\u2029]\s*/g, ' ')
  const nl = parseNaturalDate(line, { now: today, ...options })
  // One line after `- [ ] ` is always a task line, so there is always a task to read.
  const base = parseTaskLine(`- [ ] ${nl.text}`, '', 0, today)!

  let due = base.due ?? (nl.date && nl.time ? `${nl.date}T${nl.time}` : nl.date)
  // "@2026-08-12 at 4pm" — an explicit day with the time only spelt out.
  if (due && !due.includes('T') && nl.time) due = `${due}T${nl.time}`

  return {
    text: base.text,
    due,
    scheduled: base.scheduled,
    priority: base.priority,
    tags: base.tags,
    estimate: base.estimate,
    recurrence: base.recurrence ?? nl.recurrence,
    spans: nl.spans
  }
}

export const PRIORITY_ORDER: Record<Priority, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
  none: 4
}

/** Sort by priority, then soonest due, then original order. */
export function compareTasks(a: Task, b: Task): number {
  const p = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]
  if (p !== 0) return p
  if (a.due && b.due) return a.due.localeCompare(b.due)
  if (a.due) return -1
  if (b.due) return 1
  return a.line - b.line
}

/** `YYYY-MM-DD` for a due value that may carry a time component. */
export function dueDay(value: string | null): string | null {
  return value ? value.slice(0, 10) : null
}

/**
 * Whether a task's day has passed while it is still to do, `today` as `YYYY-MM-DD`. A cancelled task was shown late
 * in red, as any not done (decision 427).
 */
export function isOverdue(task: Pick<Task, 'status' | 'due'>, today: string): boolean {
  const due = dueDay(task.due)
  return Boolean(due && due < today && (task.status === 'todo' || task.status === 'doing'))
}
