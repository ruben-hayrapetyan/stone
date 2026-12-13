/**
 * A note added from a view reads back with the values that keep it in the view (PROGRESS.md decision 423). Adding a
 * row to a filtered view writes each `is` filter's value into the new note so it stays in sight. They were written as
 * typed, so a view of `status is Done: yes` gave a note whose frontmatter did not parse, `channel is #general` one
 * whose channel was empty, and two filters on one property wrote the key twice, which YAML refuses. They are now
 * written as a table cell writes them (decision 191).
 */
import fc from 'fast-check'
import matter from 'gray-matter'
import { describe, expect, it } from 'vitest'
import { newRowFrontmatter } from '../../src/shared/view-query'
import type { FilterOp, PropertyType, SavedView } from '../../src/shared/types'

const TYPES: Record<string, PropertyType> = { price: 'number', people: 'multi', status: 'select' }
const typeOf = (key: string): PropertyType => TYPES[key] ?? 'text'

const view = (filters: [string, FilterOp, string][], groupBy: string | null = null): SavedView => ({
  id: 'v',
  name: 'V',
  icon: '',
  kind: 'board',
  source: 'notes',
  folder: '',
  filters: filters.map(([property, op, value]) => ({ property, op, value })),
  sorts: [],
  groupBy,
  columns: []
})

/** The new note's frontmatter as YAML reads it. */
const readBack = (content: string): Record<string, unknown> =>
  matter(content, { cache: false } as never).data as Record<string, unknown>

describe('a note added from a view (decision 423)', () => {
  it("reads back with a filter's value that holds YAML's own marks", () => {
    const content = newRowFrontmatter(view([['status', 'is', 'Done: yes'], ['channel', 'is', '#general'],
      ['owner', 'is', '@ann']]), undefined, typeOf)
    expect(readBack(content)).toEqual({ status: 'Done: yes', channel: '#general', owner: '@ann' })
  })

  it('writes a property once, where two filters or a filter and the column name it', () => {
    expect(readBack(newRowFrontmatter(view([['status', 'is', 'todo'], ['status', 'is', 'Todo']]), undefined, typeOf)))
      .toEqual({ status: 'Todo' })
    expect(readBack(newRowFrontmatter(view([['status', 'is', 'todo']], 'status'), 'todo', typeOf))).toEqual({
      status: 'todo'
    })
  })

  it("writes a value as its property's type", () => {
    const content = newRowFrontmatter(view([['price', 'is', '10']], 'people'), 'Ann', typeOf)
    expect(readBack(content)).toEqual({ price: 10, people: ['Ann'] })
  })

  it("leaves out what the file itself gives, a filter that isn't `is`, and an empty value", () => {
    const filters: [string, FilterOp, string][] = [['tag', 'is', 'work'], ['status', 'is-not', 'done'],
      ['owner', 'is', '  '], ['size', 'contains', 'big']]
    expect(newRowFrontmatter(view(filters, 'folder'), 'Projects', typeOf)).toBe('')
    expect(newRowFrontmatter(view([], 'status'), undefined, typeOf)).toBe('')
    expect(newRowFrontmatter(view([], 'status'), '', typeOf)).toBe('')
  })

  it('opens the note under its frontmatter', () => {
    expect(newRowFrontmatter(view([['status', 'is', 'todo']]), undefined, typeOf)).toBe('---\nstatus: todo\n---\n\n')
  })
})

describe('a note added from a view, for any value typed in its filter (decision 423)', () => {
  it('reads back with that value', () => {
    const typed = fc.string({ minLength: 1, maxLength: 30 }).map((text) => text.replace(/[\r\n]/g, ' ').trim())
      .filter((text) => text.length > 0)
    fc.assert(
      fc.property(typed, (value) => {
        expect(readBack(newRowFrontmatter(view([['note', 'is', value]]), undefined, typeOf))).toEqual({ note: value })
      })
    )
  })
})
