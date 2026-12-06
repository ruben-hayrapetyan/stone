import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { folderForNewNote } from '../../src/renderer/src/lib/new-note-folder'

const folders = ['Projects', 'Projects/2027', 'Archive']
const base = { selected: null, activeRelPath: null, inbox: 'Inbox', folders, notes: [] as string[] }

describe('folderForNewNote', () => {
  it('uses the folder selected in the tree', () => {
    expect(folderForNewNote({ ...base, selected: { kind: 'folder', path: 'Projects/2027' } })).toBe('Projects/2027')
  })

  it('uses the folder of the note selected in the tree', () => {
    expect(folderForNewNote({ ...base, selected: { kind: 'note', path: 'Archive/Old.md' } })).toBe('Archive')
    expect(folderForNewNote({ ...base, selected: { kind: 'note', path: 'Top.md' } })).toBe('')
  })

  it('uses the open note’s folder when nothing in the tree is selected', () => {
    expect(folderForNewNote({ ...base, activeRelPath: 'Projects/Plan.md' })).toBe('Projects')
  })

  it('goes to the inbox with nothing selected and nothing open', () => {
    expect(folderForNewNote(base)).toBe('Inbox')
  })

  it('counts a folder that holds a note, even before the folder list has caught up with the disk', () => {
    const fresh = { ...base, notes: ['Tabs/One.md'] }
    expect(folderForNewNote({ ...fresh, activeRelPath: 'Tabs/One.md' })).toBe('Tabs')
    expect(folderForNewNote({ ...fresh, selected: { kind: 'folder', path: 'Tabs' } })).toBe('Tabs')
  })

  it('skips a selection whose folder has since gone', () => {
    expect(folderForNewNote({ ...base, selected: { kind: 'folder', path: 'Gone' }, activeRelPath: 'Archive/A.md' })).toBe('Archive')
    expect(folderForNewNote({ ...base, selected: { kind: 'note', path: 'Gone/A.md' } })).toBe('Inbox')
  })
})

describe('folderForNewNote, for any selection', () => {
  it('names a folder that exists, or the inbox', () => {
    const path = fc.constantFrom('', 'Projects', 'Projects/2027', 'Archive', 'Gone', 'Gone/Deeper')
    const row = fc.option(fc.record({ kind: fc.constantFrom<'note' | 'folder'>('note', 'folder'), path }), { nil: null })
    fc.assert(
      fc.property(row, fc.option(path.map((p) => `${p ? `${p}/` : ''}N.md`), { nil: null }), (selected, activeRelPath) => {
        const folder = folderForNewNote({ selected, activeRelPath, inbox: 'Inbox', folders, notes: [] })
        expect(['', 'Inbox', ...folders]).toContain(folder)
      })
    )
  })
})
