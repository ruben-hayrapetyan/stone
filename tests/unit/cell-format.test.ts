/**
 * ⌘B and ⌘I in a table cell bold and italicise what is selected there as they do in the note (PROGRESS.md decision
 * 605, the third audit's editor 22, built as the user chose on 2026-12-14). In a cell they did nothing.
 */
import { describe, expect, it } from 'vitest'
import { cellWrapped } from '../../src/renderer/src/editor/format'

describe('a table cell’s text given bold or italics (decision 605)', () => {
  it('wraps what is selected, and keeps it selected with its marks', () => {
    expect(cellWrapped('one two', 4, 7, '**')).toEqual({ text: 'one **two**', from: 4, to: 11 })
    expect(cellWrapped('one two', 0, 3, '*')).toEqual({ text: '*one* two', from: 0, to: 5 })
  })

  it('takes the marks off what they wrap, selected with them or without', () => {
    expect(cellWrapped('one **two**', 4, 11, '**')).toEqual({ text: 'one two', from: 4, to: 7 })
    expect(cellWrapped('one **two**', 6, 9, '**')).toEqual({ text: 'one two', from: 4, to: 7 })
  })

  it('reads bold as no italics, so ⌘I on bold words makes them both', () => {
    expect(cellWrapped('**two**', 2, 5, '*').text).toBe('***two***')
  })

  it('puts the caret between an empty pair when nothing is selected', () => {
    expect(cellWrapped('one ', 4, 4, '**')).toEqual({ text: 'one ****', from: 6, to: 6 })
  })
})
