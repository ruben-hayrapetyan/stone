import fc from 'fast-check'
import { EditorSelection, EditorState } from '@codemirror/state'
import { markdown } from '@codemirror/lang-markdown'
import type { Command, EditorView } from '@codemirror/view'
import { describe, expect, it } from 'vitest'
import { endEmptyItem } from '../../src/renderer/src/editor/list-enter'

/** Runs a command on `doc`, where each `|` is a caret and `[`…`]` a selection. */
function run(command: Command, marked: string): { handled: boolean; doc: string } {
  const ranges: { anchor: number; head: number }[] = []
  let doc = ''
  let open = -1
  for (const char of marked) {
    if (char === '|') ranges.push({ anchor: doc.length, head: doc.length })
    else if (char === '[') open = doc.length
    else if (char === ']') ranges.push({ anchor: open, head: doc.length })
    else doc += char
  }
  let state = EditorState.create({
    doc,
    selection: EditorSelection.create(ranges.map((r) => EditorSelection.range(r.anchor, r.head))),
    extensions: [markdown(), EditorState.allowMultipleSelections.of(true)]
  })
  const view = {
    get state() {
      return state
    },
    dispatch: (spec: Parameters<EditorView['dispatch']>[0]) => {
      state = state.update(spec as never).state
    }
  } as unknown as EditorView
  const handled = command(view)
  const caret = state.selection.main.head
  return { handled, doc: `${state.doc.sliceString(0, caret)}|${state.doc.sliceString(caret)}` }
}

describe('endEmptyItem', () => {
  it('steps an empty nested item out one level, caret after its marker', () => {
    expect(run(endEmptyItem, '- apple\n  - |')).toEqual({ handled: true, doc: '- apple\n- |' })
    expect(run(endEmptyItem, '- a\n  - b\n    - |')).toEqual({ handled: true, doc: '- a\n  - b\n  - |' })
  })

  it('numbers an ordered item it steps out after the item it now follows', () => {
    expect(run(endEmptyItem, '1. one\n   1. |')).toEqual({ handled: true, doc: '1. one\n2. |' })
  })

  it('finds the parent past siblings, blank lines and text indented under an item', () => {
    expect(run(endEmptyItem, '- a\n  - b\n  - |')).toEqual({ handled: true, doc: '- a\n  - b\n- |' })
    expect(run(endEmptyItem, '* a\n\n  more about a\n  * |')).toEqual({ handled: true, doc: '* a\n\n  more about a\n* |' })
  })

  it('ends an indented item that hangs from no item, at the top of the note or under a paragraph', () => {
    expect(run(endEmptyItem, '  - |')).toEqual({ handled: true, doc: '|' })
    expect(run(endEmptyItem, 'Para\n  - |')).toEqual({ handled: true, doc: 'Para\n|' })
  })

  it('ends the list at the margin, leaving the line empty', () => {
    expect(run(endEmptyItem, '- apple\n- |')).toEqual({ handled: true, doc: '- apple\n|' })
    expect(run(endEmptyItem, '- apple\n-   |\n')).toEqual({ handled: true, doc: '- apple\n|\n' })
  })

  it('leaves Enter alone on an item with text, a task, a caret inside the marker, or a selection', () => {
    expect(run(endEmptyItem, '- apple|').handled).toBe(false)
    expect(run(endEmptyItem, '- apple\n  - [ ] |').handled).toBe(false)
    expect(run(endEmptyItem, '- apple\n | - ').handled).toBe(false)
    expect(run(endEmptyItem, '- apple\n[  - ]').handled).toBe(false)
    expect(run(endEmptyItem, '- a\n  - |\n- b\n  - |').handled).toBe(false)
  })

  it('leaves Enter alone outside a list, and in a code block where a dash is not a bullet', () => {
    expect(run(endEmptyItem, 'Prose|').handled).toBe(false)
    expect(run(endEmptyItem, '```sh\n  - |\n```').handled).toBe(false)
  })
})

describe('endEmptyItem, for any depth of nesting', () => {
  it('never leaves a line of only spaces, and takes the item one level out or ends the list', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 5 }), fc.constantFrom('-', '*', '+'), (depth, bullet) => {
        const parents = Array.from({ length: depth }, (_, level) => `${'  '.repeat(level)}${bullet} item ${level}`)
        const empty = `${'  '.repeat(depth)}${bullet} |`
        const { handled, doc } = run(endEmptyItem, [...parents, empty].join('\n'))
        expect(handled).toBe(true)
        const last = doc.split('\n').at(-1)!
        expect(doc.split('\n').some((line) => line.replace('|', '') !== '' && line.replace('|', '').trim() === '')).toBe(false)
        expect(last).toBe(depth === 0 ? '|' : `${'  '.repeat(depth - 1)}${bullet} |`)
      })
    )
  })
})
