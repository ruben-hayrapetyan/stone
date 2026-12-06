import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { sanitizeFilename } from '../../src/shared/file-names'
import { cleanNoteName, folderNameProblem, noteNameProblem } from '../../src/renderer/src/lib/note-name'

describe('sanitizeFilename', () => {
  it('drops what a file name or a link can’t hold', () => {
    expect(sanitizeFilename('a/b\\c:d*e?f"g<h>i|j#k^l[m]n')).toBe('abcdefghijklmn')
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

describe('the name box and the file, for any name', () => {
  it('agree: a name the box accepts reaches the disk as the box showed it', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 140 }), (raw) => {
        if (noteNameProblem(raw, []) === null) expect(sanitizeFilename(cleanNoteName(raw))).toBe(cleanNoteName(raw))
        if (folderNameProblem(raw, []) === null) expect(sanitizeFilename(raw)).toBe(raw.trim().replace(/\s+/g, ' '))
      }),
      { numRuns: 2000 }
    )
  })
})
