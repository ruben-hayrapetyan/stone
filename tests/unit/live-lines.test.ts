import fc from 'fast-check'
import { EditorSelection, EditorState, StateEffect } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { changesFocus, editorFocus, hasEditorFocus, liveLines, setEditorFocus } from '../../src/renderer/src/editor/live-lines'

const text = 'one\ntwo\nthree\nfour\nfive'
const state = (selection: EditorSelection, focused: boolean): EditorState => {
  const created = EditorState.create({ doc: text, selection, extensions: [editorFocus] })
  return created.update({ effects: setEditorFocus.of(focused) }).state
}
const at = (pos: number): EditorSelection => EditorSelection.single(pos)

describe('liveLines', () => {
  it('gives the caret’s line while the editor has focus', () => {
    expect([...liveLines(state(at(5), true))]).toEqual([2])
  })

  it('gives no line while the editor is not focused, so the whole note reads as rendered', () => {
    expect([...liveLines(state(at(5), false))]).toEqual([])
  })

  it('gives every line a selection touches', () => {
    expect([...liveLines(state(EditorSelection.single(2, 12), true))]).toEqual([1, 2, 3])
  })

  it('gives the lines of every range', () => {
    const ranges = EditorSelection.create([EditorSelection.cursor(0), EditorSelection.cursor(20)])
    const multi = EditorState.create({ doc: text, selection: ranges, extensions: [editorFocus, EditorState.allowMultipleSelections.of(true)] })
    expect([...liveLines(multi.update({ effects: setEditorFocus.of(true) }).state)].sort()).toEqual([1, 5])
  })
})

describe('editorFocus', () => {
  it('starts unfocused', () => {
    expect(EditorState.create({ doc: text, extensions: [editorFocus] }).field(editorFocus)).toBe(false)
  })

  it('follows the focus effects', () => {
    const focused = state(at(0), true)
    expect(focused.field(editorFocus)).toBe(true)
    expect(focused.update({ effects: setEditorFocus.of(false) }).state.field(editorFocus)).toBe(false)
  })

  it('keeps its value through a change that says nothing about focus', () => {
    const focused = state(at(0), true)
    expect(focused.update({ changes: { from: 0, insert: 'x' } }).state.field(editorFocus)).toBe(true)
  })

  it('forgets focus when the state is reconfigured for another editor, which has not been focused yet', () => {
    const focused = state(at(0), true)
    const reused = focused.update({ effects: StateEffect.reconfigure.of([editorFocus]) }).state
    expect(reused.field(editorFocus)).toBe(false)
  })

  it('reads as unfocused in a state without the field', () => {
    expect([...liveLines(EditorState.create({ doc: text, selection: at(5) }))]).toEqual([])
  })
})

describe('hasEditorFocus and changesFocus', () => {
  it('say whether the editor has focus, and whether a transaction moved it', () => {
    const plain = EditorState.create({ doc: text, extensions: [editorFocus] })
    expect(hasEditorFocus(plain)).toBe(false)
    expect(hasEditorFocus(EditorState.create({ doc: text }))).toBe(false)
    const moved = plain.update({ effects: setEditorFocus.of(true) })
    expect(changesFocus(moved)).toBe(true)
    expect(hasEditorFocus(moved.state)).toBe(true)
    expect(changesFocus(plain.update({ changes: { from: 0, insert: 'x' } }))).toBe(false)
  })
})

describe('liveLines, for any selection', () => {
  it('is the lines the ranges cover while focused, and nothing otherwise', () => {
    fc.assert(
      fc.property(fc.nat(text.length), fc.nat(text.length), fc.boolean(), (a, b, focused) => {
        const s = state(EditorSelection.single(a, b), focused)
        const lines = [...liveLines(s)]
        const first = s.doc.lineAt(Math.min(a, b)).number
        const last = s.doc.lineAt(Math.max(a, b)).number
        const covered = Array.from({ length: last - first + 1 }, (_, i) => first + i)
        expect(lines).toEqual(focused ? covered : [])
      })
    )
  })
})
