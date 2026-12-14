/**
 * A row with more cells than the header leaves the table as wide as its header (third audit, editor 5). GFM ignores
 * the cells past the header's count, as GitHub and Obsidian do; Stone drew them as a column with an empty header,
 * wrote that column into the file on the first edit anywhere in the table, and exported them as `td` under no `th`.
 */
import { Text } from '@codemirror/state'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { findTable, serialize, setCell, tableText } from '../../src/renderer/src/editor/table'
import { markdownToHtml } from '../../src/shared/markdown-html'

const TABLE = ['| Name | Qty | Notes |', '| --- | --- | --- |', '| Apples | 3 | Red |', '| Pears | 12 | `a | b` code |']

describe('a table with a row longer than its header, edited (third audit, editor 5)', () => {
  it('keeps its header and rule as wide as they were, and the long row’s last cells as they are', () => {
    const model = findTable(Text.of(TABLE), 1)!
    expect(tableText(model, setCell(model, 1, 2, 'Green')).split('\n')).toEqual([
      '| Name   | Qty | Notes |',
      '| ------ | --- | ----- |',
      '| Apples | 3   | Green |',
      '| Pears  | 12  | `a    | b` code |'
    ])
  })

  it('pads a row shorter than its header to the header’s width', () => {
    expect(serialize([['a', 'b'], ['1']], []).split('\n')[2]).toBe('| 1   |     |')
  })
})

describe('a table with rows shorter and longer than its header, exported', () => {
  it('has as many cells in each row as the header has, as GFM reads it', () => {
    const { html } = markdownToHtml('| abc | def |\n| --- | --- |\n| bar |\n| bar | baz | boo |\n')
    expect(html).toContain('<tr>\n<td>bar</td>\n<td></td>\n</tr>')
    expect(html).toContain('<tr>\n<td>bar</td>\n<td>baz</td>\n</tr>')
    expect(html).not.toContain('boo')
  })
})

describe('a table with rows of any length, written and read again', () => {
  const cell = fc.stringMatching(/^[a-z0-9 |]{0,6}$/).map((text) => text.trim())
  const row = fc.array(cell, { minLength: 1, maxLength: 5 })

  it('keeps the header’s width and every cell of every row', () => {
    fc.assert(
      fc.property(row, fc.array(row, { minLength: 1, maxLength: 4 }), (header, body) => {
        const written = serialize([header, ...body], []).split('\n')
        const model = findTable(Text.of(written), 1)!
        expect(model.rows[0]).toEqual(header)
        body.forEach((cells, n) => {
          const read = model.rows[n + 1]
          const width = Math.max(header.length, cells.length)
          expect(read.slice(0, width)).toEqual(Array.from({ length: width }, (_, i) => cells[i] ?? ''))
        })
      })
    )
  })
})
