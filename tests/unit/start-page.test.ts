import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { Task } from '@shared/types'
import { folderOf, recentForStart, starredForStart, startSections, timeAgo, todayForStart } from '@shared/start-page'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const NOW = Date.UTC(2026, 11, 5, 12)

const note = (relPath: string, mtime = NOW, extra: { title?: string; date?: string | null } = {}) => ({
  relPath,
  title: extra.title ?? relPath.split('/').pop()!.replace(/\.md$/, ''),
  mtime,
  date: extra.date ?? null
})

const task = (id: string, fields: Partial<Task> = {}): Task => ({
  id,
  relPath: 'Tasks.md',
  line: Number(id.replace(/\D/g, '') || 0),
  text: id,
  raw: `- [ ] ${id}`,
  status: 'todo',
  priority: 'none',
  due: null,
  scheduled: null,
  tags: [],
  estimate: null,
  depth: 0,
  recurrence: null,
  ...fields
})

describe('timeAgo', () => {
  it('says "just now" for the last minute, and for a clock that ran ahead', () => {
    expect(timeAgo(NOW - 30_000, NOW)).toBe('just now')
    expect(timeAgo(NOW + HOUR, NOW)).toBe('just now')
  })

  it('counts minutes, then hours, within a day', () => {
    expect(timeAgo(NOW - 5 * MINUTE, NOW)).toBe('5 min ago')
    expect(timeAgo(NOW - 59 * MINUTE, NOW)).toBe('59 min ago')
    expect(timeAgo(NOW - 3 * HOUR, NOW)).toBe('3 h ago')
  })

  it('says "yesterday" for the day before, then counts days, months and years', () => {
    expect(timeAgo(NOW - 30 * HOUR, NOW)).toBe('yesterday')
    expect(timeAgo(NOW - 4 * DAY, NOW)).toBe('4 days ago')
    expect(timeAgo(NOW - 31 * DAY, NOW)).toBe('1 month ago')
    expect(timeAgo(NOW - 95 * DAY, NOW)).toBe('3 months ago')
    expect(timeAgo(NOW - 400 * DAY, NOW)).toBe('1 year ago')
    expect(timeAgo(NOW - 800 * DAY, NOW)).toBe('2 years ago')
  })
})

describe('folderOf', () => {
  it('gives the folder a note lives in, or nothing at the top of the vault', () => {
    expect(folderOf('Projects/Stone/Plan.md')).toBe('Projects/Stone')
    expect(folderOf('Plan.md')).toBe('')
  })
})

describe('recentForStart', () => {
  const notes = [note('A.md', NOW - DAY), note('Work/B.md', NOW - HOUR), note('C.md', NOW - 2 * DAY), note('D.md', NOW)]

  it('lists the notes opened most recently first, with folder and when each was edited', () => {
    expect(recentForStart(['Work/B.md', 'A.md'], notes, NOW, 2)).toEqual([
      { relPath: 'Work/B.md', title: 'B', folder: 'Work', when: '1 h ago' },
      { relPath: 'A.md', title: 'A', folder: '', when: 'yesterday' }
    ])
  })

  it('skips notes that have since gone', () => {
    expect(recentForStart(['Gone.md', 'A.md'], notes, NOW, 1).map((row) => row.relPath)).toEqual(['A.md'])
  })

  it('fills the rest with the notes edited most recently, so a vault opened for the first time still has a list', () => {
    expect(recentForStart(['C.md'], notes, NOW, 3).map((row) => row.relPath)).toEqual(['C.md', 'D.md', 'Work/B.md'])
  })

  it('shows eight unless told otherwise', () => {
    const many = Array.from({ length: 12 }, (_, i) => note(`N${i}.md`, NOW - i * MINUTE))
    expect(recentForStart([], many, NOW)).toHaveLength(8)
  })
})

