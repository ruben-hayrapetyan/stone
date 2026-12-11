import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { movedFavorites, movedUnsaved, retargetOpenNotes, type OpenNotes } from '../../src/renderer/src/lib/retarget'
import { movePath } from '@shared/path-move'

const places = (paths: string[]) => paths.map((relPath, line) => ({ relPath, line }))
const tab = (id: string, relPath: string, history = [relPath]) => ({ id, relPath, history: places(history), index: history.length - 1, preview: false })
const doc = (content: string, dirty = false) => ({ content, hash: 'h', dirty, revealLine: null })

describe('movePath', () => {
  it('moves the one note that was renamed or moved', () => {
    const move = movePath({ kind: 'note', from: 'Notes/Draft.md', to: 'Ideas/Draft.md' })
    expect(move('Notes/Draft.md')).toBe('Ideas/Draft.md')
    expect(move('Notes/Draft 2.md')).toBe('Notes/Draft 2.md')
  })

  it('moves every note inside a renamed folder, at any depth', () => {
    const move = movePath({ kind: 'folder', from: 'Projects', to: 'Work' })
    expect(move('Projects/Site.md')).toBe('Work/Site.md')
    expect(move('Projects/2026/Plan.md')).toBe('Work/2026/Plan.md')
  })

  it('leaves a folder whose name only starts the same way', () => {
    const move = movePath({ kind: 'folder', from: 'Projects', to: 'Work' })
    expect(move('Projects old/Site.md')).toBe('Projects old/Site.md')
    expect(move('ProjectsX.md')).toBe('ProjectsX.md')
  })

  it('leaves a note named like the folder, beside it', () => {
    expect(movePath({ kind: 'folder', from: 'Projects', to: 'Work' })('Projects.md')).toBe('Projects.md')
  })

  it('moves a nested folder without touching its parent', () => {
    const move = movePath({ kind: 'folder', from: 'A/B', to: 'A/C' })
    expect(move('A/B/n.md')).toBe('A/C/n.md')
    expect(move('A/n.md')).toBe('A/n.md')
  })
})

describe('retargetOpenNotes', () => {
  const open: OpenNotes = {
    panes: [
      { id: 'p1', active: 1, size: 1, tabs: [tab('t1', 'Welcome.md'), tab('t2', 'Projects/Site.md', ['Welcome.md', 'Projects/Site.md'])] },
      { id: 'p2', active: 0, size: 1, tabs: [tab('t3', 'Projects/Site.md')] }
    ],
    docs: { 'Welcome.md': doc('# Welcome'), 'Projects/Site.md': doc('# Site\nunsaved', true) },
    activeRelPath: 'Projects/Site.md'
  }
  const moved = retargetOpenNotes(open, movePath({ kind: 'folder', from: 'Projects', to: 'Work' }))

  it('points every tab of a moved note at its new path, in every pane', () => {
    expect(moved.panes.flatMap((p) => p.tabs.map((t) => t.relPath))).toEqual(['Welcome.md', 'Work/Site.md', 'Work/Site.md'])
  })

  it('rewrites each tab history, so Back does not lead to the old path, keeping each place’s line', () => {
    expect(moved.panes[0].tabs[1].history).toEqual(places(['Welcome.md', 'Work/Site.md']))
  })

  it('keeps the open text, unsaved edits and all, under the new path', () => {
    expect(moved.docs['Work/Site.md']).toEqual(doc('# Site\nunsaved', true))
    expect(moved.docs['Projects/Site.md']).toBeUndefined()
    expect(moved.docs['Welcome.md']).toBe(open.docs['Welcome.md'])
  })

  it('moves the active note', () => {
    expect(moved.activeRelPath).toBe('Work/Site.md')
  })

  it('keeps tab ids, positions and the active tab', () => {
    expect(moved.panes.map((p) => [p.id, p.active, p.tabs.map((t) => t.id)])).toEqual([
      ['p1', 1, ['t1', 't2']],
      ['p2', 0, ['t3']]
    ])
  })

  it('returns the same objects when nothing open was moved', () => {
    const same = retargetOpenNotes(open, movePath({ kind: 'note', from: 'Elsewhere.md', to: 'Other.md' }))
    expect(same.panes[0].tabs[0]).toBe(open.panes[0].tabs[0])
    expect(same.docs).toEqual(open.docs)
  })

  it('copes with no active note', () => {
    expect(retargetOpenNotes({ ...open, activeRelPath: null }, (p) => p).activeRelPath).toBeNull()
  })
})

