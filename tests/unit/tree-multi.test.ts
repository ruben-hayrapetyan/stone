import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { actedOn, clickSelection, intoItself, keepDrawn, movesInto, NOTHING_SELECTED, rowList, selectAll, topLevel, type Row, type Selection } from '../../src/renderer/src/lib/tree-multi'

const note = (path: string): Row => ({ kind: 'note', path })
const folder = (path: string): Row => ({ kind: 'folder', path })

const A = note('A.md')
const P = folder('Projects')
const P1 = note('Projects/One.md')
const P2 = note('Projects/Two.md')
const Z = note('Z.md')
const order = [A, P, P1, P2, Z]
const paths = (selection: Selection): string[] => selection.rows.map((row) => row.path)

describe('clickSelection', () => {
  it('selects only the row on a plain click', () => {
    const before = { rows: [A, Z], anchor: A }
    expect(clickSelection(before, P1, 'plain', order)).toEqual({ rows: [P1], anchor: P1 })
  })

  it('adds a row with a toggle click, and takes it away with another', () => {
    const one = clickSelection(NOTHING_SELECTED, A, 'plain', order)
    const two = clickSelection(one, Z, 'toggle', order)
    expect(paths(two)).toEqual(['A.md', 'Z.md'])
    expect(paths(clickSelection(two, A, 'toggle', order))).toEqual(['Z.md'])
  })

  it('selects every row from the anchor to the row on a range click, in either direction', () => {
    const from = clickSelection(NOTHING_SELECTED, P1, 'plain', order)
    expect(paths(clickSelection(from, Z, 'range', order))).toEqual(['Projects/One.md', 'Projects/Two.md', 'Z.md'])
    expect(paths(clickSelection(from, A, 'range', order))).toEqual(['A.md', 'Projects', 'Projects/One.md'])
  })

  it('keeps the anchor through range clicks, so a second one replaces the first range', () => {
    const from = clickSelection(NOTHING_SELECTED, P1, 'plain', order)
    const down = clickSelection(from, Z, 'range', order)
    expect(down.anchor).toEqual(P1)
    expect(paths(clickSelection(down, P, 'range', order))).toEqual(['Projects', 'Projects/One.md'])
  })

  it('treats a range click with no anchor, or one no longer shown, as a plain click', () => {
    expect(clickSelection(NOTHING_SELECTED, Z, 'range', order)).toEqual({ rows: [Z], anchor: Z })
    expect(clickSelection({ rows: [note('Gone.md')], anchor: note('Gone.md') }, Z, 'range', order)).toEqual({ rows: [Z], anchor: Z })
  })

  it('tells a note from a folder of the same path', () => {
    const both = clickSelection(clickSelection(NOTHING_SELECTED, folder('X'), 'plain', order), note('X'), 'toggle', order)
    expect(both.rows).toEqual([folder('X'), note('X')])
  })
})

describe('topLevel', () => {
  it('leaves out what a selected folder already holds, since moving the folder moves it', () => {
    expect(topLevel([P1, P, Z, folder('Projects/2027')])).toEqual([P, Z])
  })

  it('keeps a note whose name only starts like a selected folder’s', () => {
    expect(topLevel([P, note('Projects plan.md')])).toEqual([P, note('Projects plan.md')])
  })
})

describe('actedOn', () => {
  it('is the whole selection when the row is part of several selected', () => {
    expect(actedOn({ rows: [P1, P, Z], anchor: Z }, Z)).toEqual([P, Z])
  })

  it('is only the row when it is not selected, or selected alone', () => {
    expect(actedOn({ rows: [A, Z], anchor: A }, P1)).toEqual([P1])
    expect(actedOn({ rows: [A], anchor: A }, A)).toEqual([A])
  })
})

describe('movesInto', () => {
  it('moves each row that would go somewhere, and skips those already there or going into themselves', () => {
    expect(movesInto([A, P1, P, folder('Archive')], 'Projects')).toEqual([
      { kind: 'note', from: 'A.md', to: 'Projects' },
      { kind: 'folder', from: 'Archive', to: 'Projects' }
    ])
  })
})

