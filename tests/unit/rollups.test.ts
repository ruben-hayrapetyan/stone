import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { NoteMeta, RelationEdge, RollupFn, Task, ViewRollup } from '../../src/shared/types'
import { applyRollupFn, buildRelationIndex, evaluateRollup, relatedNotes } from '../../src/shared/rollups'

/**
 * Rollups, values computed from the notes across a relation (PROGRESS.md decision 227). A note naming the same
 * note twice in one property was counted twice, a date in a list rollup showed in Date's long form, and lists ran
 * together as `a,b, b`.
 */

const edge = (from: string, property: string, to: string): RelationEdge => ({ from, property, to })
const note = (relPath: string, frontmatter: Record<string, unknown> = {}, more: Partial<NoteMeta> = {}): NoteMeta =>
  ({ relPath, title: relPath.replace(/\.md$/, ''), frontmatter, taskCount: 0, words: 0, ...more }) as unknown as NoteMeta
const task = (status: Task['status']): Task => ({ status }) as Task
const DAY = new Date('2026-01-15T00:00:00Z')

describe('the notes across a relation', () => {
  const index = buildRelationIndex([edge('t1.md', 'project', 'a.md'), edge('t2.md', 'project', 'a.md'), edge('t1.md', 'owner', 'ann.md')])

  it('follows a relation out from a note, or back to it', () => {
    expect(relatedNotes(index, 't1.md', 'project', 'outgoing')).toEqual(['a.md'])
    expect(relatedNotes(index, 'a.md', 'project', 'incoming')).toEqual(['t1.md', 't2.md'])
    expect(relatedNotes(index, 'a.md', 'owner', 'incoming')).toEqual([])
    expect(relatedNotes(index, 'nobody.md', 'project', 'outgoing')).toEqual([])
  })

  it('counts a note once however many times it names the same note', () => {
    const twice = buildRelationIndex([edge('t.md', 'project', 'a.md'), edge('t.md', 'project', 'a.md')])
    expect(relatedNotes(twice, 'a.md', 'project', 'incoming')).toEqual(['t.md'])
    expect(relatedNotes(twice, 't.md', 'project', 'outgoing')).toEqual(['a.md'])
  })
})

describe('rollup functions', () => {
  it('counts every value, empty ones too', () => {
    expect(applyRollupFn('count', [1, '', null])).toBe('3')
  })

  it('sums and averages the numbers, numbers written as text included, to two places', () => {
    expect(applyRollupFn('sum', [1, '2', 'x', '', null, Infinity, 'Infinity', true])).toBe('3')
    expect([applyRollupFn('sum', [0.1, 0.2]), applyRollupFn('average', [1, 2]), applyRollupFn('average', [1, 2, 2])]).toEqual(['0.3', '1.5', '1.67'])
    expect([applyRollupFn('sum', ['x']), applyRollupFn('average', [])]).toEqual(['', ''])
  })

  it('finds the smallest and largest number', () => {
    expect([applyRollupFn('min', [3, '-1', 'x']), applyRollupFn('max', [3, '10']), applyRollupFn('max', [null])]).toEqual(['-1', '10', ''])
  })

  it('finds the earliest and latest day, from dates or text', () => {
    const values = ['2026-03-01', DAY, 'soon', '2026-02-01T10:00', null]
    expect([applyRollupFn('earliest', values), applyRollupFn('latest', values), applyRollupFn('latest', ['soon'])]).toEqual([
      '2026-01-15', '2026-03-01', ''
    ])
  })

  it('lists each value once, up to eight, then how many more', () => {
    expect(applyRollupFn('list', ['b', 'a', 'b', '', null])).toBe('b, a')
    expect(applyRollupFn('list', 'abcdefghij'.split(''))).toBe('a, b, c, d, e, f, g, h +2')
  })

  it('lists a date as its day and each item of a list', () => {
    expect(applyRollupFn('list', [DAY])).toBe('2026-01-15')
    expect(applyRollupFn('list', [['a', 'b'], ['b']])).toBe('a, b')
  })

  it('gives nothing for a function it does not know', () => {
    expect(applyRollupFn('median' as RollupFn, [1])).toBe('')
  })
})

describe('a rollup on a note', () => {
  const index = buildRelationIndex([edge('t1.md', 'project', 'a.md'), edge('t2.md', 'project', 'a.md'), edge('gone.md', 'project', 'a.md')])
  const notes = new Map([
    ['t1.md', note('t1.md', { hours: 2 }, { taskCount: 3, words: 100 })],
    ['t2.md', note('t2.md', { hours: '1.5' }, { taskCount: 1, words: 50 })]
  ])
  const tasks = new Map([['t1.md', [task('todo'), task('done'), task('cancelled'), task('doing')]]])
  const rollup = (fn: RollupFn, target: string): string =>
    evaluateRollup({ id: 'r', name: 'r', relation: 'project', direction: 'incoming', fn, target } as ViewRollup, 'a.md', index, notes, tasks)

  it('counts the related notes that exist', () => {
    expect(rollup('count', 'anything')).toBe('2')
  })

  it('reads a frontmatter key, the title, the words, the tasks and the open tasks of each', () => {
    expect([rollup('sum', 'hours'), rollup('list', 'title'), rollup('sum', 'words'), rollup('sum', 'tasks'), rollup('sum', 'open-tasks')]).toEqual([
      '3.5', 't1, t2', '150', '4', '2'
    ])
  })
})

describe('rollups, for any relations', () => {
  const path = fc.constantFrom('a.md', 'b.md', 'c.md')
  const edges = fc.array(fc.record({ from: path, property: fc.constantFrom('p', 'q'), to: path }), { maxLength: 12 })

  it('relates each pair once, and the same pairs either way round', () => {
    fc.assert(
      fc.property(edges, path, (list, at) => {
        const index = buildRelationIndex(list)
        const out = relatedNotes(index, at, 'p', 'outgoing')
        expect(new Set(out).size).toBe(out.length)
        expect(out.sort()).toEqual([...new Set(list.filter((e) => e.from === at && e.property === 'p').map((e) => e.to))].sort())
        for (const to of out) expect(relatedNotes(index, to, 'p', 'incoming')).toContain(at)
      })
    )
  })
})
