import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  MAX_COLUMNS,
  MAX_SPLITS,
  canSplit,
  columnsOf,
  insertPane,
  leaveColumn,
  setColumnSizes,
  setRowSizes,
  settleGrid,
  splitRefusal,
  type GridPane,
  type SplitDirection
} from '../../src/renderer/src/lib/pane-grid'

const pane = (id: string, extra: Partial<GridPane> = {}): GridPane => ({ id, size: 1, ...extra })
const ids = (panes: GridPane[]): string => panes.map((p) => p.id).join(',')
const shape = (panes: GridPane[]): string[][] => columnsOf(panes).map((c) => c.panes.map((i) => panes[i].id))

describe('columnsOf', () => {
  it('reads each pane as its own column unless it names another', () => {
    expect(columnsOf([pane('a'), pane('b', { column: 'a' }), pane('c')])).toEqual([
      { column: 'a', panes: [0, 1] },
      { column: 'c', panes: [2] }
    ])
  })

  it('has no columns without panes', () => {
    expect(columnsOf([])).toEqual([])
  })
})

describe('insertPane', () => {
  const grid = [pane('a'), pane('b', { column: 'a' }), pane('c')]

  it('splits right into a new column after the whole column', () => {
    expect(shape(insertPane(grid, 0, pane('n'), 'right'))).toEqual([['a', 'b'], ['n'], ['c']])
  })

  it('splits down into the same column, just below', () => {
    expect(shape(insertPane(grid, 0, pane('n'), 'down'))).toEqual([['a', 'n', 'b'], ['c']])
    expect(shape(insertPane(grid, 2, pane('n'), 'down'))).toEqual([['a', 'b'], ['c', 'n']])
  })
})

describe('leaveColumn', () => {
  it('gives a pane a column of its own, even the one whose name the column carries', () => {
    const grid = [pane('a'), pane('b', { column: 'a' })]
    const moved = leaveColumn(grid[0], 'col-9')
    expect(moved.column).toBe('col-9')
    expect(shape([moved, grid[1]])).toEqual([['a'], ['b']])
  })
})

describe('canSplit', () => {
  it('allows six panes, and four columns of them', () => {
    const five = ['a', 'b', 'c', 'd', 'e'].map((id) => pane(id, { column: 'x' }))
    expect(canSplit(five, 'down')).toBe(true)
    expect(canSplit([...five, pane('f', { column: 'x' })], 'down')).toBe(false)
    const four = ['a', 'b', 'c', 'd'].map((id) => pane(id))
    expect(canSplit(four, 'right')).toBe(false)
    expect(canSplit(four, 'down')).toBe(true)
    expect(MAX_SPLITS).toBe(6)
    expect(MAX_COLUMNS).toBe(4)
  })
})

describe('splitRefusal', () => {
  const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => pane(id, { column: 'a' }))
  const four = ['a', 'b', 'c', 'd'].map((id) => pane(id))

  it('says there are six splits at most, whichever way the split goes', () => {
    expect(splitRefusal(six, 'down')).toBe('Six splits at most. Close one to split again.')
    expect(splitRefusal(six, 'right')).toBe('Six splits at most. Close one to split again.')
  })

  it('says to split down when four columns are side by side already', () => {
    expect(splitRefusal(four, 'right')).toBe('Four splits side by side at most. Split down instead.')
    expect(splitRefusal(four, 'down')).toBeNull()
  })

  it('has nothing to say while there is room', () => {
    expect(splitRefusal([pane('a')], 'right')).toBeNull()
  })
})

describe('splitRefusal, for any layout', () => {
  it('refuses exactly the splits canSplit turns down', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 5 }), { maxLength: 8 }), fc.constantFrom<SplitDirection>('right', 'down'), (columns, direction) => {
        const panes = columns.map((column, i) => pane(`p${i}`, { column: `c${column}` }))
        expect(splitRefusal(panes, direction) === null).toBe(canSplit(panes, direction))
      })
    )
  })
})

describe('settleGrid', () => {
  it('brings a column’s panes together after its first', () => {
    expect(ids(settleGrid([pane('a'), pane('c'), pane('b', { column: 'a' })]))).toBe('a,b,c')
  })

  it('gives every pane of a column the column’s width, the first pane’s, summing to the column count', () => {
    const settled = settleGrid([pane('a', { size: 3 }), pane('b', { column: 'a', size: 9 }), pane('c', { size: 1 })])
    expect(settled.map((p) => p.size)).toEqual([1.5, 1.5, 0.5])
  })

  it('shares each column’s height among its panes, summing to how many there are', () => {
    const settled = settleGrid([pane('a', { height: 1 }), pane('b', { column: 'a', height: 3 }), pane('c')])
    expect(settled.map((p) => p.height)).toEqual([0.5, 1.5, 1])
  })

  it('treats a missing or broken width or height as 1', () => {
    const settled = settleGrid([pane('a', { size: 0, height: -2 }), pane('b', { size: Number.NaN })])
    expect(settled.map((p) => [p.size, p.height])).toEqual([
      [1, 1],
      [1, 1]
    ])
  })
})

describe('setColumnSizes and setRowSizes', () => {
  const grid = settleGrid([pane('a'), pane('b', { column: 'a' }), pane('c')])

  it('sets the columns’ widths, every pane of a column alike', () => {
    expect(setColumnSizes(grid, [3, 1]).map((p) => p.size)).toEqual([1.5, 1.5, 0.5])
  })

  it('sets the heights in one column and leaves the others', () => {
    expect(setRowSizes(grid, 0, [1, 3]).map((p) => p.height)).toEqual([0.5, 1.5, 1])
  })

  it('ignores a list of the wrong length', () => {
    expect(setColumnSizes(grid, [1])).toBe(grid)
    expect(setRowSizes(grid, 0, [1])).toBe(grid)
    expect(setRowSizes(grid, 5, [1])).toBe(grid)
  })
})

describe('the grid, for any splits', () => {
  it('keeps each column together, widths summing to the columns and heights to each column’s panes', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.nat(), fc.boolean()), { maxLength: 12 }), (steps) => {
        let grid: GridPane[] = settleGrid([pane('p0')])
        steps.forEach(([at, down], n) => {
          const direction = down ? 'down' : 'right'
          if (!canSplit(grid, direction)) return
          grid = settleGrid(insertPane(grid, at % grid.length, pane(`p${n + 1}`), direction))
        })
        const columns = columnsOf(grid)
        expect(grid.length).toBeLessThanOrEqual(MAX_SPLITS)
        expect(columns.length).toBeLessThanOrEqual(MAX_COLUMNS)
        columns.forEach((column, c) => {
          column.panes.forEach((index, k) => {
            if (k > 0) expect(index).toBe(column.panes[k - 1] + 1)
          })
          const heights = column.panes.reduce((sum, i) => sum + grid[i].height!, 0)
          expect(heights).toBeCloseTo(column.panes.length)
          if (c > 0) expect(column.panes[0]).toBe(columns[c - 1].panes.at(-1)! + 1)
        })
        const widths = columns.reduce((sum, column) => sum + grid[column.panes[0]].size, 0)
        expect(widths).toBeCloseTo(columns.length)
      })
    )
  })
})
