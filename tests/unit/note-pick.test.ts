import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { notesToPick } from '../../src/renderer/src/lib/note-pick'

const vault = ['Plans/Lines.md', 'Archive/Old lines.md', 'Inbox.md', 'Archive/Taxes.md', 'Daily/2026-12-11.md']
const names = (query: string, limit = 200): string[] => notesToPick(vault, query, limit).map((row) => row.name)

describe('notesToPick', () => {
  it('names notes as the tree does, with their folders (decision 182)', () => {
    expect(notesToPick(vault, 'lines', 200)).toEqual([
      { relPath: 'Plans/Lines.md', name: 'Lines', folder: 'Plans' },
      { relPath: 'Archive/Old lines.md', name: 'Old lines', folder: 'Archive' }
    ])
  })

  it('lists every note by name when nothing is typed', () => {
    expect(names('')).toEqual(['11 Dec 2026', 'Inbox', 'Lines', 'Old lines', 'Taxes'])
    expect(notesToPick(vault, '  ', 200).find((row) => row.name === 'Inbox')?.folder).toBe('')
  })

  it('finds a note by its folder, after the notes whose names match', () => {
    expect(names('arch')).toEqual(['Taxes', 'Old lines'])
    expect(names('taxes archive')).toEqual(['Taxes'])
    expect(notesToPick(['Archive/Zeta.md', 'Archer notes.md'], 'arch', 200).map((row) => row.name)).toEqual(['Archer notes', 'Zeta'])
  })

  it('finds a daily note by the date it reads as', () => {
    expect(names('11 dec')).toEqual(['11 Dec 2026'])
  })

  it('puts the closer match first, and the shorter path first between equal ones', () => {
    expect(names('old')).toEqual(['Old lines'])
    expect(notesToPick(['B/Same.md', 'A/Same.md'], 'same', 200).map((row) => row.relPath)).toEqual(['A/Same.md', 'B/Same.md'])
  })

  it('keeps at most the number asked for, and nothing for a query that matches no note', () => {
    expect(names('', 2)).toEqual(['11 Dec 2026', 'Inbox'])
    expect(names('zzz')).toEqual([])
  })
})

describe('notesToPick, for any vault and query', () => {
  const relPath = fc
    .tuple(fc.constantFrom('', 'Plans/', 'Archive/', 'A/B/'), fc.stringMatching(/^[A-Za-z][A-Za-z ]{0,8}$/))
    .map(([folder, name]) => `${folder}${name.trim() || 'x'}.md`)
  const relPaths = fc.uniqueArray(relPath, { maxLength: 30 })

  it('offers each note at most once, never more than the limit, and every note when nothing is typed', () => {
    fc.assert(
      fc.property(relPaths, fc.string({ maxLength: 6 }), fc.integer({ min: 1, max: 40 }), (paths, query, limit) => {
        const rows = notesToPick(paths, query, limit)
        expect(rows.length).toBeLessThanOrEqual(limit)
        expect(new Set(rows.map((row) => row.relPath)).size).toBe(rows.length)
        expect(rows.every((row) => paths.includes(row.relPath))).toBe(true)
        expect(notesToPick(paths, '', limit)).toHaveLength(Math.min(paths.length, limit))
      })
    )
  })

  it('finds any note by its whole path', () => {
    fc.assert(
      fc.property(relPaths.filter((paths) => paths.length > 0), (paths) => {
        for (const path of paths) expect(notesToPick(paths, path, paths.length).map((row) => row.relPath)).toContain(path)
      })
    )
  })
})
