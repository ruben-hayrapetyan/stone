import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { buildNoteTree, counted, definingNotes, notesBeneath, type NoteFolder } from '../../src/renderer/src/lib/note-tree'

interface N { relPath: string }
const n = (relPath: string): N => ({ relPath })

/** The tree as text: folders end in `/`, each line indented under its folder, with the folder's count. */
function outline(folder: NoteFolder<N>, depth = 0): string[] {
  const pad = '  '.repeat(depth)
  return [
    ...folder.folders.flatMap((child) => [
      `${pad}${child.name}/ (${child.notes.length + child.folders.length})`,
      ...outline(child, depth + 1)
    ]),
    ...folder.notes.map((note) => `${pad}${note.relPath.split('/').pop()}`)
  ]
}

const tree = (paths: string[], folders: string[] = []): NoteFolder<N> => {
  const notes = paths.map(n)
  return buildNoteTree(notes, folders, definingNotes(notes), [])
}

describe('buildNoteTree', () => {
  it('puts each note in its folder, folders first, both by name', () => {
    expect(outline(tree(['b.md', 'Zoo/z.md', 'a.md', 'Art/x.md']))).toEqual([
      'Art/ (1)', '  x.md', 'Zoo/ (1)', '  z.md', 'a.md', 'b.md'
    ])
  })

  it('lists a folder note inside its folder like any other note, and counts it', () => {
    expect(outline(tree(['Garden/Garden.md', 'Garden/Roses.md']))).toEqual([
      'Garden/ (2)', '  Garden.md', '  Roses.md'
    ])
  })

  it('lists a folder whose only note is its folder note, instead of an empty folder', () => {
    expect(outline(tree(['Solo/Solo.md']))).toEqual(['Solo/ (1)', '  Solo.md'])
  })

  it('lists folder notes at every depth', () => {
    expect(outline(tree(['A/A.md', 'A/B/B.md']))).toEqual(['A/ (2)', '  B/ (1)', '    B.md', '  A.md'])
  })

  it('shows empty folders, and makes the folders a note path implies', () => {
    expect(outline(tree(['Deep/er/x.md'], ['Empty', 'Deep']))).toEqual([
      'Deep/ (1)', '  er/ (1)', '    x.md', 'Empty/ (0)'
    ])
  })

  it('sorts folders as it sorts notes, numbers in counting order with or without a space', () => {
    expect(outline(tree([], ['Week 10', 'Week 2', 'Week1']))).toEqual(['Week1/ (0)', 'Week 2/ (0)', 'Week 10/ (0)'])
  })

  it('sorts notes as the tree does, numbers in counting order', () => {
    expect(outline(tree(['n10.md', 'n9.md', 'n1.md']))).toEqual(['n1.md', 'n9.md', 'n10.md'])
  })

  it('keeps a folder’s defining note for its icon, even when a filter hides that note', () => {
    const all = [n('Garden/Garden.md'), n('Garden/Roses.md')]
    const shown = buildNoteTree([all[1]], [], definingNotes(all), [])
    expect(shown.folders[0].note).toBe(all[0])
    expect(outline(shown)).toEqual(['Garden/ (1)', '  Roses.md'])
  })

  it('gives a folder without a folder note none', () => {
    expect(tree(['Plain/x.md']).folders[0].note).toBeNull()
  })
})

describe('notesBeneath', () => {
  it('counts the notes in a folder and in every folder inside it', () => {
    const projects = tree(['Projects/Website/Launch.md', 'Projects/Website/Website.md', 'Projects/Plan.md']).folders[0]
    expect(notesBeneath(projects)).toBe(3)
    expect(notesBeneath(projects.folders[0])).toBe(2)
  })

  it('counts nothing for empty folders, however deep', () => {
    expect(notesBeneath(tree([], ['A/B/C']).folders[0])).toBe(0)
  })
})

describe('counted', () => {
  it('says one thing in the singular and any other number in the plural', () => {
    expect(counted(1, 'note')).toBe('1 note')
    expect(counted(0, 'note')).toBe('0 notes')
    expect(counted(12, 'open task')).toBe('12 open tasks')
  })
})

describe('definingNotes', () => {
  it('maps each folder to the note named after it inside it', () => {
    const notes = [n('Garden/Garden.md'), n('Garden/Roses.md'), n('A/B/B.md'), n('Top.md')]
    expect([...definingNotes(notes)].map(([folder, note]) => [folder, note.relPath])).toEqual([
      ['Garden', 'Garden/Garden.md'],
      ['A/B', 'A/B/B.md']
    ])
  })
})

describe('buildNoteTree, for any notes and folders', () => {
  const segment = fc.constantFrom('A', 'B', 'c', 'n2', 'n10')
  const dirs = fc.array(segment, { maxLength: 3 }).map((parts) => parts.join('/'))
  const notePath = fc.tuple(dirs, segment).map(([dir, name]) => (dir ? `${dir}/${name}.md` : `${name}.md`))

  /** Every note in the tree, with the folder path it was found under. */
  function placed(folder: NoteFolder<N>): [string, string][] {
    return [...folder.notes.map((note): [string, string] => [folder.path, note.relPath]), ...folder.folders.flatMap(placed)]
  }
  function allFolders(folder: NoteFolder<N>): NoteFolder<N>[] {
    return folder.folders.flatMap((child) => [child, ...allFolders(child)])
  }

  it('lists every note exactly once, in the folder its path names, folder notes included', () => {
    fc.assert(
      fc.property(fc.uniqueArray(notePath, { maxLength: 15 }), fc.array(dirs.filter(Boolean), { maxLength: 4 }), (paths, folders) => {
        const result = tree(paths, folders)
        const found = placed(result)
        expect(found.map(([, relPath]) => relPath).sort()).toEqual([...paths].sort())
        for (const [folder, relPath] of found) {
          expect(folder).toBe(relPath.includes('/') ? relPath.slice(0, relPath.lastIndexOf('/')) : '')
        }
        const paths_ = allFolders(result).map((f) => f.path)
        expect(new Set(paths_).size).toBe(paths_.length)
        for (const folder of folders) expect(paths_).toContain(folder)
      })
    )
  })

  it('gives each folder its own note, the one named after it, whenever there is one', () => {
    fc.assert(
      fc.property(fc.uniqueArray(notePath, { maxLength: 15 }), (paths) => {
        for (const folder of allFolders(tree(paths))) {
          const own = `${folder.path}/${folder.name}.md`
          expect(folder.note?.relPath ?? null).toBe(paths.includes(own) ? own : null)
        }
      })
    )
  })
})

describe('notesBeneath, for any notes', () => {
  const segment = fc.constantFrom('A', 'B', 'c')
  const notePath = fc.tuple(fc.array(segment, { maxLength: 3 }), fc.constantFrom('x', 'y', 'z')).map(([dirs, name]) => [...dirs, `${name}.md`].join('/'))

  it('counts, for each folder, the notes whose path starts with it', () => {
    fc.assert(
      fc.property(fc.uniqueArray(notePath, { maxLength: 20 }), (paths) => {
        const visit = (folder: NoteFolder<N>): void => {
          for (const child of folder.folders) {
            expect(notesBeneath(child)).toBe(paths.filter((p) => p.startsWith(`${child.path}/`)).length)
            visit(child)
          }
        }
        const root = tree(paths)
        visit(root)
        expect(notesBeneath(root)).toBe(paths.length)
      })
    )
  })
})
