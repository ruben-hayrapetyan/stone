/**
 * A table cell that spans columns or rows (PROGRESS.md decision 411). A markdown table can't join cells, and each
 * cell was put in the next place along, so after a cell two columns wide every value in its row moved a column to
 * the left, "9" of February under January, and after a cell two rows tall the next row's values moved into its
 * column. The places a cell covers are now left empty, so each value stays under its own heading.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

const table = (rows: string[]): string => `<table>${rows.map((row) => `<tr>${row}</tr>`).join('')}</table>`

describe('a table cell that spans columns or rows (decision 411)', () => {
  it('leaves the columns it spans empty, so what follows stays under its heading', () => {
    const rows = [
      '<th>Q</th><th>Jan</th><th>Feb</th>',
      '<td colspan="2">Total</td><td>9</td>',
      '<td>A</td><td>1</td><td>2</td>'
    ]
    expect(htmlToMarkdown(table(rows))).toBe('| Q | Jan | Feb |\n| --- | --- | --- |\n| Total |  | 9 |\n| A | 1 | 2 |')
  })

  it('leaves its place empty in the rows it spans', () => {
    const rows = ['<th>Day</th><th>Room</th><th>Talk</th>', '<td rowspan="2">Mon</td><td>A</td><td>Opening</td>']
    expect(htmlToMarkdown(table([...rows, '<td>B</td><td>Close</td>', '<td>Tue</td><td>A</td><td>Q&amp;A</td>']))).toBe(
      '| Day | Room | Talk |\n| --- | --- | --- |\n| Mon | A | Opening |\n|  | B | Close |\n| Tue | A | Q&A |'
    )
  })

  it('leaves the block it covers empty when it spans both', () => {
    const rows = ['<td colspan=2 ROWSPAN=2>Big</td><td>a</td>', '<td>b</td>', '<td>c</td><td>d</td><td>e</td>']
    expect(htmlToMarkdown(table(rows))).toBe('| Big |  | a |\n| --- | --- | --- |\n|  |  | b |\n| c | d | e |')
  })

  it('in the last column, leaves the next row as it is', () => {
    const rows = ['<td>a</td><td rowspan="2">Side</td>', '<td>b</td>', '<td>c</td><td>d</td>']
    expect(htmlToMarkdown(table(rows))).toBe('| a | Side |\n| --- | --- |\n| b |  |\n| c | d |')
  })

  it('widens the table no further than its cells reach, as a heading spanning "all" of it', () => {
    const rows = ['<th colspan="99">Prices</th>', '<td>Tea</td><td>2</td><td>3</td>']
    expect(htmlToMarkdown(table(rows))).toBe('| Prices |  |  |\n| --- | --- | --- |\n| Tea | 2 | 3 |')
  })

  it('reads a span of nothing or of no number as one, as a browser does', () => {
    expect(htmlToMarkdown(table(['<td colspan="0">a</td><td colspan="x">b</td>', '<td>c</td><td>d</td>']))).toBe(
      '| a | b |\n| --- | --- |\n| c | d |'
    )
  })

  it('leaves a table one cell wide as it was, a span or not', () => {
    expect(htmlToMarkdown(table(['<td colspan="3">Only</td>', '<td>Line</td>']))).toBe('Only\n\nLine')
  })
})

describe('a table cell that spans columns, for any spans (decision 411)', () => {
  const cellsOf = (line: string): string[] => line.slice(2, -2).split(' | ')

  it('stands each value in the column where its cell starts', () => {
    const spans = fc.array(fc.array(fc.integer({ min: 1, max: 3 }), { minLength: 1, maxLength: 4 }), {
      minLength: 2,
      maxLength: 4
    })
    fc.assert(
      fc.property(spans, (rows) => {
        const starts = rows.map((row) => row.map((_, at) => row.slice(0, at).reduce((sum, across) => sum + across, 0)))
        fc.pre(Math.max(...starts.map((row) => row[row.length - 1])) >= 1)
        const cell = (across: number, r: number, c: number): string => `<td colspan="${across}">r${r}c${c}</td>`
        const html = table(rows.map((row, r) => row.map((across, c) => cell(across, r, c)).join('')))
        const lines = htmlToMarkdown(html).split('\n').filter((_, index) => index !== 1)
        rows.forEach((row, r) => row.forEach((_, c) => expect(cellsOf(lines[r])[starts[r][c]]).toBe(`r${r}c${c}`)))
      })
    )
  })
})
