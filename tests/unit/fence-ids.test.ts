import fc from 'fast-check'
import { EditorState, type Transaction } from '@codemirror/state'
import { history, moveLineDown, undo } from '@codemirror/commands'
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

describe('fenceIdAt through lines moved and a deletion undone (decision 691)', () => {
  const blocks = ['```python', 'print("one")', '```', '```python', 'print("three")', '```', ''].join('\n')
  const withHistory = (doc: string): EditorState =>
    EditorState.create({ doc, extensions: [fenceField, fenceIdField, history()] })
  /** The state after a command, as a key press leaves it. */
  type Command = (target: { state: EditorState; dispatch: (tr: Transaction) => void }) => boolean
  const after = (state: EditorState, command: Command): EditorState => {
    let next = state
    command({ state, dispatch: (tr) => (next = tr.state) })
    return next
  }

  it('keeps the id of a block another is moved past a line at a time, and the moved one’s', () => {
    let state = withHistory(blocks)
    state = state.update({ selection: { anchor: 0, head: state.doc.line(3).to } }).state
    for (let step = 0; step < 3; step++) state = after(state, moveLineDown)
    expect(state.doc.line(2).text).toBe('print("three")')
    expect(idsOf(state, [1, 4])).toEqual([2, 0])
  })

  it('keeps a block’s id through its deletion undone', () => {
    let state = withHistory(`Intro\n${blocks}`)
    state = state.update({ changes: { from: state.doc.line(2).from, to: state.doc.line(5).from } }).state
    expect(fenceIdAt(state, 2)).toBe(2)
    state = after(state, undo)
    expect(idsOf(state, [2, 5])).toEqual([0, 2])
  })

  it('keeps the id of a block still open at the note’s end through its deletion undone', () => {
    let state = withHistory('Intro\n```python\nprint(1)')
    state = state.update({ changes: { from: state.doc.line(2).from, to: state.doc.length } }).state
    state = after(state, undo)
    expect(fenceIdAt(state, 2)).toBe(0)
  })

  it('gives a block pasted over another its own id', () => {
    const state = withHistory(blocks)
    const pasted = state.update({
      changes: { from: 0, to: state.doc.line(3).to, insert: '```python\nprint("two")\n```' }
    }).state
    expect(idsOf(pasted, [1, 4])).toEqual([4, 2])
  })

  it('gives a block written where one was deleted its own id, unless it is the one deleted', () => {
    const state = withHistory(`Intro\n${blocks}`)
    const deleted = state.update({ changes: { from: state.doc.line(2).from, to: state.doc.line(5).from } }).state
    const at = deleted.doc.line(2).from
    const other = deleted.update({ changes: { from: at, insert: '```python\nprint(9)\n```\n' } })
    expect(fenceIdAt(other.state, 2)).toBe(4)
    const same = deleted.update({ changes: { from: at, insert: '```python\nprint("one")\n```\n' } })
    expect(fenceIdAt(same.state, 2)).toBe(0)
  })
})

describe('fenceIdAt, for any block moved past any others a line at a time (decision 691)', () => {
  it('keeps every block’s id', () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 4 }), fc.nat(), fc.nat(), (count, pick, reach) => {
        const block = (n: number): string[] => ['```python', `print(${n})`, '```']
        let state = EditorState.create({
          doc: [...Array.from({ length: count }, (_, n) => block(n)).flat(), ''].join('\n'),
          extensions: [fenceField, fenceIdField, history()]
        })
        const moving = pick % count
        const past = reach % (count - moving)
        const first = state.doc.line(moving * 3 + 1)
        state = state.update({ selection: { anchor: first.from, head: state.doc.line(moving * 3 + 3).to } }).state
        for (let step = 0; step < past * 3; step++) moveLineDown({ state, dispatch: (tr) => (state = tr.state) })
        for (let n = 0; n < count; n++) {
          const code = state.doc.toString().split('\n').indexOf(`print(${n})`) + 1
          expect(fenceIdAt(state, code - 1)).toBe(n * 2)
        }
      })
    )
  })
})
