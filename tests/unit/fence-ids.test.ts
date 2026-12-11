import fc from 'fast-check'
import { EditorState } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { fenceField } from '../../src/renderer/src/editor/fence-index'
import { fenceIdAt, fenceIdField } from '../../src/renderer/src/editor/fence-ids'

const note = ['Intro', '```python', 'x = 1', '```', '', '```python', 'print(x)', '```', ''].join('\n')

const open = (doc: string, withIndex = false): EditorState =>
  EditorState.create({ doc, extensions: withIndex ? [fenceField, fenceIdField] : [fenceIdField] })

/** The id of each block, by the line its opening fence is on. */
const idsOf = (state: EditorState, lines: number[]): (number | null)[] => lines.map((line) => fenceIdAt(state, line))

describe('fenceIdAt', () => {
  it('numbers the fence lines in order when the note opens', () => {
    expect(idsOf(open(note), [2, 4, 6, 8])).toEqual([0, 1, 2, 3])
    expect(idsOf(open(note, true), [2, 6])).toEqual([0, 2])
  })

  it('has no id for a line that is not a fence, or without the field', () => {
    expect(fenceIdAt(open(note), 1)).toBeNull()
    expect(fenceIdAt(EditorState.create({ doc: note }), 2)).toBeNull()
  })

  it('keeps the ids of the blocks below a block added above them, and gives the new one its own', () => {
    const before = open(note)
    const after = before.update({ changes: { from: before.doc.line(2).from, insert: '```python\nprint("new")\n```\n\n' } }).state
    expect(idsOf(after, [2, 6, 10])).toEqual([4, 0, 2])
  })

  it('keeps the ids of the blocks below one that is deleted, and lets the deleted one’s go', () => {
    const before = open(note)
    const after = before.update({ changes: { from: before.doc.line(2).from, to: before.doc.line(6).from } }).state
    expect(idsOf(after, [2, 4])).toEqual([2, 3])
  })

  it('keeps a block’s id while its code is edited, and through a change on no fence line', () => {
    const before = open(note)
    const typed = before.update({ changes: { from: before.doc.line(3).to, insert: '0' } }).state
    expect(idsOf(typed, [2, 6])).toEqual([0, 2])
    const moved = typed.update({ selection: { anchor: 0 } }).state
    expect(moved.field(fenceIdField)).toBe(typed.field(fenceIdField))
  })

  it('keeps the block below its id while a new block is typed above it a key at a time', () => {
    let state = open(note, true)
    const typing = '```python\nprint("new")\n```\n\n'
    let at = state.doc.line(2).from
    for (const key of typing) {
      state = state.update({ changes: { from: at, insert: key } }).state
      at += key.length
    }
    expect(fenceIdAt(state, 6)).toBe(0)
    expect(fenceIdAt(state, 10)).toBe(2)
  })
})

describe('fenceIdAt, for any text added on lines of its own', () => {
  it('keeps every fence line’s id when the text has no fences in it', () => {
    fc.assert(
      fc.property(
        fc.array(fc.stringMatching(/^[a-z =()0-9]*$/), { maxLength: 4 }),
        fc.integer({ min: 1, max: 9 }),
        (lines, where) => {
          const before = open(note)
          const added = lines.map((line) => `${line}\n`).join('')
          const after = before.update({ changes: { from: before.doc.line(where).from, insert: added } }).state
          const shift = lines.length
          for (const [line, id] of [[2, 0], [4, 1], [6, 2], [8, 3]]) {
            expect(fenceIdAt(after, line >= where ? line + shift : line)).toBe(id)
          }
        }
      )
    )
  })
})
