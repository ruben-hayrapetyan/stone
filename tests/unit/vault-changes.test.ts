import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { withChanges } from '../../src/renderer/src/lib/vault-changes'
import { byPlace, byRecent } from '../../src/shared/vault-order'

interface Note {
  relPath: string
  mtime: number
}
interface Task {
  relPath: string
  line: number
}

const note = (relPath: string, mtime: number): Note => ({ relPath, mtime })
const task = (relPath: string, line: number): Task => ({ relPath, line })
const nothing = { whole: false, notes: [], tasks: [], gone: [] }
const listed = {
  notes: [note('B.md', 3), note('A.md', 2), note('C.md', 1)],
  tasks: [task('A.md', 1), task('A.md', 4), task('B.md', 0), task('C.md', 2)]
}
const places = (tasks: Task[]): string[] => tasks.map((t) => `${t.relPath}:${t.line}`)

describe('the vault as a window holds it, after what changed (decision 659)', () => {
  it('is what was sent, when the whole vault was', () => {
    const whole = { whole: true, notes: [note('D.md', 1)], tasks: [task('D.md', 0)], gone: [] }
    expect(withChanges(listed, whole)).toEqual({ notes: whole.notes, tasks: whole.tasks })
  })

  it('moves a note saved to the top, and puts its tasks in their place', () => {
    const saved = { ...nothing, notes: [note('A.md', 9)], tasks: [task('A.md', 1), task('A.md', 2), task('A.md', 5)] }
    const after = withChanges(listed, saved)
    expect(after.notes.map((n) => n.relPath)).toEqual(['A.md', 'B.md', 'C.md'])
    expect(places(after.tasks)).toEqual(['A.md:1', 'A.md:2', 'A.md:5', 'B.md:0', 'C.md:2'])
  })

  it('drops a note gone, and its tasks', () => {
    const after = withChanges(listed, { ...nothing, gone: ['B.md'] })
    expect(after.notes.map((n) => n.relPath)).toEqual(['A.md', 'C.md'])
    expect(places(after.tasks)).toEqual(['A.md:1', 'A.md:4', 'C.md:2'])
  })

  it('adds a note new to the vault, with its tasks', () => {
    const after = withChanges(listed, { ...nothing, notes: [note('AB.md', 2)], tasks: [task('AB.md', 0)] })
    expect(after.notes.map((n) => n.relPath)).toEqual(['B.md', 'A.md', 'AB.md', 'C.md'])
    expect(places(after.tasks)).toEqual(['A.md:1', 'A.md:4', 'AB.md:0', 'B.md:0', 'C.md:2'])
  })

  it('keeps the very lists it had when nothing changed, so nothing drawn from them is drawn again', () => {
    const after = withChanges(listed, nothing)
    expect(after.notes).toBe(listed.notes)
    expect(after.tasks).toBe(listed.tasks)
  })
})

describe('the vault as a window holds it, for any run of changes', () => {
  const name = fc.constantFrom('A.md', 'B.md', 'C.md', 'D.md', 'E.md')
  const change = fc.oneof(
    fc.record({ relPath: name, mtime: fc.integer({ min: 0, max: 5 }), lines: fc.uniqueArray(fc.nat(6)) }),
    fc.record({ relPath: name, gone: fc.constant(true) })
  )

  it('is what reading the whole vault gives', () => {
    fc.assert(
      fc.property(fc.array(fc.array(change, { maxLength: 4 }), { maxLength: 6 }), (reads) => {
        const vault = new Map<string, { mtime: number; lines: number[] }>()
        const wholeRead = (): { notes: Note[]; tasks: Task[] } => ({
          notes: [...vault].map(([relPath, { mtime }]) => note(relPath, mtime)).sort(byRecent),
          tasks: [...vault].flatMap(([relPath, { lines }]) => lines.map((line) => task(relPath, line))).sort(byPlace)
        })
        let held = wholeRead()
        for (const changes of reads) {
          for (const one of changes) {
            if ('gone' in one) vault.delete(one.relPath)
            else vault.set(one.relPath, { mtime: one.mtime, lines: one.lines })
          }
          const touched = [...new Set(changes.map((one) => one.relPath))]
          const now = wholeRead()
          held = withChanges(held, {
            whole: false,
            notes: now.notes.filter((n) => touched.includes(n.relPath)),
            tasks: now.tasks.filter((t) => touched.includes(t.relPath)),
            gone: touched.filter((relPath) => !vault.has(relPath))
          })
          expect(held).toEqual(now)
        }
      })
    )
  })
})