const segment = fc.constantFrom('A', 'B', 'Notes', 'Notes old', 'x')
const folderPath = fc.array(segment, { minLength: 1, maxLength: 3 }).map((parts) => parts.join('/'))
const notePath = fc.tuple(fc.array(segment, { maxLength: 3 }), fc.constantFrom('a.md', 'b.md', 'Notes.md')).map(([dirs, name]) => [...dirs, name].join('/'))

// Decision 129: a save queued under the old name found nothing once the note had moved, so typing
// that landed during a rename stayed in the editor, never written.
describe('movedFavorites', () => {
  it('follows a renamed note and the notes of a moved folder, keeping their places (decision 162)', () => {
    const favorites = ['Inbox.md', 'Projects/Plan.md', 'Projects/Deep/Notes.md', 'Other.md']
    expect(movedFavorites(favorites, movePath({ kind: 'note', from: 'Inbox.md', to: 'Renamed.md' }))).toEqual([
      'Renamed.md', 'Projects/Plan.md', 'Projects/Deep/Notes.md', 'Other.md'
    ])
    expect(movedFavorites(favorites, movePath({ kind: 'folder', from: 'Projects', to: 'Work' }))).toEqual([
      'Inbox.md', 'Work/Plan.md', 'Work/Deep/Notes.md', 'Other.md'
    ])
  })

  it('says nothing changed when no favourite moved', () => {
    expect(movedFavorites(['Inbox.md'], movePath({ kind: 'note', from: 'Other.md', to: 'Elsewhere.md' }))).toBeNull()
  })
})

describe('movedUnsaved', () => {
  const docs = {
    'Projects/Site.md': doc('# Site\nunsaved', true),
    'Projects/Plan.md': doc('# Plan'),
    'Welcome.md': doc('# Welcome\nunsaved', true)
  }

  it('names each moved note still holding typing not yet saved, by its new path', () => {
    expect(movedUnsaved(docs, movePath({ kind: 'folder', from: 'Projects', to: 'Work' }))).toEqual(['Work/Site.md'])
  })

  it('names a renamed note with typing not yet saved', () => {
    expect(movedUnsaved(docs, movePath({ kind: 'note', from: 'Welcome.md', to: 'Hello.md' }))).toEqual(['Hello.md'])
  })

  it('names nothing when the moved notes are saved, or the unsaved ones did not move', () => {
    expect(movedUnsaved(docs, movePath({ kind: 'note', from: 'Projects/Plan.md', to: 'Plan.md' }))).toEqual([])
  })
})

describe('retargeting, for any open notes and any folder rename', () => {
  it('names to be saved exactly the moved notes that held typing not yet saved, by their new paths', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(notePath, fc.boolean()), { maxLength: 8 }), folderPath, segment, (entries, from, newName) => {
        const to = [...from.split('/').slice(0, -1), `${newName} renamed`].join('/')
        const docs = Object.fromEntries(entries.map(([p, dirty]) => [p, doc(p, dirty)]))
        const move = movePath({ kind: 'folder', from, to })
        const expected = Object.keys(docs)
          .filter((p) => docs[p].dirty && p.startsWith(`${from}/`))
          .map(move)
        expect(movedUnsaved(docs, move)).toEqual(expected)
      })
    )
  })

  it('leaves nothing open under the old folder, moves what was there, and touches nothing else', () => {
    fc.assert(
      fc.property(fc.array(notePath, { minLength: 1, maxLength: 8 }), folderPath, segment, (paths, from, newName) => {
        const to = [...from.split('/').slice(0, -1), `${newName} renamed`].join('/')
        const open: OpenNotes = {
          panes: [{ id: 'p', active: 0, size: 1, tabs: paths.map((p, i) => tab(`t${i}`, p, [paths[0], p])) }],
          docs: Object.fromEntries(paths.map((p) => [p, doc(p, true)])),
          activeRelPath: paths[0]
        }
        const moved = retargetOpenNotes(open, movePath({ kind: 'folder', from, to }))
        const inside = (p: string) => p.startsWith(`${from}/`)
        const expected = (p: string) => (inside(p) ? `${to}/${p.slice(from.length + 1)}` : p)
        const tabs = moved.panes[0].tabs
        expect(tabs).toHaveLength(paths.length)
        tabs.forEach((t, i) => {
          expect(t.relPath).toBe(expected(paths[i]))
          expect(t.history).toEqual(places([paths[0], paths[i]].map(expected)))
        })
        // Each document keeps its own unsaved text, under the path its tab now shows.
        for (const p of paths) expect(moved.docs[expected(p)]).toEqual(doc(p, true))
        expect(Object.keys(moved.docs).some(inside)).toBe(false)
        expect(Object.keys(moved.docs)).toHaveLength(new Set(paths).size)
        expect(moved.activeRelPath).toBe(expected(paths[0]))
      })
    )
  })
})
