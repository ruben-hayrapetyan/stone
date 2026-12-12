import { EditorState, Text } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { describe, expect, it } from 'vitest'
import { scanFences } from '../../src/renderer/src/editor/fence-index'
import { contextAt } from '../../src/renderer/src/editor/intellisense'
import { blockAt } from '../../src/renderer/src/editor/blocks'
import { blockInsertion } from '../../src/renderer/src/editor/insert'
import { fenceSpans } from '../../src/renderer/src/lib/md-structure'
import { headingsOf } from '../../src/renderer/src/lib/quick-query'

/**
 * The editor's own readers close a code fence as CommonMark and its markdown parser do: on the same character, at
 * least as many, with nothing after (PROGRESS.md decision 239, after 238 did the same for the shared readers).
 * The fence index, suggestions, block handles, block insertion, the outline and quick queries each paired fences
 * their own way, so a four-backtick block showing a ```` ``` ```` example ended at the example's first line.
 */

/** A note that shows a fenced example inside a longer fence; line 3 is inside the outer block. */
const NESTED = ['````md', '```js', '#inner', '```', '````', 'after']
const state = EditorState.create({ doc: NESTED.join('\n') })

describe('the editor’s readers, with a fence inside a fence', () => {
  it('index one fenced region', () => {
    expect(scanFences(Text.of(NESTED)).regions.map(({ lang, start, end }) => ({ lang, start, end }))).toEqual([{ lang: 'md', start: 1, end: 5 }])
  })

  it('suggest as inside the outer block', () => {
    expect(contextAt(state, state.doc.line(3).from).kind).toBe('code')
    expect(contextAt(state, state.doc.line(6).from).kind).toBe('prose')
  })

  it('move the whole block by its handle', () => {
    expect(blockAt({ state } as EditorView, 1)).toEqual({ first: 1, last: 5 })
  })

  it('insert a block below the outer fence, not inside it', () => {
    expect(blockInsertion(state, 'X', state.doc.line(3).from).at).toBe(state.doc.line(5).to)
  })

  it('close a block only on a fence line with nothing after it', () => {
    expect(fenceSpans(['````', '````js', 'x', '````'])).toEqual([{ start: 0, end: 3 }])
  })

  it('find no heading in the code', () => {
    expect(headingsOf('````md\n```\n# Not\n```\n````\n# Yes').map((h) => h.text)).toEqual(['Yes'])
  })
})