describe('todayForStart', () => {
  const today = '2026-12-05'

  it('lists open tasks due or scheduled today or before, overdue first, then by priority', () => {
    const tasks = [
      task('t1', { due: '2026-12-05' }),
      task('t2', { due: '2026-12-01' }),
      task('t3', { scheduled: '2026-12-05', priority: 'high' }),
      task('t4', { due: '2026-12-06' }),
      task('t5'),
      task('t6', { due: '2026-12-05T09:30' }),
      task('t7', { due: '2026-12-03', status: 'done' }),
      task('t8', { due: '2026-12-02', status: 'cancelled' }),
      task('t9', { due: '2026-12-09', scheduled: '2026-12-04', status: 'doing' })
    ]
    expect(todayForStart(tasks, [], today).tasks.map((t) => t.id)).toEqual(['t2', 't9', 't3', 't1', 't6'])
  })

  it('takes the earlier of the two dates when a task has both', () => {
    const tasks = [task('t1', { due: '2026-12-03', scheduled: '2026-12-04' }), task('t2', { due: '2026-12-04', scheduled: '2026-12-02' })]
    expect(todayForStart(tasks, [], today).tasks.map((t) => t.id)).toEqual(['t2', 't1'])
  })

  it('lists the notes dated today, by title', () => {
    const notes = [note('Daily/2026-12-05.md', NOW, { date: today }), note('Meeting.md', NOW, { title: 'A meeting', date: today }), note('Old.md', NOW, { date: '2026-12-04' })]
    expect(todayForStart([], notes, today).notes.map((n) => n.relPath)).toEqual(['Daily/2026-12-05.md', 'Meeting.md'])
  })

  it('keeps to a short list of tasks', () => {
    const tasks = Array.from({ length: 20 }, (_, i) => task(`t${i}`, { due: today }))
    expect(todayForStart(tasks, [], today, 6).tasks).toHaveLength(6)
  })
})

describe('starredForStart', () => {
  it('lists starred notes in the order they were starred, skipping any that have gone', () => {
    const notes = [note('A.md'), note('Work/B.md')]
    expect(starredForStart(['Work/B.md', 'Gone.md', 'A.md'], notes)).toEqual([
      { relPath: 'Work/B.md', title: 'B', folder: 'Work' },
      { relPath: 'A.md', title: 'A', folder: '' }
    ])
  })
})

describe('startSections', () => {
  it('shows a section only when it has something in it', () => {
    expect(startSections({ notes: 3, recent: 2, tasks: 0, todayNotes: 0, starred: 1 })).toEqual({
      welcome: false,
      recent: true,
      today: false,
      starred: true
    })
    expect(startSections({ notes: 3, recent: 0, tasks: 0, todayNotes: 1, starred: 0 })).toEqual({
      welcome: false,
      recent: false,
      today: true,
      starred: false
    })
  })

  it('welcomes a vault with no notes in it yet, and shows nothing else', () => {
    expect(startSections({ notes: 0, recent: 0, tasks: 2, todayNotes: 0, starred: 1 })).toEqual({
      welcome: true,
      recent: false,
      today: false,
      starred: false
    })
  })
})

describe('the start page, for any vault', () => {
  const relPath = fc
    .array(fc.constantFrom('a', 'b', 'c'), { minLength: 1, maxLength: 3 })
    .map((parts) => `${parts.join('/')}.md`)

  it('never lists a note twice, never lists one that is gone, and keeps to the limit', () => {
    fc.assert(
      fc.property(fc.array(relPath), fc.array(relPath), fc.integer({ min: 0, max: 10 }), (recent, existing, limit) => {
        const notes = [...new Set(existing)].map((path, i) => note(path, NOW - i * HOUR))
        const rows = recentForStart(recent, notes, NOW, limit)
        const paths = rows.map((row) => row.relPath)
        expect(new Set(paths).size).toBe(paths.length)
        expect(paths.every((path) => notes.some((n) => n.relPath === path))).toBe(true)
        expect(rows.length).toBe(Math.min(limit, notes.length))
      })
    )
  })

  it('never shows a finished task or one not yet due', () => {
    const day = fc.integer({ min: 1, max: 9 }).map((d) => `2026-12-0${d}`)
    const anyTask = fc.record({
      status: fc.constantFrom('todo', 'doing', 'done', 'cancelled' as const),
      due: fc.option(day, { nil: null }),
      scheduled: fc.option(day, { nil: null })
    })
    fc.assert(
      fc.property(fc.array(anyTask), (fields) => {
        const tasks = fields.map((f, i) => task(`t${i}`, f as Partial<Task>))
        for (const shown of todayForStart(tasks, [], '2026-12-05', 100).tasks) {
          expect(['todo', 'doing']).toContain(shown.status)
          const days = [shown.due, shown.scheduled].filter((d): d is string => d !== null)
          expect(days.some((d) => d <= '2026-12-05')).toBe(true)
        }
      })
    )
  })

  it('always says something for any time', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 4_000 * DAY }), (ago) => {
        expect(timeAgo(NOW - ago, NOW)).toMatch(/^(just now|yesterday|\d+ (min|h|days?|months?|years?) ago)$/)
      })
    )
  })
})
