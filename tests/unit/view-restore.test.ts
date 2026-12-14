/**
 * A deleted view put back by the toast's Undo (third audit, canvas-views 5). Delete view took a view with its filters,
 * sorts and rollups at once, with no word and no Undo; the second click of a double-click on "Save view" did it.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { viewRestored } from '@shared/view-restore'
import type { SavedView } from '@shared/types'

// Only a view's id says which it is; the rest of it goes back as it was.
const view = (id: string): SavedView => ({ id, name: id, kind: 'table' }) as unknown as SavedView
const ids = (views: SavedView[]): string[] => views.map((one) => one.id)

describe('a deleted view put back (third audit, canvas-views 5)', () => {
  it('goes back to its place among the views', () => {
    expect(ids(viewRestored([view('a'), view('c')], view('b'), 1))).toEqual(['a', 'b', 'c'])
    expect(ids(viewRestored([], view('b'), 0))).toEqual(['b'])
  })

  it('goes last when fewer views are left than stood before it', () => {
    expect(ids(viewRestored([view('a')], view('b'), 3))).toEqual(['a', 'b'])
  })

  it('is not put back twice', () => {
    const views = [view('a'), view('b')]
    expect(viewRestored(views, view('b'), 0)).toBe(views)
  })
})

describe('a deleted view put back, for any views', () => {
  it('gives back the list it was deleted from', () => {
    const names = fc.uniqueArray(fc.string({ minLength: 1 }), { minLength: 1, maxLength: 6 })
    fc.assert(
      fc.property(names, fc.nat(), (written, at) => {
        const views = written.map(view)
        const index = at % views.length
        const left = views.filter((_, place) => place !== index)
        expect(ids(viewRestored(left, views[index], index))).toEqual(written)
      })
    )
  })
})
