/**
 * A very long table or code block (PROGRESS.md decision 412). The converter measured a table's width by passing every
 * row to `Math.max` as an argument of its own, and a code block's longest run of backticks the same way, and past
 * about 120,000 the call stack ran out: a page or a note holding a table that long failed to clip with "Maximum call
 * stack size exceeded", and an import stopped there, the notes after it not taken in.
 */
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

const ROWS = 200_000

describe('a very long table or code block (decision 412)', () => {
  it('comes in whole: a table of 200,000 rows', () => {
    const lines = htmlToMarkdown(`<table>${'<tr><td>a</td><td>b</td></tr>'.repeat(ROWS)}</table>`).split('\n')
    expect(lines).toHaveLength(ROWS + 1)
    expect(lines.slice(0, 3)).toEqual(['| a | b |', '| --- | --- |', '| a | b |'])
  })

  it('comes in whole: code holding 200,000 runs of backticks', () => {
    const runs = '`a` '.repeat(ROWS) + '``x'
    const markdown = htmlToMarkdown('<pre>' + runs + '</pre>')
    expect(markdown.startsWith('```\n`a` `a`')).toBe(true)
    expect(markdown.endsWith('``x\n```')).toBe(true)
  })
})
