import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { foldersDownTo, foldersHolding, parentFolder } from '../../src/renderer/src/lib/tree-folders'

describe('parentFolder', () => {
  it('is the folder a note or folder sits in, or "" at the vault root', () => {
    expect(parentFolder('Plans/2026/Launch.md')).toBe('Plans/2026')
    expect(parentFolder('Plans')).toBe('')
    expect(parentFolder('Launch.md')).toBe('')
  })
})

describe('foldersDownTo', () => {
  it('lists a folder and every folder above it, from the top down', () => {
    expect(foldersDownTo('a/b/c')).toEqual(['a', 'a/b', 'a/b/c'])
    expect(foldersDownTo('Plans')).toEqual(['Plans'])
  })

  it('lists nothing for the vault root', () => {
    expect(foldersDownTo('')).toEqual([])
  })
})

describe('foldersHolding', () => {
  it('lists every folder the notes sit in, however deep, each once', () => {
    expect(foldersHolding(['Plans/2026/Launch.md', 'Plans/Ideas.md', 'Loose.md', 'Archive/Old.md'])).toEqual([
      'Plans',
      'Plans/2026',
      'Archive'
    ])
  })

  it('lists none for notes at the vault root, or no notes', () => {
    expect(foldersHolding(['Loose.md'])).toEqual([])
    expect(foldersHolding([])).toEqual([])
  })
})

describe('tree folders, for any paths', () => {
  const segment = fc.constantFrom('a', 'b', 'Plans', 'x y')
  const folder = fc.array(segment, { maxLength: 4 }).map((parts) => parts.join('/'))

  it('ends foldersDownTo at the folder itself, each step one level deeper and inside the last', () => {
    fc.assert(
      fc.property(folder, (f) => {
        const chain = foldersDownTo(f)
        expect(chain.length).toBe(f ? f.split('/').length : 0)
        if (f) expect(chain[chain.length - 1]).toBe(f)
        chain.forEach((step, i) => {
          if (i > 0) expect(parentFolder(step)).toBe(chain[i - 1])
        })
      })
    )
  })

  it('lists in foldersHolding exactly the folders above each note, without repeats', () => {
    fc.assert(
      fc.property(fc.array(folder), (folders) => {
        const notes = folders.map((f) => (f ? `${f}/n.md` : 'n.md'))
        const held = foldersHolding(notes)
        expect(new Set(held).size).toBe(held.length)
        expect(new Set(held)).toEqual(new Set(notes.flatMap((n) => foldersDownTo(parentFolder(n)))))
      })
    )
  })
})
