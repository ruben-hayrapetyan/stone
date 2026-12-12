import type { NoteMeta, Task } from './types'
import { compareTasks, dueDay } from './task-syntax'
import { compareNames } from './name-order'

/** What the start page needs to know about a note. */
export type StartNote = Pick<NoteMeta, 'relPath' | 'title' | 'mtime' | 'date'>

export interface StartRow {
  relPath: string
  title: string
  folder: string
}

export interface RecentRow extends StartRow {
  when: string
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

const plural = (count: number, unit: string): string => `${count} ${unit}${count === 1 ? '' : 's'} ago`

/** How long ago, in the rough terms a person would use. */
export function timeAgo(then: number, now: number): string {
  const elapsed = now - then
  if (elapsed < MINUTE) return 'just now'
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)} min ago`
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)} h ago`
  if (elapsed < 2 * DAY) return 'yesterday'
  const days = Math.floor(elapsed / DAY)
  if (days < 30) return `${days} days ago`
  if (days < 365) return plural(Math.floor(days / 30), 'month')
  return plural(Math.floor(days / 365), 'year')
}

export function folderOf(relPath: string): string {
  const slash = relPath.lastIndexOf('/')
  return slash === -1 ? '' : relPath.slice(0, slash)
}

const rowOf = (note: StartNote): StartRow => ({ relPath: note.relPath, title: note.title, folder: folderOf(note.relPath) })

/**
 * The notes opened most recently, then the ones edited most recently. The
 * second half matters for a vault opened here for the first time, which has
 * no history yet but plenty worth going back to.
 */
export function recentForStart(recent: string[], notes: StartNote[], now: number, limit = 8): RecentRow[] {
  const byPath = new Map(notes.map((note) => [note.relPath, note]))
  const opened = recent.flatMap((relPath) => byPath.get(relPath) ?? [])
  const seen = new Set(opened.map((note) => note.relPath))
  const edited = notes.filter((note) => !seen.has(note.relPath)).sort((a, b) => b.mtime - a.mtime)
  return [...new Set([...opened, ...edited])]
    .slice(0, limit)
    .map((note) => ({ ...rowOf(note), when: timeAgo(note.mtime, now) }))
}

/** The earliest of a task's due and scheduled days that has already come, if any. */
function dayCome(task: Task, today: string): string | null {
  const days = [dueDay(task.due), dueDay(task.scheduled)].filter((day): day is string => day !== null && day <= today)
  return days.length === 0 ? null : days.sort()[0]
}

/** Open tasks owed or planned for today or earlier, the longest waiting first, and the notes dated today. */
export function todayForStart(
  tasks: Task[],
  notes: StartNote[],
  today: string,
  limit = 8
): { tasks: Task[]; notes: StartRow[] } {
  const waiting = tasks
    .filter((task) => task.status === 'todo' || task.status === 'doing')
    .flatMap((task) => {
      const day = dayCome(task, today)
      return day ? [{ task, day }] : []
    })
    .sort((a, b) => a.day.localeCompare(b.day) || compareTasks(a.task, b.task))
    .slice(0, limit)
    .map(({ task }) => task)
  const dated = notes
    .filter((note) => note.date === today)
    .sort((a, b) => compareNames(a.title, b.title))
    .map(rowOf)
  return { tasks: waiting, notes: dated }
}

/** Starred notes in the order they were starred; a star on a note since deleted shows nothing. */
export function starredForStart(favorites: string[], notes: StartNote[]): StartRow[] {
  const byPath = new Map(notes.map((note) => [note.relPath, note]))
  return favorites.flatMap((relPath) => {
    const note = byPath.get(relPath)
    return note ? [rowOf(note)] : []
  })
}

export interface StartCounts {
  notes: number
  recent: number
  tasks: number
  todayNotes: number
  starred: number
}

/**
 * Which sections to show. An empty section is noise, so it goes; a vault with
 * no notes gets a welcome instead, since nothing else could have anything in it
 * that is worth showing.
 */
export function startSections(counts: StartCounts): { welcome: boolean; recent: boolean; today: boolean; starred: boolean } {
  const welcome = counts.notes === 0
  return {
    welcome,
    recent: !welcome && counts.recent > 0,
    today: !welcome && counts.tasks + counts.todayNotes > 0,
    starred: !welcome && counts.starred > 0
  }
}
