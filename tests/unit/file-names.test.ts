import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { sanitizeFilename } from '../../src/shared/file-names'
import { cleanNoteName, folderNameProblem, noteNameProblem } from '../../src/renderer/src/lib/note-name'

describe('sanitizeFilename', () => {
  it('drops what a file name or a link can’t hold beside a space or at an end', () => {
    expect(sanitizeFilename('[[Note]]')).toBe('Note')
    expect(sanitizeFilename('Issue #12 is fixed?')).toBe('Issue 12 is fixed')
    expect(sanitizeFilename('a / b')).toBe('a b')
  })

  // `AC/DC – Wikipedia` was written as `ACDC – Wikipedia.md`, the words run together (decision 601).
  it('makes it a hyphen between two characters, a run of it one hyphen', () => {
    expect(sanitizeFilename('AC/DC – Wikipedia')).toBe('AC-DC – Wikipedia')
    expect(sanitizeFilename('Either/or: a guide')).toBe('Either-or a guide')
    expect(sanitizeFilename('Q1/Q2 plan: draft')).toBe('Q1-Q2 plan draft')
    expect(sanitizeFilename('a//b')).toBe('a-b')
    expect(sanitizeFilename('a/b\\c:d*e?f"g<h>i|j#k^l[m]n')).toBe('a-b-c-d-e-f-g-h-i-j-k-l-m-n')
  })

  it('reads runs of spaces as one and trims', () => {
    expect(sanitizeFilename('  Big \t  plan ')).toBe('Big plan')
  })

  it('keeps 120 characters', () => {
    expect(sanitizeFilename('x'.repeat(200))).toHaveLength(120)
  })

  it('falls back to Untitled when nothing is left', () => {
    expect(sanitizeFilename('#^[]')).toBe('Untitled')
  })
})

describe('a long name in any alphabet (decision 281)', () => {
  const bytes = (text: string): number => new TextEncoder().encode(text).length

  it('is cut to fit a disk’s 255 bytes, with room for a conflict copy’s mark', () => {
    const chinese = sanitizeFilename('长'.repeat(120))
    expect(bytes(chinese)).toBeLessThanOrEqual(200)
    expect(chinese).toBe('长'.repeat(66))
  })

  it('is cut between characters, never inside one', () => {
    const emoji = sanitizeFilename(`a${'😀'.repeat(60)}`)
    expect(emoji).toBe(`a${'😀'.repeat(49)}`)
    expect(emoji.isWellFormed()).toBe(true)
  })

  it('is refused by the name box when it would not fit', () => {
    expect(noteNameProblem('长'.repeat(70), [])).toBe('That name is too long for a file; keep it shorter.')
    expect(folderNameProblem('长'.repeat(70), [])).toBe('That name is too long for a file; keep it shorter.')
    expect(noteNameProblem('长'.repeat(66), [])).toBeNull()
  })
})

describe('the name box and the file, for any name', () => {
  it('agree: a name the box accepts reaches the disk as the box showed it', () => {
    fc.assert(
      fc.property(fc.oneof(fc.string({ maxLength: 140 }), fc.string({ unit: 'grapheme', maxLength: 90 })), (raw) => {
        if (noteNameProblem(raw, []) === null) expect(sanitizeFilename(cleanNoteName(raw))).toBe(cleanNoteName(raw))
        if (folderNameProblem(raw, []) === null) expect(sanitizeFilename(raw)).toBe(raw.trim().replace(/\s+/g, ' '))
      }),
      { numRuns: 2000 }
    )
  })
})
