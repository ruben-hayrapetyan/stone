import { describe, expect, it } from 'vitest'
import { earlierPath, notesMoved, onNotesMoved } from '../../src/renderer/src/lib/doc-moves'

describe('notes moved in this window (decision 169)', () => {
  it('knows each open note by its new path, and leaves the rest', () => {
    notesMoved({ kind: 'folder', from: 'Work', to: 'Archive/Work' }, ['Work/Site.md', 'Home.md'])
    expect(earlierPath('Archive/Work/Site.md')).toBe('Work/Site.md')
    expect(earlierPath('Home.md')).toBeUndefined()
  })

  it('tells each listener the move and where any path ends up, until it stops listening', () => {
    const told: string[] = []
    const stop = onNotesMoved((move, moved) => told.push(`${move.from} ${moved('Draft.md')}`))
    notesMoved({ kind: 'note', from: 'Draft.md', to: 'Plan.md' }, [])
    stop()
    notesMoved({ kind: 'note', from: 'Plan.md', to: 'Final.md' }, [])
    expect(told).toEqual(['Draft.md Plan.md'])
  })
})
