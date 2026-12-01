import fc from 'fast-check'
import { afterEach, describe, expect, it } from 'vitest'
import { currentDrag, dropMove, endDrag, startDrag } from '../../src/renderer/src/lib/tree-drop'

afterEach(() => endDrag())

describe('dropMove', () => {
  it('moves a note into the folder it is dropped on', () => {
    expect(dropMove({ kind: 'note', path: 'Inbox/Idea.md' }, 'Projects')).toEqual({ kind: 'note', from: 'Inbox/Idea.md', to: 'Projects' })
  })

  it('moves a note or a folder to the vault root', () => {
    expect(dropMove({ kind: 'note', path: 'Inbox/Idea.md' }, '')).toEqual({ kind: 'note', from: 'Inbox/Idea.md', to: '' })
    expect(dropMove({ kind: 'folder', path: 'Work/Old' }, '')).toEqual({ kind: 'folder', from: 'Work/Old', to: '' })
  })

  it('moves a folder, with everything in it, into another', () => {
    expect(dropMove({ kind: 'folder', path: 'Old' }, 'Archive/2026')).toEqual({ kind: 'folder', from: 'Old', to: 'Archive/2026' })
  })

  it('does nothing for a drop where the item already is', () => {
    expect(dropMove({ kind: 'note', path: 'Inbox/Idea.md' }, 'Inbox')).toBeNull()
    expect(dropMove({ kind: 'note', path: 'Idea.md' }, '')).toBeNull()
    expect(dropMove({ kind: 'folder', path: 'Work/Old' }, 'Work')).toBeNull()
  })

  it('never puts a folder inside itself', () => {
    expect(dropMove({ kind: 'folder', path: 'Work' }, 'Work')).toBeNull()
    expect(dropMove({ kind: 'folder', path: 'Work' }, 'Work/Old')).toBeNull()
  })

  it('tells a folder from another whose name only starts the same', () => {
    expect(dropMove({ kind: 'folder', path: 'Work' }, 'Workshop')).toEqual({ kind: 'folder', from: 'Work', to: 'Workshop' })
  })
})

describe('the drag in progress', () => {
  it('is known while it lasts, because the browser hides what is dragged until the drop', () => {
    expect(currentDrag()).toBeNull()
    startDrag({ kind: 'folder', path: 'Work' })
    expect(currentDrag()).toEqual({ kind: 'folder', path: 'Work' })
    endDrag()
    expect(currentDrag()).toBeNull()
  })
})

describe('dropMove, for any folders', () => {
  const segment = fc.constantFrom('a', 'b', 'ab', 'c')
  const folder = fc.array(segment, { maxLength: 3 }).map((parts) => parts.join('/'))

  it('never moves a folder into itself or anything inside it, nor to where it already is', () => {
    fc.assert(
      fc.property(folder.filter((f) => f !== ''), folder, (from, into) => {
        const move = dropMove({ kind: 'folder', path: from }, into)
        const parent = from.includes('/') ? from.slice(0, from.lastIndexOf('/')) : ''
        const inside = into === from || into.startsWith(`${from}/`)
        expect(move === null).toBe(inside || into === parent)
        if (move) expect(move).toEqual({ kind: 'folder', from, to: into })
      })
    )
  })
})
