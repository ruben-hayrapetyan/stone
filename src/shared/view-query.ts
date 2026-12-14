/**
 * Running a saved view against the vault.
 *
 * Lifted out of the database screen so an embedded query in a note can produce
 * exactly the same rows as the view it names. Two implementations of "what does
 * this filter mean" would drift within a week, and the drift would show up as a
 * note and a view disagreeing about the same question.
 */

import type { NoteMeta, PropertyType, SavedView, ViewFilter, ViewSort } from './types'
import { compareProperty, formatProperty, relationTargets, valueToStrings } from './properties'
import { toISODate } from './nl-date'
import { ownEntry } from './own-entry'
import { setProperty } from './frontmatter'

/** Columns every note has, alongside whatever frontmatter provides. */
export const BUILT_IN = ['title', 'folder', 'tag', 'edited', 'tasks']

export function builtInValue(note: NoteMeta, key: string): unknown {
  switch (key) {
    case 'title':
      return note.title
    case 'folder':
      return note.relPath.includes('/') ? note.relPath.slice(0, note.relPath.lastIndexOf('/')) : ''
    case 'tag':
      return note.tags
    case 'edited':
      // The day on the clock where Stone runs; taken in UTC, an evening's edit in New York was tomorrow's (decision 193).
      return toISODate(new Date(note.mtime))
    case 'tasks':
      return note.taskCount === 0 ? '' : `${note.doneCount}/${note.taskCount}`
    default:
      return ownEntry(note.frontmatter, key)
  }
}

/**
 * A checkbox as its cell shows it, Yes or No, and a relation by the notes it names, beside what the file holds: only
 * `done is true` and `owner is [[Anna]]` matched, while the table showed "Yes" and "Anna" (third audit, canvas-views
 * 16). What the file holds still matches, so a view saved before keeps its rows.
 */
function shownToo(value: unknown, type: PropertyType): string[] {
  if (type === 'checkbox' && typeof value === 'boolean') return [formatProperty(value, type)]
  return type === 'relation' ? relationTargets(value) : []
}

