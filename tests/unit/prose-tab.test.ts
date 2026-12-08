import fc from 'fast-check'
import { EditorSelection, EditorState } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { describe, expect, it } from 'vitest'
import { proseTab, spacesToNextStop } from '../../src/renderer/src/editor/prose-tab'

describe('spacesToNextStop', () => {
  it('fills up to the next multiple of the indent unit', () => {
    expect(spacesToNextStop(7, 2)).toBe(' ')
    expect(spacesToNextStop(6, 2)).toBe('  ')
    expect(spacesToNextStop(0, 2)).toBe('  ')
    expect(spacesToNextStop(5, 4)).toBe('   ')
  })
})

describe('spacesToNextStop, for any column and unit', () => {
  it('lands on a stop, moving at least one column and at most a unit', () => {
    fc.assert(
      fc.property(fc.nat(500), fc.integer({ min: 1, max: 8 }), (column, unit) => {
        const spaces = spacesToNextStop(column, unit)
        expect(spaces).toMatch(/^ +$/)
        expect(spaces.length).toBeLessThanOrEqual(unit)
        expect((column + spaces.length) % unit).toBe(0)
      })
    )
  })
})

/** Runs Tab on `doc`, where each `|` is a caret and `[`…`]` a selection. */
function tab(marked: string): { handled: boolean; doc: string } {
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
    extensions: [EditorState.allowMultipleSelections.of(true)]
  })
  const view = {
    get state() {
      return state
    },
    dispatch: (spec: Parameters<EditorView['dispatch']>[0]) => {
      state = state.update(spec as never).state
    }
  } as unknown as EditorView
  const handled = proseTab(view)
  let shown = state.doc.toString()
  for (const range of [...state.selection.ranges].reverse()) shown = `${shown.slice(0, range.head)}|${shown.slice(range.head)}`
  return { handled, doc: shown }
}

describe('proseTab', () => {
  it('puts spaces at the caret, up to the next stop, and leaves the caret after them', () => {
    expect(tab('Welcome| home.')).toEqual({ handled: true, doc: 'Welcome | home.' })
    expect(tab('Two|words')).toEqual({ handled: true, doc: 'Two |words' })
    expect(tab('|Start')).toEqual({ handled: true, doc: '  |Start' })
  })

  it('does the same at every caret', () => {
    expect(tab('ab|c\nd|ef')).toEqual({ handled: true, doc: 'ab  |c\nd |ef' })
  })

  it('leaves a selection to the indent, and a code block to its own Tab', () => {
    expect(tab('[Welcome] home.').handled).toBe(false)
    expect(tab('```js\nlet a|\n```').handled).toBe(false)
  })

  it('leaves a list item to the list, even when only one caret is on it', () => {
    expect(tab('- a\n- b|').handled).toBe(false)
    expect(tab('Prose|\n- item|').handled).toBe(false)
  })

  it('counts a tab before the caret as the columns it fills', () => {
    expect(tab('\tab|c')).toEqual({ handled: true, doc: '\tab  |c' })
  })
})
