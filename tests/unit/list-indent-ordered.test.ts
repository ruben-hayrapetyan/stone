/**
 * Tab nests a list item under a numbered one past its number (PROGRESS.md decision 445). Tab moved an item in by the
 * indent unit, two spaces, wherever it went, and under `3. three` an item two spaces in is not nested: the parent's
 * text starts three columns in, so CommonMark, GitHub and the other apps that read the vault took `  1. nested` for
 * the list's next item. Stone's own view nested it, so only the note's readers elsewhere saw the list come apart.
 * An import already wrote such lists past the number (decision 334).
 */
import fc from 'fast-check'
import { EditorSelection, EditorState } from '@codemirror/state'
import { ensureSyntaxTree, indentUnit } from '@codemirror/language'
import { markdown } from '@codemirror/lang-markdown'
import type { EditorView } from '@codemirror/view'
import { describe, expect, it } from 'vitest'
import { indentListItem } from '../../src/renderer/src/editor/lists'

/** Tab on the line holding `|`, with the caret there; the document after, without the caret. */
function tab(marked: string, unit = '  '): string {
  const at = marked.indexOf('|')
  let state = EditorState.create({
    doc: marked.replace('|', ''),
    selection: EditorSelection.cursor(at),
    extensions: [markdown(), indentUnit.of(unit)]
  })
  const view = {
    get state() {
      return state
    },
    dispatch: (spec: Parameters<EditorView['dispatch']>[0]) => {
      state = state.update(spec as never).state
    }
  } as unknown as EditorView
  indentListItem(view)
  return state.doc.toString()
}

/** Whether CommonMark, as the editor's own parser reads it, puts an item inside another. */
function nests(doc: string): boolean {
  const state = EditorState.create({ doc, extensions: [markdown()] })
  let nested = false
  ensureSyntaxTree(state, doc.length)?.iterate({
    enter: (node) => {
      if (node.name === 'ListItem' && node.node.parent?.parent?.name === 'ListItem') nested = true
    }
  })
  return nested
}

describe('Tab on an item below a numbered one (decision 445)', () => {
  it('nests it past the number, where the item’s text starts', () => {
    const nested = tab('1. one\n2. two\n3. three\n4. |nested\n')
    expect(nested).toBe('1. one\n2. two\n3. three\n   1. nested\n')
    expect(nests(nested)).toBe(true)
    expect(nests('1. one\n2. two\n3. three\n  1. nested\n')).toBe(false)
  })

  it('nests it past a number of two digits', () => {
    expect(tab('10. ten\n11. |nested\n')).toBe('10. ten\n    1. nested\n')
  })

  it('nests it past a deeper numbered item too', () => {
    expect(tab('1. one\n   1. inner\n   2. |deeper\n')).toBe('1. one\n   1. inner\n      1. deeper\n')
  })

  it('still nests under a bullet or a task by the indent unit', () => {
    expect(tab('- one\n- |two\n')).toBe('- one\n  - two\n')
    expect(tab('- [ ] one\n- [ ] |two\n')).toBe('- [ ] one\n  - [ ] two\n')
    expect(tab('- one\n- |two\n', '    ')).toBe('- one\n    - two\n')
  })

  it('keeps to the indent unit when it already reaches past the number', () => {
    expect(tab('1. one\n2. |two\n', '    ')).toBe('1. one\n    1. two\n')
  })

  it('matches children the item already has, as a list that nests answers for itself', () => {
    expect(tab('1. one\n  - kept\n2. |two\n')).toBe('1. one\n  - kept\n  1. two\n')
  })
})

describe('Tab on an item below a numbered one, for any number (decision 445)', () => {
  it('makes a list that a CommonMark reader nests, its child where the parent’s text starts', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 99999 }), fc.constantFrom('  ', '    '), (start, unit) => {
        const nested = tab(`${start}. parent\n${start + 1}. |child\n`, unit)
        expect(nests(nested)).toBe(true)
        expect(nested.split('\n')[1].indexOf('1.')).toBe(Math.max(`${start}. `.length, unit.length))
      })
    )
  })
})