export function matches(note: NoteMeta, filter: ViewFilter, type: PropertyType = 'text'): boolean {
  // Read as the cells show them: an unquoted frontmatter date is a Date, and String() made it "thu jan 15 2026 …",
  // which no typed day was ever equal to or after (decision 225). Blank items are left out.
  const value = builtInValue(note, filter.property)
  const values = valueToStrings(value)
  const read = [...values, ...shownToo(value, type)]
  const haystack = read.join(' ').toLowerCase()
  // A tag is typed as a note writes it, `#work`, which search's `tag:#work` takes as the tag (decision 420).
  const typed = filter.property === 'tag' ? filter.value.trim().replace(/^#/, '') : filter.value
  const needle = typed.trim().toLowerCase()

  switch (filter.op) {
    case 'empty':
      return values.length === 0
    case 'not-empty':
      return values.length > 0
    case 'is':
      return read.some((v) => v.toLowerCase() === needle)
    case 'is-not':
      return !read.some((v) => v.toLowerCase() === needle)
    case 'contains':
      return haystack.includes(needle)
    case 'not-contains':
      return !haystack.includes(needle)
    case 'before':
      return haystack !== '' && order(haystack, needle) < 0
    case 'after':
      return haystack !== '' && order(haystack, needle) > 0
    default:
      return true
  }
}

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/

/**
 * Two numbers by their size, anything else as text, which puts days in order. Compared as text, a price of 10 was
 * before 9 and 99 after 100 (decision 314).
 */
function order(value: string, typed: string): number {
  if (NUMBER.test(value) && NUMBER.test(typed)) return Number(value) - Number(typed)
  return value < typed ? -1 : value > typed ? 1 : 0
}

export function applySorts(
  notes: NoteMeta[],
  sorts: ViewSort[],
  typeOf: (k: string) => PropertyType
): NoteMeta[] {
  if (sorts.length === 0) return notes
  return [...notes].sort((a, b) => {
    for (const sort of sorts) {
      // By the moment, not the day the column shows: one day's notes kept the vault's order (decision 421).
      const result =
        sort.property === 'edited'
          ? a.mtime - b.mtime
          : compareProperty(builtInValue(a, sort.property), builtInValue(b, sort.property), typeOf(sort.property))
      if (result !== 0) return sort.direction === 'asc' ? result : -result
    }
    return 0
  })
}

/** A board's columns: the rows by each value of `groupBy`, a row in every column a list puts it in. */
// A day, as a property holds one: alone, before a time, or at the start of a range (decision 502).
const DAY_START = /^(\d{4})-(\d{2})-(\d{2})(?![\d])/

/**
 * The day a view's timeline places a note on, by the property `by` names: `date`, the default, is the note's date by
 * `date:` or its name, as the timeline always read; any other is its value's day, `edited` the day it was last
 * changed. Null for none, or for a day that does not exist. Every note not by `date:` went under "No date", so a view
 * of projects with `due:` days showed them all there (decision 509).
 */
export function timelineDay(note: NoteMeta, by = 'date'): string | null {
  if (by === 'date') return note.date
  const written = DAY_START.exec(valueToStrings(builtInValue(note, by))[0] ?? '')
  if (!written) return null
  const [year, month, day] = written.slice(1).map(Number)
  const date = new Date(year, month - 1, day)
  return date.getMonth() === month - 1 && date.getDate() === day ? written[0] : null
}

/** A timeline's days, the latest first, each with its notes in the view's order, and the notes with no day. */
export function timelineGroups(
  rows: NoteMeta[],
  by = 'date'
): { days: [string, NoteMeta[]][]; undated: NoteMeta[] } {
  const byDay = new Map<string, NoteMeta[]>()
  const undated: NoteMeta[] = []
  for (const note of rows) {
    const day = timelineDay(note, by)
    if (day) byDay.set(day, [...(byDay.get(day) ?? []), note])
    else undated.push(note)
  }
  return { days: [...byDay].sort(([a], [b]) => (a < b ? 1 : -1)), undated }
}

export function groupRows(
  rows: NoteMeta[],
  groupBy: string | null,
  options: string[] = [],
  type: PropertyType = 'text'
): { key: string; notes: NoteMeta[] }[] {
  if (!groupBy) return [{ key: '', notes: rows }]
  const map = new Map<string, NoteMeta[]>()
  for (const note of rows) {
    // As the cells show them: String() named a date's column "Thu Jan 15 2026 …" and a mapping's "[object Object]"
    // (decision 422).
    const keys = valueToStrings(builtInValue(note, groupBy))
    for (const key of keys.length > 0 ? keys : ['']) map.set(key, [...(map.get(key) ?? []), note])
  }
  // A column for each value the property takes in the vault, as Notion draws one for each option: a board of the
  // notes not Done had no Done column to drag a finished card into (third audit, canvas-views 12).
  const shown = new Set([...map.keys()].map((key) => key.toLowerCase()))
  for (const option of options) if (!shown.has(option.toLowerCase())) map.set(option, [])
  return [...map.entries()].map(([key, notes]) => ({ key, notes })).sort((a, b) => compareGroups(a.key, b.key, type))
}

/**
 * Columns in the order the table sorts their values, no value last: they ran 1, 10, 2, 3, and No before Yes (decision
 * 588). A key is the value as text, so a number and a checkbox are read back first.
 */
function compareGroups(a: string, b: string, type: PropertyType): number {
  const read = (key: string): unknown => {
    if (type === 'number' && key !== '' && Number.isFinite(Number(key))) return Number(key)
    if (type === 'checkbox' && key !== '') return key === 'true'
    return key
  }
  return compareProperty(read(a), read(b), type)
}

/**
 * A column's name, as the table shows its value: Yes or No for a checkbox, the note a relation names, and "Vault root"
 * for the notes at the top when grouped by folder, as the trash names it (decision 588).
 */
export function groupLabel(key: string, groupBy: string, type: PropertyType): string {
  if (key === '') return groupBy === 'folder' ? 'Vault root' : 'No value'
  if (type === 'checkbox' && (key === 'true' || key === 'false')) return key === 'true' ? 'Yes' : 'No'
  if (type === 'relation') return relationTargets(key).join(', ') || key
  return key
}

/**
 * Whether a board takes a dropped card: grouped by a property the note's frontmatter holds, not by its title, folder,
 * tags, last edit or tasks, which come from the file itself. Such a card could be dragged and dropped, and was then
 * refused with an error (decision 588).
 */
export function boardTakesDrops(groupBy: string | null): boolean {
  return groupBy !== null && !BUILT_IN.includes(groupBy)
}

/** The value of each `is` filter of a view, and of the column a note is added to, by property. */
function newRowValues(view: SavedView, groupKey: string | undefined): [string, string][] {
  const values: [string, string][] = view.filters
    .filter((filter) => filter.op === 'is' && filter.value.trim())
    .map((filter) => [filter.property, filter.value.trim()])
  if (view.groupBy && groupKey) values.push([view.groupBy, groupKey])
  return values
}

/**
 * The frontmatter a note added to a view starts with: the value of each `is` filter and of the column it was added
 * to, so it doesn't vanish the moment it is made. Empty when there is nothing to write. A tag goes in `tags:`, where
 * a note names its tags; left out, a note added to a view of `tag is #project` was gone from it at once (third audit,
 * canvas-views 14).
 */
export function newRowFrontmatter(
  view: SavedView,
  groupKey: string | undefined,
  typeOf: (k: string) => PropertyType
): string {
  const values = newRowValues(view, groupKey)
  const tags = values.filter(([key]) => key === 'tag' || key === 'tags').map(([, value]) => value.replace(/^#/, ''))
  const own = values.filter(([key]) => key !== 'tags' && !BUILT_IN.includes(key))
  // Written as a cell writes them, quoted where YAML would misread them and each key once: as typed, `Done: yes`
  // broke the note's frontmatter and a filter and a column on one property wrote the key twice (decision 423).
  const content = own.reduce((text, [key, value]) => setProperty(text, key, value, typeOf(key)), '')
  const once = tags.filter((tag, i) => tags.findIndex((other) => other.toLowerCase() === tag.toLowerCase()) === i)
  return once.length > 0 ? setProperty(content, 'tags', once.join(', '), 'multi') : content
}

/** The folder a note added to a view goes in: the one an `is` filter or its column names, or else the view's. */
export function newRowFolder(view: SavedView, groupKey: string | undefined): string | undefined {
  const named = newRowValues(view, groupKey).filter(([key]) => key === 'folder')
  const folder = named.length > 0 ? named[named.length - 1][1].replace(/^\/+|\/+$/g, '') : view.folder
  return folder || undefined
}

/** Filter, then sort — the rows a view resolves to. */
export function runView(
  view: SavedView,
  notes: NoteMeta[],
  typeOf: (k: string) => PropertyType
): NoteMeta[] {
  let list = notes
  if (view.folder) list = list.filter((n) => n.relPath.startsWith(`${view.folder}/`))
  for (const filter of view.filters) list = list.filter((n) => matches(n, filter, typeOf(filter.property)))
  return applySorts(list, view.sorts, typeOf)
}
