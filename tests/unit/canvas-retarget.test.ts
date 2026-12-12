import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import type { CanvasData, CanvasNode } from '../../src/shared/types'
import { movedPath, retargetCards } from '../../src/shared/canvas-retarget'

const at = { x: 0, y: 0, width: 280, height: 160 }
const fileCard = (id: string, file: string, extra: Partial<CanvasNode> = {}): CanvasNode => ({ id, type: 'file', file, ...at, ...extra }) as CanvasNode
const canvas = (...nodes: CanvasNode[]): CanvasData => ({ nodes, edges: [{ id: 'e1', fromNode: 'a', toNode: 'b' }] as CanvasData['edges'] })

describe('where a file went in a move', () => {
  const moves = new Map([['Notes/Site (3).md', 'Notes/Site three.md']])

  it('is its own entry when it was moved by name', () => {
    expect(movedPath('Notes/Site (3).md', moves)).toBe('Notes/Site three.md')
  })

  it('is its place under a moved folder, for any file in it', () => {
    expect(movedPath('Pics/a.png', new Map(), { from: 'Pics', to: 'Media/Pics' })).toBe('Media/Pics/a.png')
  })

  it('takes its own entry over the folder’s, as a folder note renamed with its folder is', () => {
    const carried = new Map([['Q3/Q3.md', 'Q4/Q4.md']])
    expect(movedPath('Q3/Q3.md', carried, { from: 'Q3', to: 'Q4' })).toBe('Q4/Q4.md')
  })

  it('is null for a file that stayed, including one whose folder only begins the same way', () => {
    expect(movedPath('Other.md', moves)).toBeNull()
    expect(movedPath('Pictures/a.png', new Map(), { from: 'Pics', to: 'Media' })).toBeNull()
  })
})

describe('a canvas after files move', () => {
  it('points a card at the file’s new place and keeps the rest of the card', () => {
    const before = canvas(fileCard('a', 'Site (3).md', { subpath: '#Intro', color: '2' }), { id: 'b', type: 'text', text: 'Hello', ...at })
    expect(retargetCards(before, (file) => (file === 'Site (3).md' ? 'Site three.md' : null))).toEqual({
      nodes: [fileCard('a', 'Site three.md', { subpath: '#Intro', color: '2' }), { id: 'b', type: 'text', text: 'Hello', ...at }],
      edges: before.edges
    })
  })

  it('is null when no card shows a moved file, so nothing is written', () => {
    expect(retargetCards(canvas(fileCard('a', 'Stays.md'), { id: 'b', type: 'link', url: 'https://e.org', ...at }), () => null)).toBeNull()
    expect(retargetCards(canvas(fileCard('a', 'Same.md')), (file) => file)).toBeNull()
    expect(retargetCards({ nodes: [], edges: [] }, () => 'Anything.md')).toBeNull()
  })
})

describe('a canvas after files move, for any canvas', () => {
  const files = fc.constantFrom('A.md', 'B.md', 'Pics/c.png', 'Pics/d.md', 'E.pdf')
  const cards = fc.array(files, { maxLength: 8 }).map((list) => list.map((file, i) => fileCard(`n${i}`, file)))
  const moves = fc.array(fc.tuple(files, fc.constantFrom('Moved/A.md', 'Z.md', 'Pics/e.png')), { maxLength: 3 }).map((pairs) => new Map(pairs))

  it('moves exactly the cards whose files moved, in place, and nothing else', () => {
    fc.assert(
      fc.property(cards, moves, (nodes, moved) => {
        const where = (file: string): string | null => movedPath(file, moved, { from: 'Pics', to: 'Media' })
        const after = retargetCards(canvas(...nodes), where)
        const expected = nodes.map((node) => ({ ...node, file: where((node as { file: string }).file) ?? (node as { file: string }).file }))
        const changed = expected.some((node, i) => node.file !== (nodes[i] as { file: string }).file)
        expect(after).toEqual(changed ? canvas(...(expected as CanvasNode[])) : null)
      })
    )
  })
})
