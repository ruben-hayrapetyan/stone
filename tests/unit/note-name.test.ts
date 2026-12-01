import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { cleanNoteName, namesInFolder, noteNameProblem } from '../../src/renderer/src/lib/note-name'

describe('cleanNoteName', () => {
  it('trims space and a typed .md, since the extension is added for you', () => {
    expect(cleanNoteName('  Groceries  ')).toBe('Groceries')
    expect(cleanNoteName('Groceries.MD')).toBe('Groceries')
    expect(cleanNoteName('Groceries .md ')).toBe('Groceries')
  })

  it('keeps dots and spaces inside a name', () => {
    expect(cleanNoteName('v1.2 release notes')).toBe('v1.2 release notes')
  })
})

describe('noteNameProblem', () => {
  it('accepts an ordinary name', () => {
    expect(noteNameProblem('Meeting notes', [])).toBeNull()
  })

  it('asks for a name when there is none', () => {
    expect(noteNameProblem('   ', [])).toBe('A note needs a name.')
    expect(noteNameProblem('.md', [])).toBe('A note needs a name.')
  })

  it('refuses a slash, which would make a folder', () => {
    expect(noteNameProblem('a/b', [])).toBe('A name can’t contain / or \\.')
    expect(noteNameProblem('a\\b', [])).toBe('A name can’t contain / or \\.')
  })

  it('refuses characters a file name can’t hold on some system, naming the one found', () => {
    expect(noteNameProblem('What? Why', [])).toBe('A name can’t contain ?')
    expect(noteNameProblem('a:b', [])).toBe('A name can’t contain :')
    expect(noteNameProblem('tab\there', [])).toBe('A name can’t contain control characters.')
  })

  it('refuses a leading dot, which would hide the file', () => {
    expect(noteNameProblem('.secret', [])).toBe('A name can’t start with a dot: the file would be hidden.')
  })

  it('refuses a name too long for a file', () => {
    expect(noteNameProblem('x'.repeat(201), [])).toBe('That name is too long; keep it under 200 characters.')
    expect(noteNameProblem('x'.repeat(200), [])).toBeNull()
  })

  it('refuses a name already used in the folder, whatever its case', () => {
    expect(noteNameProblem('groceries', ['Groceries'])).toBe('There’s already a note called “Groceries” here.')
    expect(noteNameProblem('Groceries.md', ['Groceries'])).toBe('There’s already a note called “Groceries” here.')
  })
})

describe('namesInFolder', () => {
  it('lists the names of notes directly in a folder, without the extension', () => {
    const notes = ['Tabs/One.md', 'Tabs/Deep/Two.md', 'Root.md', 'Tabsy/Three.md']
    expect(namesInFolder(notes, 'Tabs')).toEqual(['One'])
    expect(namesInFolder(notes, '')).toEqual(['Root'])
  })
})

describe('note names, for any text typed', () => {
  it('never throw, and an accepted name is clean, non-empty and free of what a file name can’t hold', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 260 }), fc.array(fc.string()), (raw, taken) => {
        const problem = noteNameProblem(raw, taken)
        if (problem !== null) return
        const name = cleanNoteName(raw)
        expect(name.length).toBeGreaterThan(0)
        expect(name.length).toBeLessThanOrEqual(200)
        expect(name).toBe(name.trim())
        expect(/[\\/<>:"|?*\u0000-\u001f]/.test(name)).toBe(false)
        expect(name.startsWith('.')).toBe(false)
        expect(taken.map((t) => t.toLowerCase())).not.toContain(name.toLowerCase())
      })
    )
  })

  it('refuse a name once a note of that name exists, in any case', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 40 }), fc.boolean(), (raw, upper) => {
        if (noteNameProblem(raw, []) !== null) return
        const name = cleanNoteName(raw)
        const existing = upper ? name.toUpperCase() : name.toLowerCase()
        expect(noteNameProblem(raw, [existing])).toMatch(/already a note/)
      })
    )
  })
})
