/**
 * A board's columns are named and ordered as the table shows and sorts the values, and a board grouped by what the
 * file itself says takes no drops (PROGRESS.md decision 588, the third audit's canvas-views 20). Grouped by
 * `priority` the columns ran 1, 10, 2, 3; by `done` they read "false" and "true" where the table says No and Yes; by
 * `owner` "[[Anna]]" where it says Anna; and a card dropped on a board grouped by folder was refused only after the
 * drop, with an error.
 */
import { describe, expect, it } from 'vitest'
import { boardTakesDrops, groupLabel, groupRows } from '../../src/shared/view-query'
import type { NoteMeta, PropertyType } from '../../src/shared/types'

const note = (title: string, frontmatter: Record<string, unknown>, relPath = `${title}.md`): NoteMeta =>
  ({ relPath, title, mtime: 0, frontmatter, tags: [], taskCount: 0, doneCount: 0 }) as unknown as NoteMeta
const keys = (notes: NoteMeta[], groupBy: string, type?: PropertyType): string[] =>
  groupRows(notes, groupBy, [], type).map((group) => group.key)

describe('the order of a board’s columns (decision 588)', () => {
  it('runs numbers by their value, as the table sorts them', () => {
    const notes = [1, 10, 2, 3].map((n) => note(`P${n}`, { priority: n }))
    expect(keys(notes, 'priority', 'number')).toEqual(['1', '2', '3', '10'])
    const less = note('Less', { priority: -1.5 })
    expect(keys([...notes, less], 'priority', 'number')).toEqual(['-1.5', '1', '2', '3', '10'])
  })

  it('runs words with numbers in them as the table does, and leaves no value last', () => {
    const notes = [note('A', { stage: 'Step 10' }), note('B', { stage: 'step 2' }), note('C', {})]
    expect(keys(notes, 'stage')).toEqual(['step 2', 'Step 10', ''])
  })

  it('puts Yes before No for a checkbox, as the table sorts it', () => {
    expect(keys([note('A', { done: false }), note('B', { done: true })], 'done', 'checkbox')).toEqual(['true', 'false'])
  })

  it('runs a relation by the notes it names', () => {
    const notes = [note('A', { owner: '[[Zed]]' }), note('B', { owner: '[[Anna]]' })]
    expect(keys(notes, 'owner', 'relation')).toEqual(['[[Anna]]', '[[Zed]]'])
  })
})

describe('the name of a board’s column (decision 588)', () => {
  it('is the value as its cell shows it', () => {
    expect(groupLabel('true', 'done', 'checkbox')).toBe('Yes')
    expect(groupLabel('false', 'done', 'checkbox')).toBe('No')
    expect(groupLabel('[[Anna]]', 'owner', 'relation')).toBe('Anna')
    expect(groupLabel('Anna', 'owner', 'relation')).toBe('Anna')
    expect(groupLabel('doing', 'status', 'text')).toBe('doing')
  })

  it('says "Vault root" for notes at the top when grouped by folder, and "No value" for a property not set', () => {
    expect(groupLabel('', 'folder', 'text')).toBe('Vault root')
    expect(groupLabel('', 'status', 'text')).toBe('No value')
  })
})

describe('which boards take a dropped card (decision 588)', () => {
  it('are those grouped by a property the note’s frontmatter holds', () => {
    expect(boardTakesDrops('status')).toBe(true)
    expect(boardTakesDrops('done')).toBe(true)
  })

  it('are not those grouped by what the file itself says, or not grouped', () => {
    expect(['title', 'folder', 'tag', 'edited', 'tasks', null].map(boardTakesDrops)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false
    ])
  })
})
