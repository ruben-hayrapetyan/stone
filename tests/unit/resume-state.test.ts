import fc from 'fast-check'
import { EditorSelection, EditorState, Facet, StateField, type Extension } from '@codemirror/state'
import { history, undo, undoDepth } from '@codemirror/commands'
import { describe, expect, it } from 'vitest'
import { resumable } from '../../src/renderer/src/editor/resume-state'

/** Stands in for the editor's change listener: which editor a state reports to. */
const owner = Facet.define<string>()

/** A field defined once, as Stone's own fields are, so it survives a change of extensions. */
const edits = StateField.define<number>({
  create: () => 0,
  update: (count, tr) => (tr.docChanged ? count + 1 : count)
})

const config = (who: string): Extension => [history(), edits, owner.of(who)]

function typed(text: string, at: number, insert: string, who = 'old'): EditorState {
  const start = EditorState.create({ doc: text, extensions: config(who) })
  return start.update({ changes: { from: at, insert }, selection: EditorSelection.cursor(at + insert.length) }).state
}

function undone(state: EditorState): EditorState {
  let result = state
  undo({ state, dispatch: (tr) => (result = tr.state) })
  return result
}

describe('resumable', () => {
  it('has nothing to resume for a note never opened in this session', () => {
    expect(resumable(undefined, 'text', config('new'))).toBeNull()
  })

  it('starts over when the note changed since, on disk or elsewhere', () => {
    expect(resumable(typed('abc', 3, 'd'), 'abc', config('new'))).toBeNull()
  })

  it('reports changes to the editor that resumes it, not to the one that made it', () => {
    const state = resumable(typed('abc', 3, 'd'), 'abcd', config('new'))!
    expect(state.facet(owner)).toEqual(['new'])
  })

  it('keeps the text and where the caret was', () => {
    const state = resumable(typed('abc', 1, 'XY'), 'aXYbc', config('new'))!
    expect(state.doc.toString()).toBe('aXYbc')
    expect(state.selection.main.head).toBe(3)
  })

  it('keeps the undo history, so undo still takes back what was typed before', () => {
    const state = resumable(typed('abc', 3, 'd'), 'abcd', config('new'))!
    expect(undoDepth(state)).toBe(1)
    expect(undone(state).doc.toString()).toBe('abc')
  })

  it('keeps what the editor’s own fields held', () => {
    const state = resumable(typed('abc', 3, 'd'), 'abcd', config('new'))!
    expect(state.field(edits)).toBe(1)
  })
})

describe('resumable, for any edits', () => {
  it('keeps text, selection and every undo step, and reports only to the new editor', () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 20 }),
        fc.array(fc.tuple(fc.nat(), fc.string({ minLength: 1, maxLength: 5 })), { maxLength: 6 }),
        (text, steps) => {
          let state = EditorState.create({ doc: text, extensions: config('old') })
          for (const [at, insert] of steps) {
            const from = at % (state.doc.length + 1)
            // Apart in time, so each edit is its own undo step.
            state = state.update({ changes: { from, insert }, annotations: [] }).state
            state = state.update({ selection: EditorSelection.cursor(from) }).state
          }
          const resumed = resumable(state, state.doc.toString(), config('new'))!
          expect(resumed.doc.toString()).toBe(state.doc.toString())
          expect(resumed.selection.eq(state.selection)).toBe(true)
          expect(resumed.facet(owner)).toEqual(['new'])
          expect(undoDepth(resumed)).toBe(undoDepth(state))
          let back = resumed
          while (undoDepth(back) > 0) back = undone(back)
          expect(back.doc.toString()).toBe(text)
        }
      )
    )
  })
})
