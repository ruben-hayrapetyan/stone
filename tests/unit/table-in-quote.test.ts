/**
 * A table inside a callout or a quote is a table (third audit, editor 6). Its rows start with `>`, and Stone took a
 * table row to start with `|`, so it drew three lines of pipes where Obsidian, and Stone's own export, draw a table.
 */
import { Text } from '@codemirror/state'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { findTable, serialize, setCell, tableText } from '../../src/renderer/src/editor/table'
import { factsOf, TABLE_ROW, TABLE_RULE } from '../../src/renderer/src/editor/line-facts'
import { tableLine } from '../../src/shared/table-model'

const CALLOUT = ['> [!note] Prices', '> | Col | Val |', '> | --- | --- |', '> | x | 1 |', '', 'After.']

describe('a table line’s quote marks and indent', () => {
  it('are split from the row, and say how deep in quotes the row is', () => {
    expect(tableLine('> | a | b |')).toEqual({ prefix: '> ', row: '| a | b |', depth: 1 })
    expect(tableLine('>| a |')).toEqual({ prefix: '>', row: '| a |', depth: 1 })
    expect(tableLine('> > | a |')).toEqual({ prefix: '> > ', row: '| a |', depth: 2 })
    expect(tableLine('  | a |')).toEqual({ prefix: '  ', row: '| a |', depth: 0 })
    expect(tableLine('| a |')).toEqual({ prefix: '', row: '| a |', depth: 0 })
  })
})

describe('a table in a callout (third audit, editor 6)', () => {
  it('is read from any of its rows, the quote marks left out of its cells', () => {
    const model = findTable(Text.of(CALLOUT), 4)!
    expect(model).toMatchObject({ fromLine: 2, toLine: 4, rows: [['Col', 'Val'], ['x', '1']], indent: '> ' })
  })

  it('is written back inside the callout, every line of it', () => {
    const model = findTable(Text.of(CALLOUT), 2)!
    expect(tableText(model, setCell(model, 1, 1, '2')).split('\n')).toEqual([
      '> | Col | Val |',
      '> | --- | --- |',
      '> | x   | 2   |'
    ])
  })

  it('ends where the quote does: a row outside it is another table’s', () => {
    const doc = Text.of(['> | a | b |', '> | - | - |', '> | 1 | 2 |', '| 3 | 4 |'])
    expect(findTable(doc, 1)?.toLine).toBe(3)
    expect(findTable(doc, 4)).toBeNull()
  })

  it('has rows and a rule the editor knows as a table’s', () => {
    const facts = factsOf(Text.of(CALLOUT))
    expect([2, 3, 4].map((line) => facts.is(line, TABLE_ROW))).toEqual([true, true, true])
    expect(facts.is(3, TABLE_RULE)).toBe(true)
    expect(facts.is(1, TABLE_ROW)).toBe(false)
  })
})

describe('a table in quotes of any depth, written and read again', () => {
  const cell = fc.stringMatching(/^[a-z0-9]{0,5}$/)
  const prefix = fc.constantFrom('', '  ', '> ', '>', '> > ', '  > ')

  it('keeps its cells and its quote marks', () => {
    fc.assert(
      fc.property(prefix, fc.array(fc.array(cell, { minLength: 2, maxLength: 2 }), { minLength: 2, maxLength: 4 }),
        (marks, rows) => {
          const lines = serialize(rows, []).split('\n').map((line) => marks + line)
          const model = findTable(Text.of(lines), lines.length)!
          expect(model.rows).toEqual(rows)
          expect(model.indent).toBe(marks)
          expect(tableText(model, setCell(model, 0, 0, rows[0][0])).split('\n')).toEqual(lines)
        }
      )
    )
  })
})
