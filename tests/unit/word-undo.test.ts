import fc from 'fast-check'
import { EditorState, type TransactionSpec } from '@codemirror/state'
import { history, isolateHistory, undo } from '@codemirror/commands'
import { describe, expect, it } from 'vitest'
import { startsUndoStep, wordUndo } from '../../src/renderer/src/editor/word-undo'

describe('startsUndoStep', () => {
  it('starts a step at the first letter of a word', () => {
    expect(startsUndoStep(' ', 't')).toBe(true)
    expect(startsUndoStep('\n', 'n')).toBe(true)
    expect(startsUndoStep('', 'a')).toBe(true)
  })

  it('starts a step at a line break', () => {
    expect(startsUndoStep('e', '\n')).toBe(true)
    expect(startsUndoStep('e', '\n- ')).toBe(true)
  })

  it('keeps the rest of a word, and the space after it, in the same step', () => {
    expect(startsUndoStep('o', 'n')).toBe(false)
    expect(startsUndoStep('e', ' ')).toBe(false)
    expect(startsUndoStep(' ', ' ')).toBe(false)
    expect(startsUndoStep('x', '')).toBe(false)
  })
})

/** Each character a transaction of its own, as typing makes them, all inside the history's grouping delay. */
function typed(doc: string, text: string, at = doc.length): EditorState {
  let state = EditorState.create({ doc, extensions: [history(), wordUndo] })
  let pos = at
  for (const char of text) {
    const spec: TransactionSpec = { changes: { from: pos, insert: char }, selection: { anchor: pos + 1 }, userEvent: 'input.type' }
    state = state.update(spec).state
    pos += 1
  }
  return state
}

function undone(state: EditorState, times: number): string {
  let current = state
  for (let i = 0; i < times; i++) {
    undo({ state: current, dispatch: (tr) => (current = tr.state) })
  }
  return current.doc.toString()
}

describe('wordUndo', () => {
  it('takes back the last word typed, then the one before, with the space after each', () => {
    const state = typed('Start here.', ' one two three')
    expect(undone(state, 1)).toBe('Start here. one two ')
    expect(undone(state, 2)).toBe('Start here. one ')
    expect(undone(state, 3)).toBe('Start here. ')
  })

  it('makes a line break a step of its own, and the typing after it another', () => {
    const state = typed('', 'one\ntwo')
    expect(undone(state, 1)).toBe('one\n')
    expect(undone(state, 2)).toBe('one')
    expect(undone(state, 3)).toBe('')
  })

  it('leaves pasting, deleting and composing to the history as they were', () => {
    const steps = (withWords: boolean): string[] => {
      let state = EditorState.create({ doc: 'a', extensions: withWords ? [history(), wordUndo] : [history()] })
      state = state.update({ changes: { from: 1, insert: ' b c' }, userEvent: 'input.paste' }).state
      state = state.update({ changes: { from: 0, to: 1 }, userEvent: 'delete.backward' }).state
      state = state.update({ changes: { from: 4, insert: ' 日' }, userEvent: 'input.type.compose' }).state
      state = state.update({ changes: { from: 6, insert: '本' }, userEvent: 'input.type.compose' }).state
      return [1, 2, 3].map((times) => undone(state, times))
    }
    expect(steps(true)).toEqual(steps(false))
  })

  it('starts a step when several carets type at once and the first begins a word', () => {
    const state = EditorState.create({ doc: 'one \ntwo ', extensions: [wordUndo] })
    const starting = state.update({ changes: [{ from: 4, insert: 'x' }, { from: 9, insert: 'x' }], userEvent: 'input.type' })
    const inside = state.update({ changes: [{ from: 2, insert: 'x' }, { from: 7, insert: 'x' }], userEvent: 'input.type' })
    expect(starting.annotation(isolateHistory)).toBe('before')
    expect(inside.annotation(isolateHistory)).toBeUndefined()
  })
})

describe('wordUndo, for any words typed', () => {
  const word = fc.stringMatching(/^[a-z]{1,6}$/)

  it('takes back one word for each Mod+Z', () => {
    fc.assert(
      fc.property(fc.array(word, { minLength: 1, maxLength: 8 }), (words) => {
        const state = typed('', words.join(' '))
        for (let k = 1; k <= words.length; k++) {
          const left = words.slice(0, words.length - k)
          expect(undone(state, k)).toBe(left.length > 0 ? `${left.join(' ')} ` : '')
        }
      })
    )
  })
})
