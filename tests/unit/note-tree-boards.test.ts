/**
 * Boards in the file tree, each in its folder among the notes (PROGRESS.md decision 577, the user's answer to the
 * third audit's canvas-views 8). The tree listed only notes and folders, so `Boards/` read as empty and a board could
 * be found only in the canvas view's list.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { buildNoteTree, definingNotes, folderFiles, type NoteFolder } from '../../src/renderer/src/lib/note-tree'

interface N { relPath: string }

const tree = (notes: string[], boards: string[], folders: string[] = []): NoteFolder<N> => {
  const metas = notes.map((relPath) => ({ relPath }))
  return buildNoteTree(metas, folders, definingNotes(metas), boards)
}

const names = (folder: NoteFolder<N>): string[] =>
  folderFiles(folder).map((file) => (file.kind === 'note' ? file.note.relPath : `board ${file.relPath}`))

describe('boards in the file tree (third audit, canvas-views 8)', () => {
  it('lists each board in its folder, among the notes by name', () => {
    const root = tree(['B.md', 'D.md', 'Plan.md'], ['C.canvas', 'A.canvas', 'Plan.canvas'])
    expect(names(root)).toEqual(['board A.canvas', 'B.md', 'board C.canvas', 'D.md', 'Plan.md', 'board Plan.canvas'])
  })

  it('makes the folder a board lies in, so a folder of boards holds them', () => {
    const root = tree([], ['Boards/Main.canvas', 'Boards/Old/Draft.canvas'])
    expect(root.folders.map((folder) => folder.path)).toEqual(['Boards'])
    expect(names(root.folders[0])).toEqual(['board Boards/Main.canvas'])
    expect(names(root.folders[0].folders[0])).toEqual(['board Boards/Old/Draft.canvas'])
  })
})

describe('boards in the file tree, for any boards and notes (third audit, canvas-views 8)', () => {
  const segment = fc.constantFrom('A', 'b', 'n2', 'n10')
  const dirs = fc.array(segment, { maxLength: 3 }).map((parts) => parts.join('/'))
  const file = (extension: string) =>
    fc.tuple(dirs, segment).map(([dir, name]) => (dir ? `${dir}/${name}${extension}` : `${name}${extension}`))
  const placed = (folder: NoteFolder<N>): [string, string][] => [
    ...folderFiles(folder).map((entry): [string, string] => [
      folder.path,
      entry.kind === 'note' ? entry.note.relPath : entry.relPath
    ]),
    ...folder.folders.flatMap(placed)
  ]

  it('lists every note and every board once, in the folder its path names', () => {
    fc.assert(
      fc.property(fc.uniqueArray(file('.md'), { maxLength: 10 }), fc.uniqueArray(file('.canvas'), { maxLength: 10 }),
        (notes, boards) => {
          const found = placed(tree(notes, boards))
          expect(found.map(([, relPath]) => relPath).sort()).toEqual([...notes, ...boards].sort())
          for (const [folder, relPath] of found) {
            expect(folder).toBe(relPath.includes('/') ? relPath.slice(0, relPath.lastIndexOf('/')) : '')
          }
        })
    )
  })
})
