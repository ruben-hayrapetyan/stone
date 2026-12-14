/**
 * A board grouped by a property names its columns as the table shows the values (PROGRESS.md decision 422). The
 * board took each value as String() gives it, so a board grouped by a day, which YAML reads as a date, had a column
 * named "Thu Jan 15 2026 01:00:00 GMT+0100", and a card dragged into it wrote that into the note. A mapping made a
 * column "[object Object]", and a list's blank item one named "null". Cells and filters were fixed in decisions 224
 * and 225.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { groupRows } from '../../src/shared/view-query'
import type { NoteMeta } from '../../src/shared/types'

const note = (title: string, frontmatter: Record<string, unknown>): NoteMeta =>
  ({ relPath: `${title}.md`, title, mtime: 0, frontmatter, tags: [], taskCount: 0, doneCount: 0 }) as unknown as
    NoteMeta
const columns = (notes: NoteMeta[], groupBy: string): [string, string[]][] =>
  groupRows(notes, groupBy).map((group) => [group.key, group.notes.map((n) => n.title)])

describe('a board grouped by a property (decision 422)', () => {
  it('names a column by the day, for a date YAML reads', () => {
    const notes = [note('A', { due: new Date('2026-01-15') }), note('B', { due: new Date('2026-01-15') })]
    expect(columns(notes, 'due')).toEqual([['2026-01-15', ['A', 'B']]])
  })

  it('names a column by the data of a mapping', () => {
    expect(columns([note('A', { place: { city: 'Oslo' } })], 'place')).toEqual([['{"city":"Oslo"}', ['A']]])
  })

  it("leaves a list's blank items out, and puts a note with none in the column for no value", () => {
    const notes = [note('A', { people: ['Ann', null, ''] }), note('B', { people: [null] }), note('C', {})]
    expect(columns(notes, 'people')).toEqual([
      ['Ann', ['A']],
      ['', ['B', 'C']]
    ])
    expect(columns([...notes].reverse(), 'people')).toEqual([
      ['Ann', ['A']],
      ['', ['C', 'B']]
    ])
  })

  it('groups words, numbers, ticks and lists as before', () => {
    const notes = [
      note('A', { status: 'todo', size: 3, done: true, people: ['Ann', 'Bob'] }),
      note('B', { status: 'done', size: 3, done: false, people: ['Bob'] })
    ]
    expect(columns(notes, 'status')).toEqual([['done', ['B']], ['todo', ['A']]])
    expect(columns(notes, 'size')).toEqual([['3', ['A', 'B']]])
    expect(columns(notes, 'done')).toEqual([['false', ['B']], ['true', ['A']]])
    expect(columns(notes, 'people')).toEqual([['Ann', ['A']], ['Bob', ['A', 'B']]])
  })

  it('is one column of every row with nothing to group by', () => {
    const notes = [note('A', {}), note('B', {})]
    expect(groupRows(notes, null)).toEqual([{ key: '', notes }])
  })
})

describe('a board grouped by a date, for any day (decision 422)', () => {
  it('names the column by that day', () => {
    fc.assert(
      fc.property(fc.date({ min: new Date('1900-01-01'), max: new Date('2999-12-31'), noInvalidDate: true }), (day) => {
        const midnight = new Date(day.toISOString().slice(0, 10))
        expect(groupRows([note('A', { due: midnight })], 'due')[0].key).toBe(midnight.toISOString().slice(0, 10))
      })
    )
  })
})

describe("a board's columns for the values its property takes (third audit, canvas-views 12)", () => {
  const titles = (notes: NoteMeta[], options: string[]): [string, string[]][] =>
    groupRows(notes, 'status', options).map((group) => [group.key, group.notes.map((n) => n.title)])

  it('has a column, empty, for each value no note it lists has, so a card can be moved there', () => {
    const notes = [note('A', { status: 'Doing' }), note('B', {})]
    expect(titles(notes, ['Doing', 'Done', 'Todo'])).toEqual([
      ['Doing', ['A']],
      ['Done', []],
      ['Todo', []],
      ['', ['B']]
    ])
  })

  it('has one column for a value its notes write in another case', () => {
    expect(titles([note('A', { status: 'done' })], ['Done'])).toEqual([['done', ['A']]])
  })
})

describe("a board's columns, for any notes and values (third audit, canvas-views 12)", () => {
  it('lists every note once per value, and has a column for every value', () => {
    const value = fc.constantFrom('Todo', 'Doing', 'Done', 'Later')
    fc.assert(
      fc.property(fc.array(fc.option(value, { nil: undefined })), fc.uniqueArray(value), (statuses, options) => {
        const notes = statuses.map((status, i) => note(`N${i}`, status === undefined ? {} : { status }))
        const groups = groupRows(notes, 'status', options)
        expect(groups.flatMap((group) => group.notes).length).toBe(notes.length)
        for (const option of options) expect(groups.some((group) => group.key === option)).toBe(true)
      })
    )
  })
})
