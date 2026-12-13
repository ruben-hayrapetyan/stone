import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { linkedRows } from '../../src/shared/link-lines'

const note = (relPath: string) => ({ relPath })
const line = (relPath: string, at: number) => ({ relPath, line: at })

describe('linkedRows, what the Links panel lists for the notes linking here (decision 432)', () => {
  it('lists a note that links from two lines as two rows, one per line', () => {
    expect(linkedRows([note('Plans.md')], [line('Plans.md', 3), line('Plans.md', 9)])).toEqual([
      { source: note('Plans.md'), line: line('Plans.md', 3) },
      { source: note('Plans.md'), line: line('Plans.md', 9) }
    ])
  })

  it('lists a note whose lines are not read yet as one row of its own', () => {
    expect(linkedRows([note('Plans.md')], [])).toEqual([{ source: note('Plans.md'), line: null }])
  })

  it('keeps the notes in their order, each with its own lines', () => {
    const rows = linkedRows(
      [note('B.md'), note('A.md')],
      [line('A.md', 1), line('B.md', 4), line('Gone.md', 2), line('B.md', 6)]
    )
    expect(rows.map((row) => `${row.source.relPath}:${row.line?.line}`)).toEqual(['B.md:4', 'B.md:6', 'A.md:1'])
  })

  it('lists nothing when nothing links here', () => {
    expect(linkedRows([], [line('A.md', 1)])).toEqual([])
  })
})

describe('linkedRows, for any notes and lines', () => {
  const name = fc.constantFrom('A.md', 'B.md', 'C.md', 'D.md')
  const notes = fc.uniqueArray(name, { maxLength: 4 }).map((paths) => paths.map(note))
  const lines = fc.array(fc.record({ relPath: name, line: fc.nat(50) }), { maxLength: 12 })

  it('gives each note one row per line it links from, or one row of its own', () => {
    fc.assert(
      fc.property(notes, lines, (sources, found) => {
        const rows = linkedRows(sources, found)
        const expected = (source: { relPath: string }): number =>
          Math.max(1, found.filter((l) => l.relPath === source.relPath).length)
        for (const source of sources) expect(rows.filter((row) => row.source === source)).toHaveLength(expected(source))
        expect(rows.every((row) => row.line === null || row.line.relPath === row.source.relPath)).toBe(true)
        expect(rows).toHaveLength(sources.reduce((n, source) => n + expected(source), 0))
      })
    )
  })
})
