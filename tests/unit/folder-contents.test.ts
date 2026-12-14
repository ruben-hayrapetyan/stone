/**
 * What a folder holds, in words (third audit, canvas-views 11). Only notes were counted, so a folder of boards,
 * pictures or PDFs was "0 notes" in the dialog that trashes it and in the trash, where it might be emptied for good.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { contentsText } from '../../src/shared/folder-contents'

describe('what a folder holds, in words', () => {
  it('counts its notes, as before, when it holds nothing else', () => {
    expect(contentsText({ notes: 2, files: 0 })).toBe('2 notes')
    expect(contentsText({ notes: 1, files: 0 })).toBe('1 note')
    expect(contentsText({ notes: 0, files: 0 })).toBe('0 notes')
  })

  it('counts the files of a folder that holds no notes', () => {
    expect(contentsText({ notes: 0, files: 1 })).toBe('1 file')
    expect(contentsText({ notes: 0, files: 3 })).toBe('3 files')
  })

  it('counts both, naming the rest other files', () => {
    expect(contentsText({ notes: 1, files: 1 })).toBe('1 note and 1 other file')
    expect(contentsText({ notes: 4, files: 2 })).toBe('4 notes and 2 other files')
  })
})

describe('what a folder holds, in words, for any counts', () => {
  it('reads as empty only when it holds nothing', () => {
    fc.assert(
      fc.property(fc.nat(500), fc.nat(500), (notes, files) => {
        const text = contentsText({ notes, files })
        expect(/^0 \w+$/.test(text)).toBe(notes + files === 0)
        expect(text.includes(String(notes)) || notes === 0).toBe(true)
        expect(text.includes(String(files)) || files === 0).toBe(true)
      })
    )
  })
})
