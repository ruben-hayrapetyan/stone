/**
 * The unsaved changes to each database view, kept while Stone runs (PROGRESS.md decision 575, the user's answer to the
 * third audit's canvas-views 13). One draft was held by the view on screen, so switching to another view, or away
 * from the views, dropped it without a word.
 */
import fc from 'fast-check'
import { beforeEach, describe, expect, it } from 'vitest'
import type { SavedView } from '../../src/shared/types'
import { shownView, useViewDrafts, viewTabs, withDraft } from '../../src/renderer/src/lib/view-drafts'

const view = (id: string, kind: SavedView['kind'] = 'table'): SavedView => ({
  id,
  name: id,
  icon: '',
  kind,
  source: 'notes',
  folder: '',
  filters: [],
  sorts: [],
  groupBy: null,
  columns: ['title']
})

const saved = [view('all'), view('projects')]

describe('the drafts kept for views (third audit, canvas-views 13)', () => {
  it('keeps a draft by its view, and drops it when it comes back to what is saved', () => {
    const drafts = withDraft({}, view('all', 'board'), saved)
    expect(drafts).toEqual({ all: view('all', 'board') })
    expect(withDraft(drafts, view('all'), saved)).toEqual({})
  })

  it('keeps a new view, which nothing saved holds, as a draft', () => {
    expect(withDraft({}, view('new'), saved)).toEqual({ new: view('new') })
  })

  it('lists the saved views as their drafts show them, marked, then the new views', () => {
    const drafts = { projects: view('projects', 'board'), new: view('new') }
    expect(viewTabs(saved, drafts)).toEqual([
      { view: view('all'), unsaved: false },
      { view: view('projects', 'board'), unsaved: true },
      { view: view('new'), unsaved: true }
    ])
  })

  it('shows the draft of the view chosen, else the view saved, else the first one', () => {
    const drafts = { projects: view('projects', 'board'), new: view('new') }
    expect(shownView(saved, drafts, 'projects')).toEqual(view('projects', 'board'))
    expect(shownView(saved, drafts, 'all')).toEqual(view('all'))
    expect(shownView(saved, drafts, 'new')).toEqual(view('new'))
    expect(shownView(saved, drafts, 'gone')).toEqual(view('all'))
    expect(shownView([], { new: view('new') }, null)).toEqual(view('new'))
    expect(shownView([], {}, null)).toBeNull()
  })

  describe('while Stone runs', () => {
    beforeEach(() => useViewDrafts.setState({ drafts: {} }))

    it('holds a draft until it is dropped', () => {
      useViewDrafts.getState().hold(view('all', 'board'), saved)
      expect(useViewDrafts.getState().drafts).toEqual({ all: view('all', 'board') })
      useViewDrafts.getState().drop('all')
      expect(useViewDrafts.getState().drafts).toEqual({})
    })
  })
})

describe('the drafts kept for views, for any change (third audit, canvas-views 13)', () => {
  it('lists every saved view once and every new draft after them', () => {
    const kinds = fc.constantFrom<SavedView['kind']>('table', 'board', 'list')
    const ids = fc.uniqueArray(fc.constantFrom('a', 'b', 'c', 'd', 'e'), { maxLength: 5 })
    fc.assert(
      fc.property(ids, fc.array(fc.tuple(fc.constantFrom('a', 'b', 'c', 'd', 'e', 'f'), kinds)), (savedIds, edits) => {
        const views = savedIds.map((id) => view(id))
        const drafts = edits.reduce((held, [id, kind]) => withDraft(held, view(id, kind), views), {})
        const tabs = viewTabs(views, drafts)
        expect(tabs.slice(0, views.length).map((tab) => tab.view.id)).toEqual(savedIds)
        const every = [...new Set([...savedIds, ...Object.keys(drafts)])]
        expect(tabs.map((tab) => tab.view.id).sort()).toEqual(every.sort())
        for (const tab of tabs) expect(tab.unsaved).toBe(tab.view.id in drafts)
      })
    )
  })
})
