import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseQuery } from '../../src/shared/query'

/**
 * The `stone` query block (PROGRESS.md decision 226). A condition was read at whichever operator came first in a
 * list, anywhere in the text and inside longer words: `type is note` meant "is not e", `status is after school`
 * named a property "status is". `from: Projects/` matched no note, and `sort: due date desc` sorted by `due`.
 */

const filters = (condition: string) => parseQuery(`where: ${condition}`).view?.filters
const sorts = (sort: string) => parseQuery(`sort: ${sort}`).view?.sorts

describe('a block naming a saved view', () => {
  it('names the view and describes none', () => {
    expect(parseQuery('view: Active projects')).toEqual({ viewRef: 'Active projects', view: null, limit: null, warnings: [] })
  })

  it('lets the saved view win over one described beside it, and says so', () => {
    const parsed = parseQuery('view: Active\nwhere: status is open')
    expect(parsed).toMatchObject({ viewRef: 'Active', view: null })
    expect(parsed.warnings).toEqual(['This block names a saved view and describes one too — the saved view wins.'])
  })
})

describe('a block describing a view', () => {
  it('reads every setting', () => {
    const parsed = parseQuery(
      ['from: Projects', 'where: status is active', 'sort: due desc', 'as: Board', 'group: status', 'columns: title, status,, due', 'limit: 10'].join('\n')
    )
    expect(parsed.view).toMatchObject({
      folder: 'Projects',
      filters: [{ property: 'status', op: 'is', value: 'active' }],
      sorts: [{ property: 'due', direction: 'desc' }],
      kind: 'board',
      groupBy: 'status',
      columns: ['title', 'status', 'due'],
      source: 'notes'
    })
    expect([parsed.limit, parsed.viewRef, parsed.warnings]).toEqual([10, null, []])
  })

  it('reads the other names for each setting, and tasks as rows', () => {
    const parsed = parseQuery('folder: Work\nrows: Tasks\nkind: gallery\nfilter: done is yes\ngroupby: \nsource: anything')
    expect(parsed.view).toMatchObject({ folder: 'Work', source: 'notes', kind: 'gallery', groupBy: null })
    expect(parseQuery('source: tasks').view?.source).toBe('tasks')
  })

  it('takes a folder written with slashes around it', () => {
    expect(['from: Projects/', 'from: /Projects', 'from: /Work/Plans/'].map((line) => parseQuery(line).view?.folder)).toEqual([
      'Projects', 'Projects', 'Work/Plans'
    ])
  })

  it('skips blank lines and comments, and reads lines ended either way', () => {
    expect(parseQuery('# open work\r\n\r\nfrom: Work\r\n').view?.folder).toBe('Work')
  })

  it('describes no view with only a row count', () => {
    expect(parseQuery('limit: 2.7')).toMatchObject({ view: null, limit: 2 })
  })
})

describe('conditions', () => {
  it('reads each operator', () => {
    const read = (condition: string) => filters(condition)![0]
    expect(['a is b', 'a is not b', 'a contains b', 'a not contains b', 'a does not contain b', 'a before b', 'a after b'].map((c) => read(c).op)).toEqual([
      'is', 'is-not', 'contains', 'not-contains', 'not-contains', 'before', 'after'
    ])
    expect([read('a is empty'), read('a is not empty')]).toEqual([
      { property: 'a', op: 'empty', value: '' },
      { property: 'a', op: 'not-empty', value: '' }
    ])
  })

  it('reads the operator in any case, and keeps the value as written', () => {
    expect(filters('Status IS Active')).toEqual([{ property: 'Status', op: 'is', value: 'Active' }])
  })

  it('reads the first operator in the condition, so a value may hold another', () => {
    expect(filters('status is after school')).toEqual([{ property: 'status', op: 'is', value: 'after school' }])
    expect(filters('title contains is')).toEqual([{ property: 'title', op: 'contains', value: 'is' }])
    expect(filters('due date before 2026-02-01')).toEqual([{ property: 'due date', op: 'before', value: '2026-02-01' }])
  })

  it('reads an operator only as a whole word', () => {
    expect(filters('type is note')).toEqual([{ property: 'type', op: 'is', value: 'note' }])
    expect(filters('mood is emptyish')).toEqual([{ property: 'mood', op: 'is', value: 'emptyish' }])
    expect(filters('status is')).toEqual([{ property: 'status', op: 'is', value: '' }])
  })
})

describe('sorts', () => {
  it('sorts ascending unless the last word says otherwise', () => {
    expect([sorts('due'), sorts('due DESC'), sorts('due descending'), sorts('due ascending')]).toEqual([
      [{ property: 'due', direction: 'asc' }],
      [{ property: 'due', direction: 'desc' }],
      [{ property: 'due', direction: 'desc' }],
      [{ property: 'due', direction: 'asc' }]
    ])
  })

  it('sorts by a property whose name holds spaces', () => {
    expect(sorts('due date desc')).toEqual([{ property: 'due date', direction: 'desc' }])
    expect(sorts('due date')).toEqual([{ property: 'due date', direction: 'asc' }])
    expect(sorts('due constructor')).toEqual([{ property: 'due constructor', direction: 'asc' }])
  })

  it('adds no sort without a property', () => {
    expect([sorts(''), sorts('desc')]).toEqual([[], []])
  })
})

describe('what the block warns about', () => {
  it('names each line it could not use', () => {
    expect(parseQuery('just words\ncolour: red\nas: pie\nwhere: no operator here\nlimit: ten\nlimit: 0').warnings).toEqual([
      'Ignored "just words" — every line is written as `key: value`.',
      'Ignored unknown setting "colour".',
      '"pie" is not a shape. Try: table, board, gallery, timeline, list.',
      'Could not read the condition "no operator here".',
      '"ten" is not a row count.',
      '"0" is not a row count.'
    ])
  })
})

describe('conditions, for any property and value', () => {
  // Words that start like an operator, where a reading without word boundaries goes wrong.
  const word = fc.oneof(fc.stringMatching(/^[a-z]{1,8}$/), fc.constantFrom('note', 'notable', 'emptyish', 'island', 'afterglow', 'beforehand', 'containers', 'isle'))
  const words = fc.array(word, { minLength: 1, maxLength: 3 }).map((w) => w.join(' '))
  const operator = fc.constantFrom(['is', 'is'], ['is not', 'is-not'], ['contains', 'contains'], ['before', 'before'], ['after', 'after'])

  it('reads back the property, operator and value it was written with, when the property names no operator', () => {
    const operatorWords = new Set(['is', 'not', 'contains', 'contain', 'does', 'before', 'after', 'empty'])
    fc.assert(
      fc.property(words, operator, word, (property, [text, op], value) => {
        fc.pre(!property.split(' ').some((w) => operatorWords.has(w)) && !operatorWords.has(value))
        expect(filters(`${property} ${text} ${value}`)).toEqual([{ property, op, value }])
      })
    )
  })
})
