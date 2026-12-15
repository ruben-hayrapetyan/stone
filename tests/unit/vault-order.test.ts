import { describe, expect, it } from 'vitest'
import { byPlace, byRecent } from '../../src/shared/vault-order'

const note = (relPath: string, mtime: number): { relPath: string; mtime: number } => ({ relPath, mtime })
const task = (relPath: string, line: number): { relPath: string; line: number } => ({ relPath, line })

describe('the order every window lists notes and tasks in (decision 659)', () => {
  it('lists notes newest first, and notes as new as each other by path', () => {
    const notes = [note('b.md', 5), note('a.md', 5), note('c.md', 9), note('B.md', 5)]
    expect(notes.sort(byRecent).map((n) => n.relPath)).toEqual(['c.md', 'B.md', 'a.md', 'b.md'])
  })

  it('lists tasks by note path, then by line', () => {
    const tasks = [task('b.md', 1), task('a.md', 7), task('a.md', 2), task('b.md', 0)]
    expect(tasks.sort(byPlace).map((t) => `${t.relPath}:${t.line}`)).toEqual(['a.md:2', 'a.md:7', 'b.md:0', 'b.md:1'])
  })

  it('puts two of the same place level', () => {
    expect(byPlace(task('a.md', 1), task('a.md', 1))).toBe(0)
    expect(byRecent(note('a.md', 1), note('a.md', 1))).toBe(0)
  })
})
