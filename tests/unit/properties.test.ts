import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { compareProperty, formatProperty, inferProperties, relationTargets, valueToStrings } from '../../src/shared/properties'

/**
 * Properties over frontmatter: the vault's column types, their options, how a value shows and sorts (PROGRESS.md
 * decision 224). A column's type and its options' order once depended on the order the notes were read in, a
 * relation written as one string showed as `A]], [[B`, and a mapping showed as `[object Object]`.
 */

const typeOf = (...notes: Record<string, unknown>[]) => inferProperties(notes).map((p) => p.type)[0]
const DAY = new Date('2026-01-15T00:00:00Z')

describe('the type of a column', () => {
  it('reads each kind of value', () => {
    expect([typeOf({ k: true }), typeOf({ k: 3 }), typeOf({ k: '42' }), typeOf({ k: '-1.5' })]).toEqual(['checkbox', 'number', 'number', 'number'])
    expect([typeOf({ k: DAY }), typeOf({ k: '2026-01-15' }), typeOf({ k: '2026-01-15 10:00' }), typeOf({ k: '2026-01-15T10:00' })]).toEqual(Array(4).fill('date'))
    expect(typeOf({ k: 'https://x.com/a' })).toBe('url')
    expect([typeOf({ k: '[[A]]' }), typeOf({ k: ['[[A]]', ' [[B]] '] }), typeOf({ k: [['A'], null] })]).toEqual(['relation', 'relation', 'relation'])
    expect([typeOf({ k: ['a', 'b'] }), typeOf({ k: [] }), typeOf({ k: [null, ''] }), typeOf({ k: ['[[A]]', 'b'] })]).toEqual(Array(4).fill('multi'))
    expect([typeOf({ k: { n: 1 } }, { k: { n: 2 } }, { k: { n: 3 } }), typeOf({ k: 'a sentence long enough that it is never a select option' })]).toEqual(['text', 'text'])
  })

  it('leaves out the keys Stone shows itself, and empty values', () => {
    const notes = [{ icon: '🪨', cover: 'c.png', title: 'T', aliases: ['a'], tags: ['t'], empty: '', none: null }]
    expect(inferProperties(notes)).toEqual([])
  })

  it('makes a column a list when any note writes a list', () => {
    expect(typeOf({ k: ['a'] }, { k: 'b' })).toBe('multi')
    expect(typeOf({ k: 'b' }, { k: ['a'] })).toBe('multi')
  })

  it('takes the less specific type when notes disagree', () => {
    expect(typeOf({ k: true }, { k: '2026-01-15' })).toBe('date')
    expect(typeOf({ k: '2026-01-15' }, { k: 3 })).toBe('number')
  })

  it('makes a column text when two notes disagree on types of the same rank, whatever their order', () => {
    const url = (n: number) => ({ k: `https://x.com/${n}` })
    expect(typeOf(url(1), url(2), { k: 42 })).toBe('text')
    expect(typeOf({ k: 42 }, url(1), url(2))).toBe('text')
  })
})

describe('select columns and their options', () => {
  it('makes a text column with few repeated short values a select, the commonest first, ties by name', () => {
    const notes = [{ s: 'open' }, { s: 'done' }, { s: 'open' }, { s: 'done' }, { s: 'later' }, { s: 'later' }, { s: 'later' }]
    expect(inferProperties(notes)).toEqual([{ key: 's', type: 'select', options: ['later', 'done', 'open'], count: 7 }])
  })

  it('keeps text with long values, or with many different ones', () => {
    const long = 'x'.repeat(33)
    expect(typeOf({ s: long }, { s: long })).toBe('text')
    expect(typeOf({ s: 'a' }, { s: 'b' }, { s: 'c' })).toBe('text')
  })

  it('lists a list column’s values, at most sixty, and no options for other types', () => {
    expect(inferProperties([{ t: ['x', 'y'] }, { t: ['y'] }])[0].options).toEqual(['y', 'x'])
    const many = Array.from({ length: 70 }, (_, i) => `v${String(i).padStart(2, '0')}`)
    expect(inferProperties([{ t: many }])[0].options).toHaveLength(60)
    expect(inferProperties([{ n: 1 }, { n: 1 }])[0].options).toEqual([])
  })

  it('orders columns by how many notes use them, then by name', () => {
    expect(inferProperties([{ b: 1, a: 1, c: 1 }, { c: 2 }]).map((p) => [p.key, p.count])).toEqual([['c', 2], ['a', 1], ['b', 1]])
  })
})

