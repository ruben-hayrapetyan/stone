import { EditorState } from '@codemirror/state'
import { describe, expect, it, vi } from 'vitest'
import { fencesOf } from '../../src/renderer/src/editor/fence-index'
import { contextAt } from '../../src/renderer/src/editor/intellisense'

/**
 * Where the caret is, for the menus and suggestions that ask at every key (PROGRESS.md decision 656). Each key read
 * every line of the note for its code blocks, 12 ms in 60,000 lines, though most keys are typed in prose, which the
 * fence index the editor keeps up to date already answers.
 */

const stateOf = (...lines: string[]): EditorState => EditorState.create({ doc: lines.join('\n') })

describe('contextAt, in a long note (decision 656)', () => {
  it('is prose, answered by the fence index without reading the note line by line', () => {
    const lines = Array.from({ length: 100_000 }, (_, n) => `Line ${n}`)
    const state = stateOf('# Long', ...lines, '```js', 'let a = 1', '```')
    const at = state.doc.line(50).from
    // The editor keeps this index up to date edit by edit.
    fencesOf(state.doc)
    const line = vi.spyOn(state.doc, 'line')
    expect(contextAt(state, at).kind).toBe('prose')
    expect(line.mock.calls.length).toBeLessThan(10)
  })

  it('is still the opening of a fence left open at the end of the note, and code under it', () => {
    const state = stateOf('Words', '```py', 'x = 1')
    expect(contextAt(state, state.doc.line(2).to)).toMatchObject({ kind: 'fence', opening: true })
    expect(contextAt(state, state.doc.line(3).to).kind).toBe('code')
  })

  it('is maths between $$ lines, and prose after them', () => {
    const state = stateOf('$$', 'x^2', '$$', 'Words')
    expect(contextAt(state, state.doc.line(2).from).kind).toBe('math')
    expect(contextAt(state, state.doc.line(4).from).kind).toBe('prose')
  })
})