describe('intoItself (decision 167)', () => {
  it('names the folder among the rows that the target is, or is inside', () => {
    expect(intoItself([A, P], 'Projects/Old')).toEqual(P)
    expect(intoItself([A, P], 'Projects')).toEqual(P)
  })

  it('is null when every folder among the rows is outside the target, a name that only starts the same included', () => {
    expect(intoItself([A, P, P1], 'Archive')).toBeNull()
    expect(intoItself([folder('Pro')], 'Projects')).toBeNull()
    expect(intoItself([P1], 'Projects/One.md')).toBeNull()
  })
})

describe('intoItself, for any rows and target', () => {
  const names = fc.constantFrom('a', 'b', 'ab')
  const pathOf = fc.array(names, { minLength: 1, maxLength: 3 }).map((parts) => parts.join('/'))
  const rowOf = fc.record({ kind: fc.constantFrom<'note' | 'folder'>('note', 'folder'), path: pathOf })
  const parentOf = (rel: string): string => (rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '')

  it('leaves movesInto to move every top-level row not already there when it finds none', () => {
    fc.assert(
      fc.property(fc.array(rowOf, { maxLength: 5 }), pathOf, (rows, into) => {
        fc.pre(intoItself(rows, into) === null)
        expect(movesInto(rows, into).length).toBe(topLevel(rows).filter((row) => parentOf(row.path) !== into).length)
      })
    )
  })
})

describe('keepDrawn', () => {
  it('drops rows no longer drawn, as a collapsed folder or the filter hides them, and keeps the anchor', () => {
    const selection: Selection = { rows: [P1, P2, Z], anchor: P1 }
    expect(keepDrawn(selection, (row) => row !== P1 && row !== P2)).toEqual({ rows: [Z], anchor: P1 })
  })

  it('is the same selection when every row is still drawn, so nothing draws again', () => {
    const selection: Selection = { rows: [A, Z], anchor: Z }
    expect(keepDrawn(selection, () => true)).toBe(selection)
  })
})

describe('selectAll', () => {
  it('selects every row shown, keeping where a range starts', () => {
    expect(selectAll({ rows: [A], anchor: A }, order)).toEqual({ rows: order, anchor: A })
  })
})

describe('rowList', () => {
  it('names each row on a line of its own, a folder with a slash after it', () => {
    expect(rowList([A, P, P1])).toBe('A.md\nProjects/\nProjects/One.md')
  })

  it('names the first ten and counts the rest', () => {
    const many = Array.from({ length: 13 }, (_, i) => note(`N${i + 1}.md`))
    const lines = rowList(many).split('\n')
    expect(lines).toHaveLength(11)
    expect(lines[9]).toBe('N10.md')
    expect(lines[10]).toBe('and 3 more')
  })
})

describe('the tree’s selection, for any clicks', () => {
  const row = fc.constantFrom(...order)
  const how = fc.constantFrom<'plain' | 'toggle' | 'range'>('plain', 'toggle', 'range')

  it('never holds a row twice, and holds only rows that are shown', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(row, how), { maxLength: 12 }), (clicks) => {
        let selection: Selection = NOTHING_SELECTED
        for (const [clicked, way] of clicks) selection = clickSelection(selection, clicked, way, order)
        const keys = selection.rows.map((r) => `${r.kind}:${r.path}`)
        expect(new Set(keys).size).toBe(keys.length)
        for (const selected of selection.rows) expect(order).toContainEqual(selected)
      })
    )
  })

  it('keeps, in order, only the selected rows still drawn', () => {
    fc.assert(
      fc.property(fc.subarray(order), fc.subarray(order), (rows, drawn) => {
        const kept = keepDrawn({ rows, anchor: null }, (row) => drawn.includes(row))
        expect(kept.rows).toEqual(rows.filter((row) => drawn.includes(row)))
      })
    )
  })

  it('has no row inside another once reduced to its top level', () => {
    fc.assert(
      fc.property(fc.subarray(order), (rows) => {
        const top = topLevel(rows)
        for (const one of top) for (const other of top) expect(one.path.startsWith(`${other.path}/`)).toBe(false)
      })
    )
  })
})
