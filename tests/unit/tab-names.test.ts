import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { VAULT_ROOT, tabAccessibleName, tabFolders } from '../../src/renderer/src/lib/tab-names'

const named = (path: string): { path: string; name: string } => ({
  path,
  name: path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/, '')
})
const folders = (...paths: string[]): Record<string, string> => Object.fromEntries(tabFolders(paths.map(named)))

describe('tabFolders', () => {
  it('names no folder for a tab whose name is its own', () => {
    expect(folders('Home.md', 'Work/Plan.md')).toEqual({})
  })

  it('tells two notes with one name apart by the folder each sits in', () => {
    expect(folders('Glossary.md', 'reference/Glossary.md')).toEqual({
      'Glossary.md': VAULT_ROOT,
      'reference/Glossary.md': 'reference'
    })
  })

  it('goes up as many folders as it takes, and no further', () => {
    expect(folders('a/x/Plan.md', 'b/x/Plan.md', 'deep/down/c/y/Plan.md')).toEqual({
      'a/x/Plan.md': 'a/x',
      'b/x/Plan.md': 'b/x',
      'deep/down/c/y/Plan.md': 'y'
    })
  })

  it('names the whole folder of a note whose folder ends another’s', () => {
    expect(folders('B/Plan.md', 'A/B/Plan.md')).toEqual({ 'B/Plan.md': 'B', 'A/B/Plan.md': 'A/B' })
  })

  it('leaves alone a note open in two panes, which shares its name only with itself', () => {
    expect(folders('Work/Plan.md', 'Work/Plan.md')).toEqual({})
  })

  it('counts names that differ in case as different', () => {
    expect(folders('a/plan.md', 'b/Plan.md')).toEqual({})
  })

  it('works on a document’s full path as well', () => {
    expect(folders('/Users/r/papers/a.pdf', '/Users/r/old/a.pdf')).toEqual({
      '/Users/r/papers/a.pdf': 'papers',
      '/Users/r/old/a.pdf': 'old'
    })
  })
})

describe('tabFolders, for any open tabs', () => {
  const segment = fc.constantFrom('a', 'b', 'c', 'Work', 'x y')
  const path = fc
    .tuple(fc.array(segment, { maxLength: 4 }), fc.constantFrom('Plan', 'Home', 'plan'))
    .map(([dirs, name]) => [...dirs, `${name}.md`].join('/'))

  it('gives tabs that share a name different folders, each the end of its own, and other tabs none', () => {
    fc.assert(
      fc.property(fc.array(path, { maxLength: 10 }), (paths) => {
        const tabs = paths.map(named)
        const found = tabFolders(tabs)
        const distinct = [...new Set(paths)]
        for (const p of distinct) {
          const name = named(p).name
          const twins = distinct.filter((q) => q !== p && named(q).name === name)
          const folder = found.get(p)
          if (twins.length === 0) {
            expect(folder).toBeUndefined()
            continue
          }
          const own = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : ''
          expect(folder === VAULT_ROOT ? own === '' : own === folder || own.endsWith(`/${folder}`)).toBe(true)
          for (const q of twins) expect(found.get(q)).not.toBe(folder)
        }
      })
    )
  })
})

describe('tabAccessibleName', () => {
  it('is the tab’s name alone for a plain tab', () => {
    expect(tabAccessibleName({ name: 'Plan' })).toBe('Plan')
  })

  it('adds the folder, and says unsaved, preview and pinned', () => {
    expect(tabAccessibleName({ name: 'Plan', folder: 'Work', dirty: true, preview: true, pinned: true })).toBe(
      'Plan, Work, unsaved, preview, pinned'
    )
  })

  it('says each state on its own too', () => {
    expect(tabAccessibleName({ name: 'Plan', dirty: true })).toBe('Plan, unsaved')
    expect(tabAccessibleName({ name: 'Plan', preview: true })).toBe('Plan, preview')
    expect(tabAccessibleName({ name: 'Plan', pinned: true })).toBe('Plan, pinned')
  })
})
