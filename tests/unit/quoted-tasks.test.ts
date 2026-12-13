/**
 * Lists and tasks inside a quote or a callout are read and counted (PROGRESS.md decision 491). `> - [ ] call Sam` and
 * a task in a `> [!todo]` callout were plain text: the note's count, the tree's badge and the task views left them
 * out, as GitHub and Obsidian do not. A task keeps its `>` marks wherever it is written back.
 */
import fc from 'fast-check'
import { Text } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'
import { quotedItems } from '../../src/renderer/src/editor/bullets'
import { noteProblems, problemLookup } from '../../src/shared/problems'
import {
  isTaskLine,
  parseTaskLine,
  rollRecurrence,
  setDueOnLine,
  setPriorityOnLine,
  setScheduledOnLine,
  setStatusOnLine,
  type TaskStatus
} from '../../src/shared/task-syntax'

const stat = { mtimeMs: 0, birthtimeMs: 0, size: 0 }

describe('a task in a quote or a callout (decision 491)', () => {
  it('is a task, read past its > marks, its line kept whole', () => {
    expect(['> - [ ] a', '>- [x] b', '> > * [/] c', '  > 1. [-] d'].map(isTaskLine)).toEqual([true, true, true, true])
    expect(['> plain', '> - item', '>'].map(isTaskLine)).toEqual([false, false, false])
    const task = parseTaskLine('> - [ ] call Sam 📅 2026-12-14 #work', 'Calls.md', 3)!
    expect([task.text, task.due, task.tags, task.status, task.depth, task.raw]).toEqual([
      'call Sam',
      '2026-12-14',
      ['work'],
      'todo',
      0,
      '> - [ ] call Sam 📅 2026-12-14 #work'
    ])
    expect(parseTaskLine('> >     - [x] nested', '', 0)).toMatchObject({ status: 'done', depth: 2 })
  })

  it('is counted in the note, in a quote and under a callout', () => {
    const note = ['> [!todo] Today', '> - [ ] one', '> - [x] two', '', '> - [ ] quoted', '', '- [ ] three'].join('\n')
    const { meta, tasks } = parseNote('Today.md', '/v/Today.md', note, stat)
    expect([meta.taskCount, meta.doneCount]).toEqual([4, 1])
    expect(tasks.map((each) => [each.line, each.text])).toEqual([
      [1, 'one'],
      [2, 'two'],
      [4, 'quoted'],
      [6, 'three']
    ])
  })

  it('keeps its > marks when it is ticked, dated, scheduled, ranked or repeated', () => {
    expect(setStatusOnLine('> - [ ] a', 'done')).toBe('> - [x] a')
    expect(setStatusOnLine('> > - [x] a', 'todo')).toBe('> > - [ ] a')
    expect(setDueOnLine('> - [ ] a', '2026-12-14')).toBe('> - [ ] a @2026-12-14')
    expect(setDueOnLine('> - [ ] a 📅 2026-12-01', '2026-12-14')).toBe('> - [ ] a 📅 2026-12-14')
    expect(setScheduledOnLine('> - [ ] a', '2026-12-14')).toBe('> - [ ] a ~2026-12-14')
    expect(setPriorityOnLine('> - [ ] a', 'high')).toBe('> - [ ] a !high')
    expect(setStatusOnLine('> plain', 'done')).toBe('> plain')
    const rolled = rollRecurrence('> - [ ] water 🔁 every day 📅 2026-12-14')!
    expect(rolled.next.startsWith('> - [ ] water')).toBe(true)
    expect(rolled.completed.startsWith('> - [x] water')).toBe(true)
  })

  it('has its date checked in Problems', () => {
    const lookup = problemLookup([], [])
    expect(noteProblems('> - [ ] pay @2026-02-30', lookup).map((problem) => problem.code)).toEqual(['bad-date'])
  })
})

describe('list items in a quote (decision 491)', () => {
  const items = (...lines: string[]) => [...quotedItems(Text.of(lines))]

  it('are found past the > marks, nested by the items above them in the same quote', () => {
    expect(items('> - a', '>   - b', '>', '> 1. c', '> - [x] d', 'after', '- e')).toEqual([
      [1, { depth: 0, markerAt: 2, prefix: 4, marker: '-', ordered: false, task: false }],
      [2, { depth: 1, markerAt: 4, prefix: 6, marker: '-', ordered: false, task: false }],
      [4, { depth: 0, markerAt: 2, prefix: 5, marker: '1.', ordered: true, task: false }],
      [5, { depth: 0, markerAt: 2, prefix: 8, marker: '-', ordered: false, task: true }]
    ])
  })

  it('start again in a deeper quote, after words at the quote’s margin, and in another quote', () => {
    const found = items('> - a', '> > - b', '> words', '>   - c', '', '> - d')
    expect(found.map(([line, item]) => [line, item.depth])).toEqual([
      [1, 0],
      [2, 0],
      [4, 0],
      [6, 0]
    ])
  })

  it('are only read on the lines asked for, from the quote’s start', () => {
    const doc = Text.of(['> - a', '>   - b', '>     - c'])
    expect([...quotedItems(doc, { from: 3, to: 3 })].map(([line, item]) => [line, item.depth])).toEqual([[3, 2]])
  })
})

describe('a task in a quote, for any task and quote (decision 491)', () => {
  const quote = fc.constantFrom('>', '> ', '>> ', '> > ', '  > ')
  const status = fc.constantFrom<TaskStatus>('todo', 'done', 'doing', 'cancelled')
  const body = fc.stringMatching(/^[a-z][a-z ]{0,12}$/)

  it('reads and writes as the same task outside a quote, its marks kept', () => {
    fc.assert(
      fc.property(quote, body, status, (marks, text, next) => {
        const line = `- [ ] ${text}`
        const { raw: _quoted, ...inQuote } = parseTaskLine(marks + line, 'a.md', 1)!
        const { raw: _plain, ...outside } = parseTaskLine(line, 'a.md', 1)!
        expect(inQuote).toEqual(outside)
        expect(setStatusOnLine(marks + line, next)).toBe(marks + setStatusOnLine(line, next))
      })
    )
  })
})
