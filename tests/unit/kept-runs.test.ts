import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { noteOfRunKey, runsToDrop } from '../../src/renderer/src/lib/kept-runs'

const idle = (...keys: string[]): { key: string; busy: boolean }[] => keys.map((key) => ({ key, busy: false }))

describe('noteOfRunKey', () => {
  it('reads the note a block’s run is filed under, by its id or by its place', () => {
    expect(noteOfRunKey('Notes/Plan.md@12')).toBe('Notes/Plan.md')
    expect(noteOfRunKey('Plan.md#0')).toBe('Plan.md')
  })

  it('keeps an @ or # that belongs to the note’s own name', () => {
    expect(noteOfRunKey('a@b #1.md@3')).toBe('a@b #1.md')
  })
})

describe('runsToDrop', () => {
  it('drops nothing when nothing has run', () => {
    expect(runsToDrop([], 1)).toEqual([])
  })

  it('keeps every block of a note, however many it has', () => {
    const many = idle(...Array.from({ length: 70 }, (_, i) => `Many.md@${i}`))
    expect(runsToDrop(many, 2)).toEqual([])
  })

  it('drops the whole note run longest ago once more notes than the cap have output', () => {
    expect(runsToDrop(idle('A.md@1', 'A.md@2', 'B.md@1', 'C.md@1'), 2)).toEqual(['A.md@1', 'A.md@2'])
  })

  it('counts a note as run when its latest block was', () => {
    expect(runsToDrop(idle('A.md@1', 'B.md@1', 'A.md@2', 'C.md@1'), 2)).toEqual(['B.md@1'])
  })

  it('keeps a note with a block running or queued, and drops the next oldest instead', () => {
    const entries = [{ key: 'A.md@1', busy: true }, ...idle('A.md@2', 'B.md@1', 'C.md@1')]
    expect(runsToDrop(entries, 2)).toEqual(['B.md@1'])
  })

  it('drops nothing when every older note is still running', () => {
    const entries = [{ key: 'A.md@1', busy: true }, { key: 'B.md#0', busy: true }, ...idle('C.md@1')]
    expect(runsToDrop(entries, 2)).toEqual([])
  })
})

describe('runsToDrop, for any runs', () => {
  const entry = fc.record({
    key: fc.tuple(fc.constantFrom('A.md', 'B.md', 'C.md', 'D.md', 'E.md'), fc.nat(9)).map(([n, i]) => `${n}@${i}`),
    busy: fc.boolean()
  })
  const entries = fc.uniqueArray(entry, { selector: (e) => e.key, maxLength: 30 })

  it('drops whole idle notes, oldest first, never the latest, until the cap or only busy notes are left over', () => {
    fc.assert(
      fc.property(entries, fc.integer({ min: 1, max: 4 }), (all, cap) => {
        const dropped = new Set(runsToDrop(all, cap))
        const lastRun = new Map(all.map((e, i) => [noteOfRunKey(e.key), i]))
        const busy = new Set(all.filter((e) => e.busy).map((e) => noteOfRunKey(e.key)))
        const droppedNotes = new Set(all.filter((e) => dropped.has(e.key)).map((e) => noteOfRunKey(e.key)))
        const keptNotes = [...lastRun.keys()].filter((note) => !droppedNotes.has(note))
        const latest = all.length > 0 ? noteOfRunKey(all[all.length - 1].key) : null

        for (const e of all) expect(dropped.has(e.key)).toBe(droppedNotes.has(noteOfRunKey(e.key)))
        for (const note of droppedNotes) {
          expect(busy.has(note) || note === latest).toBe(false)
          for (const kept of keptNotes) {
            if (!busy.has(kept) && kept !== latest) expect(lastRun.get(kept)!).toBeGreaterThan(lastRun.get(note)!)
          }
        }
        const spare = keptNotes.filter((note) => !busy.has(note) && note !== latest)
        expect(keptNotes.length <= cap || spare.length === 0).toBe(true)
      })
    )
  })
})
