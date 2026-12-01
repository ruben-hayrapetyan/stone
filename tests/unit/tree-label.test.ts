import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { compareTreeNotes, dayTitle, folderOf, noteFileName, treeLabel } from '../../src/renderer/src/lib/tree-label'

describe('noteFileName', () => {
  it('is the file’s own name, without its folder or .md', () => {
    expect(noteFileName('Projects/Site.md')).toBe('Site')
    expect(noteFileName('Root.MD')).toBe('Root')
    expect(noteFileName('a/b/v1.2 notes.md')).toBe('v1.2 notes')
  })
})

describe('folderOf', () => {
  it('is the folder path a note is in, without a trailing slash', () => {
    expect(folderOf('Projects/Site.md')).toBe('Projects')
    expect(folderOf('a/b/c/Deep.md')).toBe('a/b/c')
  })

  it('is empty for a note at the vault’s root', () => {
    expect(folderOf('Root.md')).toBe('')
  })
})

describe('treeLabel', () => {
  it('shows the filename, whatever the note’s heading says', () => {
    expect(treeLabel('Projects/Site.md')).toBe('Site')
  })

  it('shows a daily note’s date the way people read dates', () => {
    expect(treeLabel('Journal/2026-11-30.md')).toBe('30 Nov 2026')
    expect(treeLabel('2026-01-05.md')).toBe('5 Jan 2026')
  })

  it('leaves a name that only looks like a date alone', () => {
    expect(treeLabel('2026-13-40.md')).toBe('2026-13-40')
    expect(treeLabel('2026-11-30 plan.md')).toBe('2026-11-30 plan')
  })

  it('reads a year below 100 as written, not as 19xx', () => {
    expect(treeLabel('0050-01-01.md')).toBe('1 Jan 50')
  })
})

describe('dayTitle', () => {
  it('names a daily note by its weekday and the date the tree shows', () => {
    expect(dayTitle('Journal/2026-11-30.md')).toBe('Monday, 30 Nov 2026')
    expect(dayTitle('2024-02-29.md')).toBe('Thursday, 29 Feb 2024')
  })

  it('gives nothing for a note that is not a day', () => {
    expect(dayTitle('Projects/Site.md')).toBeNull()
    expect(dayTitle('2026-02-30.md')).toBeNull()
    expect(dayTitle('2026-W48.md')).toBeNull()
  })
})

describe('compareTreeNotes', () => {
  const sorted = (paths: string[]) => [...paths].sort(compareTreeNotes)

  it('sorts by filename, so a renamed note moves to its new place', () => {
    expect(sorted(['B/Zebra.md', 'B/apple.md', 'B/Mango.md'])).toEqual(['B/apple.md', 'B/Mango.md', 'B/Zebra.md'])
  })

  it('puts numbers in counting order', () => {
    expect(sorted(['Note 10.md', 'Note 9.md', 'Note 1.md'])).toEqual(['Note 1.md', 'Note 9.md', 'Note 10.md'])
  })

  it('keeps daily notes in date order', () => {
    expect(sorted(['2026-11-30.md', '2025-12-01.md', '2026-01-05.md'])).toEqual(['2025-12-01.md', '2026-01-05.md', '2026-11-30.md'])
  })

  it('calls a note equal only to itself', () => {
    expect(compareTreeNotes('A/x.md', 'A/x.md')).toBe(0)
    expect(compareTreeNotes('A/x.md', 'B/x.md')).toBeLessThan(0)
    expect(compareTreeNotes('B/x.md', 'A/x.md')).toBeGreaterThan(0)
  })

  it('breaks a tie between names that differ only in case by the full path, so the order never wobbles', () => {
    expect(sorted(['b.md', 'B.md'])).toEqual(sorted(['B.md', 'b.md']))
  })
})

const name = fc.stringMatching(/^[A-Za-z0-9 ._-]{1,12}$/)
const relPath = fc.tuple(fc.constantFrom('', 'A/', 'A/B/'), name).map(([dir, n]) => `${dir}${n}.md`)

describe('tree labels and order, for any notes', () => {
  it('label a note by its own name, with no folder in it', () => {
    fc.assert(
      fc.property(relPath, (p) => {
        expect(noteFileName(p)).not.toContain('/')
        expect(`${noteFileName(p)}.md`).toBe(p.split('/').pop())
      })
    )
  })

  it('sort the same way whatever order the notes arrive in', () => {
    fc.assert(
      fc.property(fc.uniqueArray(relPath, { maxLength: 12 }), fc.nat(), (paths, seed) => {
        const shuffled = [...paths].sort((a, b) => ((a.length * 31 + seed) % 7) - ((b.length * 31 + seed) % 7))
        expect([...shuffled].sort(compareTreeNotes)).toEqual([...paths].sort(compareTreeNotes))
      })
    )
  })

  it('order consistently: a before b exactly when b is after a', () => {
    fc.assert(
      fc.property(relPath, relPath, (a, b) => {
        // Summed rather than negated: -0 and 0 differ to toBe, and a path compared with itself gives 0 both ways.
        expect(Math.sign(compareTreeNotes(a, b)) + Math.sign(compareTreeNotes(b, a))).toBe(0)
        if (a !== b) expect(compareTreeNotes(a, b)).not.toBe(0)
      })
    )
  })

  it('splits a path into its folder and file name with nothing lost', () => {
    fc.assert(
      fc.property(fc.array(fc.stringMatching(/^[^/]+$/), { minLength: 1, maxLength: 4 }), (parts) => {
        const relPath = `${parts.join('/')}.md`
        const folder = folderOf(relPath)
        expect(folder).toBe(parts.slice(0, -1).join('/'))
        expect(`${folder ? `${folder}/` : ''}${noteFileName(relPath)}.md`).toBe(relPath)
      })
    )
  })
})

describe('a daily note’s title, for any day', () => {
  it('ends with the tree’s label and starts with the right weekday', () => {
    const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
    fc.assert(
      fc.property(fc.date({ min: new Date(1900, 0, 1), max: new Date(2200, 11, 31), noInvalidDate: true }), (date) => {
        const iso = `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
        const relPath = `Journal/${iso}.md`
        expect(dayTitle(relPath)).toBe(`${weekdays[date.getDay()]}, ${treeLabel(relPath)}`)
      })
    )
  })
})
