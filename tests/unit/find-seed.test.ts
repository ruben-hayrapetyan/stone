import fc from 'fast-check'
import { EditorSelection, EditorState, type Extension } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { findSeed } from '../../src/renderer/src/editor/find-seed'

/** A note with the caret where `|` is, or the selection between two of them. */
function at(text: string, extensions: Extension[] = []): EditorState {
  const marks = [...text.matchAll(/\|/g)].map((match, i) => match.index - i)
  const doc = text.replaceAll('|', '')
  const selection = marks.length === 2 ? EditorSelection.single(marks[0], marks[1]) : EditorSelection.cursor(marks[0])
  return EditorState.create({ doc, selection, extensions })
}

describe('findSeed', () => {
  it('starts from the word the caret is in', () => {
    expect(findSeed(at('the quo|kka sleeps'), false)).toBe('quokka')
  })

  it('takes the word the caret is touching at either end', () => {
    expect(findSeed(at('the |quokka sleeps'), false)).toBe('quokka')
    expect(findSeed(at('the quokka| sleeps'), false)).toBe('quokka')
    expect(findSeed(at('|quokka'), false)).toBe('quokka')
    expect(findSeed(at('quokka|'), false)).toBe('quokka')
  })

  it('gives nothing with no word beside the caret, so the last search stays', () => {
    expect(findSeed(at('one  |  two'), false)).toBeNull()
    expect(findSeed(at('one\n|\ntwo'), false)).toBeNull()
    expect(findSeed(at('|'), false)).toBeNull()
    expect(findSeed(at('— | —'), false)).toBeNull()
  })

  it('starts from a selection on one line', () => {
    expect(findSeed(at('the |quokka| sleeps'), false)).toBe('quokka')
    expect(findSeed(at('the |quokka sl|eeps'), false)).toBe('quokka sl')
  })

  it('escapes a selection when the bar finds by regular expression', () => {
    expect(findSeed(at('cost: |$5.00| a day'), true)).toBe('\\$5\\.00')
  })

  it('gives nothing for a selection across lines, so the last search stays, as in VS Code', () => {
    expect(findSeed(at('one |two\nthree| four'), false)).toBeNull()
  })

  it('counts letters of any alphabet, digits and underscores as a word, and stops at a hyphen', () => {
    expect(findSeed(at('un café| noir'), false)).toBe('café')
    expect(findSeed(at('слон|ы'), false)).toBe('слоны')
    expect(findSeed(at('max_line|_2 = 1'), false)).toBe('max_line_2')
    expect(findSeed(at('well-|known'), false)).toBe('known')
  })

  it('stays on the caret’s line', () => {
    expect(findSeed(at('one\n|two'), false)).toBe('two')
    expect(findSeed(at('one|\ntwo'), false)).toBe('one')
  })

  it('takes the main caret when there are several', () => {
    const state = EditorState.create({
      doc: 'alpha beta',
      selection: EditorSelection.create([EditorSelection.cursor(2), EditorSelection.cursor(8)], 1),
      extensions: [EditorState.allowMultipleSelections.of(true)]
    })
    expect(findSeed(state, false)).toBe('beta')
  })

  it('follows what the language counts as part of a word', () => {
    const dollarWords = EditorState.languageData.of(() => [{ wordChars: '$' }])
    expect(findSeed(at('const $sco|pe = 1', [dollarWords]), false)).toBe('$scope')
  })

  it('escapes the word when the bar finds by regular expression, so it still finds itself', () => {
    const dollarWords = EditorState.languageData.of(() => [{ wordChars: '$' }])
    expect(findSeed(at('const $sco|pe = 1', [dollarWords]), true)).toBe('\\$scope')
    expect(findSeed(at('the quo|kka', [dollarWords]), true)).toBe('quokka')
  })
})

describe('findSeed, for any note and caret', () => {
  const char = fc.constantFrom('a', 'Z', 'é', 'д', '7', '_', ' ', '-', '.', '\n')
  const notes = fc.array(char, { maxLength: 30 }).map((chars) => chars.join(''))
  const WORD = /[\p{L}\p{N}_]/u

  it('is the run of word characters around the caret, or nothing when there is none', () => {
    fc.assert(
      fc.property(notes, fc.nat(), (doc, n) => {
        const caret = n % (doc.length + 1)
        const left = [...doc.slice(0, caret)].reverse().findIndex((c) => !WORD.test(c))
        const right = [...doc.slice(caret)].findIndex((c) => !WORD.test(c))
        const from = left === -1 ? 0 : caret - left
        const to = right === -1 ? doc.length : caret + right
        const state = EditorState.create({ doc, selection: EditorSelection.cursor(caret) })
        expect(findSeed(state, false)).toBe(from === to ? null : doc.slice(from, to))
      })
    )
  })

  it('is the text of any selection on one line, and nothing for one across lines', () => {
    fc.assert(
      fc.property(notes.filter((doc) => doc.length > 0), fc.nat(), fc.nat(), (doc, a, b) => {
        const anchor = a % (doc.length + 1)
        const head = b % (doc.length + 1)
        fc.pre(anchor !== head)
        const state = EditorState.create({ doc, selection: EditorSelection.single(anchor, head) })
        const selected = doc.slice(Math.min(anchor, head), Math.max(anchor, head))
        expect(findSeed(state, false)).toBe(selected.includes('\n') ? null : selected)
      })
    )
  })
})
