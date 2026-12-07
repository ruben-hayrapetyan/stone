import fc from 'fast-check'
import { EditorSelection, EditorState, StateEffect } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import {
  changesFocus,
  changesReveal,
  editorFocus,
  hasEditorFocus,
  holdReveal,
  liveLines,
  revealHold,
  revealing,
  setEditorFocus
} from '../../src/renderer/src/editor/live-lines'

const text = 'one\ntwo\nthree\nfour\nfive'
const state = (selection: EditorSelection, focused: boolean): EditorState => {
  const created = EditorState.create({ doc: text, selection, extensions: [editorFocus, revealHold] })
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

describe('holding what is revealed while a click is under way', () => {
  const clickTo = (from: EditorState, pos: number): EditorState => from.update({ selection: at(pos), effects: setEditorFocus.of(true) }).state
  const hold = (from: EditorState): EditorState => from.update({ effects: holdReveal.of(true) }).state
  const release = (from: EditorState): EditorState => from.update({ effects: holdReveal.of(false) }).state

  it('keeps the lines shown before the click while it is held, so the text under the mouse stays put', () => {
    const held = clickTo(hold(state(at(0), true)), 9)
    expect([...liveLines(held)]).toEqual([1])
  })

  it('shows the clicked line once the hold is released', () => {
    expect([...liveLines(release(clickTo(hold(state(at(0), true)), 9)))]).toEqual([3])
  })

  it('keeps an editor that the click focused counting as unfocused until the hold ends', () => {
    const held = clickTo(hold(state(at(0), false)), 9)
    expect([...liveLines(held)]).toEqual([])
    expect(revealing(held).focused).toBe(false)
  })

  it('keeps what the first click of a double-click saw, however many holds follow', () => {
    const twice = hold(clickTo(hold(state(at(0), true)), 9))
    expect(revealing(twice).selection.main.head).toBe(0)
  })

  it('lets go when the text changes, since the held positions would no longer be right', () => {
    const typed = clickTo(hold(state(at(0), true)), 9).update({ changes: { from: 9, insert: 'x' } }).state
    expect(typed.field(revealHold)).toBeNull()
    expect([...liveLines(typed)]).toEqual([3])
  })

  it('lets go when the state is reconfigured for another editor', () => {
    const held = hold(state(at(0), true))
    expect(held.update({ effects: StateEffect.reconfigure.of([editorFocus, revealHold]) }).state.field(revealHold)).toBeNull()
  })

  it('reveals by the live selection in a state without the field', () => {
    const plain = EditorState.create({ doc: text, selection: at(9), extensions: [editorFocus] }).update({ effects: setEditorFocus.of(true) }).state
    expect(revealing(plain)).toMatchObject({ focused: true })
    expect([...liveLines(plain)]).toEqual([3])
  })

  it('counts focus moves and holds as changes to what is revealed, and nothing else', () => {
    const plain = state(at(0), true)
    expect(changesReveal(plain.update({ effects: holdReveal.of(true) }))).toBe(true)
    expect(changesReveal(plain.update({ effects: setEditorFocus.of(false) }))).toBe(true)
    expect(changesReveal(plain.update({ selection: at(3) }))).toBe(false)
  })
})

describe('holding what is revealed, for any clicks', () => {
  it('shows the lines from before the hold while held, and the caret’s own once released', () => {
    fc.assert(
      fc.property(fc.nat(text.length), fc.array(fc.nat(text.length), { minLength: 1, maxLength: 4 }), (start, clicks) => {
        let s = hold(state(at(start), true))
        for (const pos of clicks) s = hold(s.update({ selection: at(pos) }).state)
        expect([...liveLines(s)]).toEqual([s.doc.lineAt(start).number])
        const released = s.update({ effects: holdReveal.of(false) }).state
        expect([...liveLines(released)]).toEqual([s.doc.lineAt(clicks[clicks.length - 1]).number])
      })
    )
  })

  const hold = (from: EditorState): EditorState => from.update({ effects: holdReveal.of(true) }).state
})
