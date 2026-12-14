/**
 * A table indented under a list item keeps its indent when a cell is edited (third audit, editor 3). The table was read
 * with its leading spaces and written back without them, so it left the item and split the list in two.
 */
import { Text } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { findTable, setCell, tableText } from '../../src/renderer/src/editor/table'

const NESTED = ['- Shopping list', '', '  | Item | Qty |', '  | ---- | --- |', '  | Eggs |     |', '- After']

describe('a table under a list item, edited (third audit, editor 3)', () => {
  it('is written back at its indent, every line of it', () => {
    const model = findTable(Text.of(NESTED), 5)!
    expect(model.indent).toBe('  ')
    expect(tableText(model, setCell(model, 1, 1, '2')).split('\n')).toEqual([
      '  | Item | Qty |',
      '  | ---- | --- |',
      '  | Eggs | 2   |'
    ])
  })

  it('is written at the margin when it stands there', () => {
    const model = findTable(Text.of(['| a | b |', '| - | - |', '| 1 | 2 |']), 1)!
    expect(model.indent).toBe('')
    expect(tableText(model, setCell(model, 1, 0, '3')).split('\n')[2]).toBe('| 3   | 2   |')
  })
})