describe('values as text', () => {
  it('lists the values, a date as its day, and leaves out empty ones', () => {
    expect([valueToStrings(null), valueToStrings(''), valueToStrings(0), valueToStrings(false), valueToStrings(DAY)]).toEqual([
      [], [], ['0'], ['false'], ['2026-01-15']
    ])
    expect(valueToStrings(['a', '', null, 2])).toEqual(['a', '2'])
  })

  it('writes a mapping as its data', () => {
    expect(valueToStrings({ name: 'x' })).toEqual(['{"name":"x"}'])
  })
})

describe('the notes a relation names', () => {
  it('reads one link, several in a string, and a list of either', () => {
    expect(relationTargets('[[A]]')).toEqual(['A'])
    expect(relationTargets('[[A]], [[B|Bee]] and [[C#Part]] [[D^block]]')).toEqual(['A', 'B', 'C', 'D'])
    expect(relationTargets(['[[A]]', '[[B]]', null])).toEqual(['A', 'B'])
  })

  it('reads YAML’s unquoted link, which arrives as a list in a list', () => {
    expect(relationTargets([['A'], ['B']])).toEqual(['A', 'B'])
    expect(relationTargets([['Smith', 'J']])).toEqual(['Smith, J'])
    expect(relationTargets([[]])).toEqual([])
  })

  it('reads nothing from no value, plain text or an empty link', () => {
    expect([relationTargets(null), relationTargets('plain'), relationTargets('[[ ]]')]).toEqual([[], [], []])
  })
})

describe('showing a value', () => {
  it('shows nothing for no value, and a checkbox as yes or no', () => {
    expect([formatProperty(null, 'text'), formatProperty('', 'text')]).toEqual(['', ''])
    expect([formatProperty(true, 'checkbox'), formatProperty(false, 'checkbox')]).toEqual(['Yes', 'No'])
  })

  it('shows a date as its day, with the time when one was written', () => {
    expect(formatProperty(DAY, 'date')).toBe('2026-01-15')
    expect(formatProperty('2026-01-15T10:00:00', 'date')).toBe('2026-01-15 10:00')
    expect(formatProperty(DAY, 'text')).toBe('2026-01-15')
  })

  it('shows the notes a relation names, however its links were written', () => {
    expect(formatProperty('[[A]]', 'relation')).toBe('A')
    expect(formatProperty('[[A]], [[B]]', 'relation')).toBe('A, B')
    expect(formatProperty(['[[A]]', '[[B|Bee]]'], 'relation')).toBe('A, B')
    expect(formatProperty([['A'], ['B']], 'relation')).toBe('A, B')
  })

  it('shows a list joined, and anything else as written', () => {
    expect(formatProperty(['a', '', 'b'], 'multi')).toBe('a, b')
    expect([formatProperty(3, 'number'), formatProperty('hi', 'text'), formatProperty({ name: 'x' }, 'text')]).toEqual(['3', 'hi', '{"name":"x"}'])
  })
})

describe('sorting by a value', () => {
  it('puts empty values last, either way round', () => {
    expect([compareProperty(null, '', 'text'), compareProperty('', 'a', 'text'), compareProperty('a', null, 'text')]).toEqual([0, 1, -1])
  })

  it('sorts numbers by size, ticked boxes first, and text in reading order', () => {
    expect(compareProperty('10', 9, 'number')).toBeGreaterThan(0)
    expect(compareProperty(true, false, 'checkbox')).toBeLessThan(0)
    expect(compareProperty('item 2', 'item 10', 'text')).toBeLessThan(0)
    expect(compareProperty('a', 'A', 'text')).toBe(0)
  })
})

describe('the vault’s columns, for any notes in any order', () => {
  const value = fc.oneof(
    fc.boolean(),
    fc.integer({ min: -5, max: 5 }),
    fc.constantFrom('https://x.com', '[[A]]', '[[B]]', '2026-01-15', 'open', 'done', '7', 'a long free text value, never an option here'),
    fc.array(fc.constantFrom('x', 'y', '[[A]]'), { maxLength: 3 }),
    fc.constant(null)
  )
  const note = fc.dictionary(fc.constantFrom('a', 'b', 'c'), value)
  const notesInTwoOrders = fc.array(note, { maxLength: 8 }).chain((notes) =>
    fc.tuple(fc.constant(notes), fc.shuffledSubarray(notes, { minLength: notes.length, maxLength: notes.length }))
  )

  it('gives the same columns, types and options', () => {
    fc.assert(
      fc.property(notesInTwoOrders, ([notes, shuffled]) => {
        expect(inferProperties(shuffled)).toEqual(inferProperties(notes))
      })
    )
  })
})
