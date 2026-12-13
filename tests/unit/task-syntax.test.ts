/**
 * Stone's task syntax: reading a task line, changing one, repeating one, quick-add and the task order
 * (PROGRESS.md decisions 220 and 221). A task line's inline code is code (220). A repeating task rolls as its
 * rule says: a month's last day stays at the end of the next month, and `🔁 every 2 weeks` is read whole (221).
 * Quick-add saves everything the task line it reads holds: a scheduled day and an Obsidian repeat rule (222).
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { Task } from '../../src/shared/types'
import {
  buildTaskLine,
  compareTasks,
  cycleStatus,
  dueDay,
  isTaskLine,
  nextOccurrence,
  parseQuickAdd,
  parseTaskLine,
  rollRecurrence,
  setDueOnLine,
  setPriorityOnLine,
  setScheduledOnLine,
  setStatusOnLine
} from '../../src/shared/task-syntax'

// Thursday 15 January 2026.
const TODAY = new Date(2026, 0, 15)
const task = (line: string) => parseTaskLine(line, 'x.md', 0, TODAY)!

describe('reading a task line', () => {
  it('knows a checkbox under any list marker, and nothing else', () => {
    for (const line of ['- [ ] a', '* [x] a', '+ [/] a', '1. [-] a', '2) [X] a', '  - [ ]']) expect(isTaskLine(line)).toBe(true)
    for (const line of ['- a', '[ ] a', '- [y] a', '-[ ] a']) expect(isTaskLine(line)).toBe(false)
    expect(parseTaskLine('- not a task', 'x.md', 0)).toBeNull()
  })

  it('reads each status, the depth and the id', () => {
    expect(['- [ ] a', '- [x] a', '- [X] a', '- [/] a', '- [-] a'].map((line) => task(line).status)).toEqual([
      'todo', 'done', 'done', 'doing', 'cancelled'
    ])
    expect(task('\t\t- [ ] deep').depth).toBe(4)
    expect(task('  - [ ] nested').depth).toBe(1)
    expect(parseTaskLine('- [ ] a', 'Plans/x.md', 7)).toMatchObject({ id: 'Plans/x.md:7', relPath: 'Plans/x.md', line: 7, raw: '- [ ] a' })
  })

  it('reads a due day, with or without a time, and days named relative to today', () => {
    expect(task('- [ ] a @2026-02-03').due).toBe('2026-02-03')
    expect(task('- [ ] a @2026-02-03 09:30').due).toBe('2026-02-03T09:30')
    expect(task('- [ ] a @2026-02-03T09:30').due).toBe('2026-02-03T09:30')
    expect(['@today', '@Tomorrow', '@yesterday'].map((word) => task(`- [ ] a ${word}`).due)).toEqual([
      '2026-01-15', '2026-01-16', '2026-01-14'
    ])
    expect(task('- [ ] a 📅 2026-02-04').due).toBe('2026-02-04')
  })

  it('reads a scheduled day in either form', () => {
    expect(task('- [ ] a ~2026-02-05 10:00').scheduled).toBe('2026-02-05T10:00')
    expect(task('- [ ] a ~2026-02-05').scheduled).toBe('2026-02-05')
    expect(task('- [ ] a ⏳ 2026-02-06').scheduled).toBe('2026-02-06')
    expect(task('- [ ] a 🛫 2026-02-07').scheduled).toBe('2026-02-07')
  })

  it('reads a priority as a word or an emoji, and none without one', () => {
    expect(['!urgent', '!HIGH', '!medium', '!med', '!low', '🔺', '⏫', '🔼', '🔽', ''].map((t) => task(`- [ ] a ${t}`).priority)).toEqual([
      'urgent', 'high', 'medium', 'medium', 'low', 'urgent', 'high', 'medium', 'low', 'none'
    ])
  })

  it('reads an estimate in minutes, hours or days', () => {
    expect(['+30m', '+45min', '+5mins', '+1.5h', '+2hr', '+3hrs', '+1d', ''].map((t) => task(`- [ ] a ${t}`).estimate)).toEqual([
      30, 45, 5, 90, 120, 180, 1440, null
    ])
  })

  it('reads a repeat rule as a token or an emoji, whole (decision 221)', () => {
    expect(task('- [ ] a &Weekly').recurrence).toBe('weekly')
    expect(task('- [ ] a &every 3 days').recurrence).toBe('every 3 days')
    expect(task('- [ ] water 🔁 every 2 weeks 📅 2026-01-05')).toMatchObject({ recurrence: 'every 2 weeks', text: 'water' })
    // "When done" is part of the rule, counted from the day the task is ticked (decision 493).
    expect(task('- [ ] a 🔁 every week when done').recurrence).toBe('every week when done')
    expect(task('- [ ] a 🔁 every weekday').recurrence).toBe('every weekday')
    expect(task('- [ ] a').recurrence).toBeNull()
  })

  it('leaves the tokens out of the text, done stamp included, and keeps the tags apart', () => {
    const parsed = task('- [x] Call   Ana @2026-02-03 ~2026-02-01 !high +1h &monthly ✅ 2026-02-03 #work #home/kids')
    expect(parsed).toMatchObject({ text: 'Call Ana', tags: ['work', 'home/kids'], priority: 'high', estimate: 60 })
  })
})

describe('a task’s tag in a script with combining marks (decision 277)', () => {
  it('is read whole', () => {
    expect(task('- [ ] read #हिन्दी today').tags).toEqual(['हिन्दी'])
  })
})

describe('a number after # in a task (decision 364)', () => {
  it('is no tag, and stays in the task’s words', () => {
    const fixed = task('- [ ] reply on #123 #bug')
    expect(fixed.tags).toEqual(['bug'])
    expect(fixed.text).toBe('reply on #123')
  })
})

describe('repeating a task (decision 221)', () => {
  it('steps by each rule, keeping a time of day', () => {
    expect(['daily', 'every day', 'every 3 days', 'weekly', 'every week', 'every 2 weeks', 'fortnightly'].map((rule) => nextOccurrence('2026-01-15', rule))).toEqual([
      '2026-01-16', '2026-01-16', '2026-01-18', '2026-01-22', '2026-01-22', '2026-01-29', '2026-01-29'
    ])
    expect(['monthly', 'every 2 months', 'yearly', 'annually', 'every year'].map((rule) => nextOccurrence('2026-01-15', rule))).toEqual([
      '2026-02-15', '2026-03-15', '2027-01-15', '2027-01-15', '2027-01-15'
    ])
    expect(nextOccurrence('2026-01-15T09:00', 'Daily')).toBe('2026-01-16T09:00')
  })

  it('goes from a Friday or a Saturday to Monday on weekdays, either way it is written', () => {
    expect(nextOccurrence('2026-01-15', 'weekdays')).toBe('2026-01-16')
    expect(nextOccurrence('2026-01-16', 'weekdays')).toBe('2026-01-19')
    expect(nextOccurrence('2026-01-17', 'every weekday')).toBe('2026-01-19')
  })

  it('keeps a month’s last day at the end of the next month, not in the month after', () => {
    expect(nextOccurrence('2026-01-31', 'monthly')).toBe('2026-02-28')
    expect(nextOccurrence('2026-12-31', 'every 2 months')).toBe('2027-02-28')
    expect(nextOccurrence('2026-03-31', 'monthly')).toBe('2026-04-30')
    expect(nextOccurrence('2028-02-29', 'yearly')).toBe('2029-02-28')
  })

  it('gives nothing for a rule or a day it cannot read', () => {
    expect(nextOccurrence('2026-01-15', 'every blue moon')).toBeNull()
    expect(nextOccurrence('soon', 'daily')).toBeNull()
  })

  it('leaves the done task and a fresh one at the next due day, or the next scheduled day', () => {
    expect(rollRecurrence('- [ ] pay rent @2026-01-31 &monthly')).toEqual({
      completed: '- [x] pay rent @2026-01-31 &monthly',
      next: '- [ ] pay rent @2026-02-28 &monthly'
    })
    expect(rollRecurrence('- [/] stretch ~2026-01-15 &daily')?.next).toBe('- [ ] stretch ~2026-01-16 &daily')
    expect(rollRecurrence('- [ ] water 🔁 every 2 weeks 📅 2026-01-05')?.next).toBe('- [ ] water 🔁 every 2 weeks 📅 2026-01-19')
  })

  it('rolls nothing without a rule, a day to roll from, or a rule it can read', () => {
    expect(rollRecurrence('- [ ] once @2026-01-15')).toBeNull()
    expect(rollRecurrence('- [ ] someday &weekly')).toBeNull()
    expect(rollRecurrence('- [ ] odd @2026-01-15 🔁 sometimes')).toBeNull()
    expect(rollRecurrence('not a task')).toBeNull()
  })
})

describe('changing a task line', () => {
  it('sets the status, and leaves other lines alone', () => {
    expect(setStatusOnLine('  *   [ ] a', 'done')).toBe('  * [x] a')
    expect(['todo', 'doing', 'cancelled'].map((status) => setStatusOnLine('- [x] a', status as Task['status']))).toEqual([
      '- [ ] a', '- [/] a', '- [-] a'
    ])
    expect(setStatusOnLine('plain', 'done')).toBe('plain')
  })

  it('cycles to do, doing, done and back, and a cancelled task to do', () => {
    expect((['todo', 'doing', 'done', 'cancelled'] as const).map(cycleStatus)).toEqual(['doing', 'done', 'todo', 'todo'])
  })

  it('replaces a due day where it sits, in any form, adds one at the end, or clears it', () => {
    expect(setDueOnLine('- [ ] a @2026-01-01 b', '2026-02-02T08:00')).toBe('- [ ] a @2026-02-02 08:00 b')
    expect(setDueOnLine('- [ ] a @tomorrow', '2026-02-02')).toBe('- [ ] a @2026-02-02')
    expect(setDueOnLine('- [ ] a 📅 2026-01-01', '2026-02-02')).toBe('- [ ] a 📅 2026-02-02')
    expect(setDueOnLine('- [ ] a  ', '2026-02-02')).toBe('- [ ] a @2026-02-02')
    expect(setDueOnLine('- [ ] a @2026-01-01 b', null)).toBe('- [ ] a b')
    expect(setDueOnLine('- [ ] a', null)).toBe('- [ ] a')
    expect(setDueOnLine('plain @2026-01-01', '2026-02-02')).toBe('plain @2026-01-01')
  })

  it('does the same for the scheduled day', () => {
    expect(setScheduledOnLine('- [ ] a ~2026-01-01 b', '2026-02-02T08:00')).toBe('- [ ] a ~2026-02-02 08:00 b')
    expect(setScheduledOnLine('- [ ] a ⏳ 2026-01-01', null)).toBe('- [ ] a')
    expect(setScheduledOnLine('- [ ] a', '2026-02-02')).toBe('- [ ] a ~2026-02-02')
    expect(setScheduledOnLine('- [ ] a', null)).toBe('- [ ] a')
    expect(setScheduledOnLine('plain', '2026-02-02')).toBe('plain')
  })

  it('does the same for the priority', () => {
    expect(setPriorityOnLine('- [ ] a !low b', 'urgent')).toBe('- [ ] a !urgent b')
    expect(setPriorityOnLine('- [ ] a !low b', 'none')).toBe('- [ ] a b')
    expect(setPriorityOnLine('- [ ] a', 'high')).toBe('- [ ] a !high')
    expect(setPriorityOnLine('- [ ] a', 'none')).toBe('- [ ] a')
    expect(setPriorityOnLine('plain', 'high')).toBe('plain')
  })
})

describe('building a task line, and quick-add', () => {
  it('writes every part as a token, an estimate in hours when it is whole hours', () => {
    expect(
      buildTaskLine({ text: ' Call Ana ', due: '2026-02-03T09:00', scheduled: '2026-02-01', priority: 'high', estimate: 120, recurrence: 'weekly', tags: ['work', 'a/b'] })
    ).toBe('- [ ] Call Ana @2026-02-03 09:00 ~2026-02-01 !high +2h &weekly #work #a/b')
    expect(buildTaskLine({ text: 'a', priority: 'none', estimate: 45 })).toBe('- [ ] a +45m')
    expect(buildTaskLine({ text: 'a' })).toBe('- [ ] a')
  })

  it('reads tokens and a spelt-out day alike, tokens first', () => {
    expect(parseQuickAdd('read ch. 4 tomorrow !high #os +30m', TODAY)).toMatchObject({
      text: 'read ch. 4', due: '2026-01-16', priority: 'high', tags: ['os'], estimate: 30
    })
    expect(parseQuickAdd('call @2026-08-12 at 4pm', TODAY).due).toBe('2026-08-12T16:00')
    expect(parseQuickAdd('call tomorrow at 4pm', TODAY).due).toBe('2026-01-16T16:00')
    expect(parseQuickAdd('plain words', TODAY)).toMatchObject({ text: 'plain words', due: null, recurrence: null })
  })

  it('keeps a scheduled day, with its time, and saves it (decision 222)', () => {
    expect(parseQuickAdd('call ~2026-08-12', TODAY)).toMatchObject({ text: 'call', due: null, scheduled: '2026-08-12' })
    expect(parseQuickAdd('call ~2026-08-12 14:30', TODAY)).toMatchObject({ due: null, scheduled: '2026-08-12T14:30' })
    expect(parseQuickAdd('call ⏳ 2026-08-12', TODAY).scheduled).toBe('2026-08-12')
    expect(buildTaskLine(parseQuickAdd('call @2026-08-12 ~2026-08-01', TODAY))).toBe('- [ ] call @2026-08-12 ~2026-08-01')
    expect(parseQuickAdd('call @2026-08-12 14:30', TODAY).due).toBe('2026-08-12T14:30')
  })

  it('keeps an Obsidian repeat rule whole, and reads no blank rule (decision 222)', () => {
    expect(buildTaskLine(parseQuickAdd('pay rent 🔁 every month 📅 2026-02-01', TODAY))).toBe('- [ ] pay rent @2026-02-01 &every month')
    expect(task('- [ ] pay rent 🔁  📅 2026-02-01').recurrence).toBeNull()
    expect(task('- [ ] pay rent 🔁').recurrence).toBeNull()
  })

  it('reads text that runs over two lines as one line (decision 351)', () => {
    expect(parseQuickAdd('first\nsecond', TODAY)).toMatchObject({ text: 'first second', due: null, priority: 'none', tags: [] })
  })
})

describe('the task order and due days', () => {
  const t = (priority: Task['priority'], due: string | null, line: number): Task => ({ ...task('- [ ] a'), priority, due, line })

  it('puts priority first, then the soonest due day, then the line', () => {
    expect(compareTasks(t('high', null, 9), t('low', '2026-01-01', 1))).toBeLessThan(0)
    expect(compareTasks(t('low', '2026-01-02', 1), t('low', '2026-01-01', 2))).toBeGreaterThan(0)
    expect(compareTasks(t('low', '2026-01-02', 5), t('low', null, 1))).toBeLessThan(0)
    expect(compareTasks(t('low', null, 1), t('low', '2026-01-02', 5))).toBeGreaterThan(0)
    expect(compareTasks(t('none', null, 3), t('none', null, 8))).toBeLessThan(0)
  })

  it('takes the day from a due value with a time', () => {
    expect([dueDay('2026-01-15T09:00'), dueDay('2026-01-15'), dueDay(null)]).toEqual(['2026-01-15', '2026-01-15', null])
  })
})

describe('a task line’s inline code (decision 220)', () => {
  it('keeps a #word inside code in the text and out of the tags', () => {
    const parsed = task('- [ ] style `div #main` today #work')
    expect(parsed.text).toBe('style `div #main` today')
    expect(parsed.tags).toEqual(['work'])
  })

  it('reads no date, priority or estimate from inside code', () => {
    const parsed = task('- [ ] run `ls @2026-01-01 !high +2h ~2026-01-02` now @2026-02-03')
    expect(parsed.text).toBe('run `ls @2026-01-01 !high +2h ~2026-01-02` now')
    expect([parsed.due, parsed.scheduled, parsed.priority, parsed.estimate]).toEqual(['2026-02-03', null, 'none', null])
  })

  it('keeps the spaces inside code as typed, and tidies the rest', () => {
    expect(task('- [ ] ``a  `b`  c`` and   d').text).toBe('``a  `b`  c`` and d')
  })
})

describe('changing a task line with inline code (decision 220)', () => {
  it('sets a due date past a date inside code, and leaves the code as typed', () => {
    expect(setDueOnLine('- [ ] run `ls @2026-01-01  x` now', '2026-02-03')).toBe(
      '- [ ] run `ls @2026-01-01  x` now @2026-02-03'
    )
  })

  it('clears the due date outside code, not the one inside', () => {
    expect(setDueOnLine('- [ ] `@2026-01-01` @2026-01-05', null)).toBe('- [ ] `@2026-01-01`')
  })

  it('sets the scheduled day and the priority past ones inside code', () => {
    expect(setScheduledOnLine('- [ ] `~2026-01-01` x', '2026-03-01')).toBe('- [ ] `~2026-01-01` x ~2026-03-01')
    expect(setPriorityOnLine('- [ ] `!high` thing', 'low')).toBe('- [ ] `!high` thing !low')
  })
})

describe('a task line’s inline code, for any code (decision 220)', () => {
  it('comes through to the text whole, and gives no tags', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z #@!+~0-9:-]{1,20}$/), (code) => {
        const parsed = task(`- [ ] before \`${code}\` after`)
        expect(parsed.text).toBe(`before \`${code}\` after`)
        expect(parsed.tags).toEqual([])
      })
    )
  })

  it('comes through setting and clearing a due date whole', () => {
    const word = fc.stringMatching(/^[a-z ]{0,6}$/)
    const token = fc.constantFrom('@2026-01-01', '~2026-01-02', '!high', '@today', '📅 2026-01-03')
    const code = fc.tuple(word, token, word).map((parts) => parts.join(''))
    fc.assert(
      fc.property(code, fc.boolean(), (code, set) => {
        const line = setDueOnLine(`- [ ] before \`${code}\` after`, set ? '2026-05-06' : null)
        expect(line).toContain(`\`${code}\``)
      })
    )
  })
})

describe('task lines, for any parts (decision 221)', () => {
  const day = fc.date({ min: new Date(2000, 0, 1), max: new Date(2099, 11, 31), noInvalidDate: true }).map(
    (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  )
  const time = fc.option(fc.tuple(fc.integer({ min: 0, max: 23 }), fc.integer({ min: 0, max: 59 })).map(
    ([h, m]) => `T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
  ))
  const parts = fc.record({
    text: fc.array(fc.stringMatching(/^[A-Za-z]{1,8}$/), { minLength: 1, maxLength: 5 }).map((words) => words.join(' ')),
    due: fc.option(fc.tuple(day, time).map(([d, t]) => d + (t ?? ''))),
    scheduled: fc.option(day),
    priority: fc.constantFrom('urgent', 'high', 'medium', 'low', 'none') as fc.Arbitrary<Task['priority']>,
    estimate: fc.option(fc.integer({ min: 1, max: 5000 })),
    recurrence: fc.option(fc.constantFrom('daily', 'weekly', 'monthly', 'every 3 days', 'every 2 weeks')),
    tags: fc.uniqueArray(fc.stringMatching(/^[a-z]{1,6}(\/[a-z]{1,6})?$/), { maxLength: 3 })
  })

  it('reads a line it built back as the same parts', () => {
    fc.assert(
      fc.property(parts, (input) => {
        expect(task(buildTaskLine(input))).toMatchObject(input)
      })
    )
  })

  it('steps months into the month asked for, on the same day or that month’s last', () => {
    fc.assert(
      fc.property(day, fc.integer({ min: 1, max: 30 }), (from, count) => {
        const next = nextOccurrence(from, `every ${count} months`)!
        const [y, m, d] = from.split('-').map(Number)
        const [ny, nm, nd] = next.split('-').map(Number)
        expect(ny * 12 + nm - (y * 12 + m)).toBe(count)
        expect(nd).toBe(Math.min(d, new Date(ny, nm, 0).getDate()))
      })
    )
  })
})

describe('quick-add text with line breaks, as a clipped selection brings (decision 351)', () => {
  it('is one task, its lines joined by spaces, and its tokens and days are read', () => {
    const parsed = parseQuickAdd('Read the\nreport tomorrow !high\r\n  #work', TODAY)
    expect(parsed).toMatchObject({ text: 'Read the report', due: '2026-01-16', priority: 'high', tags: ['work'] })
    expect(buildTaskLine(parsed)).toBe('- [ ] Read the report @2026-01-16 !high #work')
  })
})

// Words, tokens and every kind of line break, which random characters alone almost never give.
const QUICK_ADD_PIECES = ['read', 'the report', ' ', '\n', '\r\n', '\r', '\u2028', '!high', '#work', 'tomorrow', '+30m']

describe('quick-add text, for any text (decision 351)', () => {
  it('makes one line', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...QUICK_ADD_PIECES), { maxLength: 8 }), (pieces) => {
        const text = pieces.join('')
        expect(buildTaskLine(parseQuickAdd(text, TODAY))).not.toMatch(/[\r\n\u2028\u2029]/)
      })
    )
  })
})
