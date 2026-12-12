/**
 * The Code panel's list of the blocks that are not code: figures, queries, diagrams, drawings and maths
 * (PROGRESS.md decision 248). It paired fence lines in order whatever their mark, so a ```stone example shown
 * inside a ~~~ block was listed as a query, and a ~~~ line inside a query threw the pairing off and lost the
 * diagram after it.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { otherFences } from '../../src/renderer/src/lib/other-fences'
import { fencesOf } from '../../src/renderer/src/editor/fence-index'
import { Text } from '@codemirror/state'

describe('otherFences', () => {
  it('lists each block that is not code, with what it is and the line it opens on, from 1', () => {
    const note = '# N\n```stone\nfrom: x\n```\n```mermaid\ng\n```\n```py\nx\n```\n```svg\n<svg/>\n```\n$$\n```math\nx\n```'
    expect(otherFences(note)).toEqual([
      { info: 'stone', line: 2, what: 'query' },
      { info: 'mermaid', line: 5, what: 'diagram' },
      { info: 'svg', line: 11, what: 'drawing' },
      { info: 'math', line: 15, what: 'maths' }
    ])
    expect(otherFences('```tree\na\n```\n```\nplain\n```')).toEqual([{ info: 'tree', line: 1, what: 'figure' }])
  })

  it('pairs each block with its own closing mark (decision 248)', () => {
    expect(otherFences('~~~md\nsee:\n```\n```stone\nfrom: x\n```\n~~~')).toEqual([])
    expect(otherFences('```stone\nfrom: x\n~~~\n```\n```mermaid\ng\n```')).toEqual([
      { info: 'stone', line: 1, what: 'query' },
      { info: 'mermaid', line: 5, what: 'diagram' }
    ])
  })

  it('leaves out a block nothing closes', () => {
    expect(otherFences('```stone\nfrom: x')).toEqual([])
  })
})

describe('otherFences, for any note (decision 248)', () => {
  const line = fc.constantFrom('```stone', '```mermaid', '```', '~~~', '~~~svg', '````', 'text', '```py')

  it('lists the blocks the editor’s fence index closes', () => {
    fc.assert(
      fc.property(fc.array(line, { maxLength: 14 }), (lines) => {
        const text = lines.join('\n')
        const closed = fencesOf(Text.of(lines.length ? lines : [''])).regions.filter((region) => region.end !== 0)
        const kinds = new Set(['stone', 'mermaid', 'svg'])
        const expected = closed.filter((region) => kinds.has(region.lang)).map((region) => region.start)
        expect(otherFences(text).map((found) => found.line)).toEqual(expected)
      })
    )
  })
})
