import { create } from 'zustand'
import type { SavedView } from '@shared/types'

/** The unsaved changes to each view, by the view's id; a new view is one until it is saved. */
export type ViewDrafts = Record<string, SavedView>

const same = (a: SavedView, b: SavedView | undefined): boolean => JSON.stringify(a) === JSON.stringify(b)

/** The drafts with `next` held, or dropped when it is the view as saved. */
export function withDraft(drafts: ViewDrafts, next: SavedView, saved: readonly SavedView[]): ViewDrafts {
  const { [next.id]: _replaced, ...others } = drafts
  return same(next, saved.find((view) => view.id === next.id)) ? others : { ...others, [next.id]: next }
}

/** The views' tabs: each saved view as its draft shows it, then the new views, each marked when it has a draft. */
export function viewTabs(saved: readonly SavedView[], drafts: ViewDrafts): { view: SavedView; unsaved: boolean }[] {
  const known = new Set(saved.map((view) => view.id))
  return [
    ...saved.map((view) => ({ view: drafts[view.id] ?? view, unsaved: view.id in drafts })),
    ...Object.values(drafts)
      .filter((draft) => !known.has(draft.id))
      .map((view) => ({ view, unsaved: true }))
  ]
}

/** The view on screen: the chosen one as its draft shows it, or the first tab when it is gone. */
export function shownView(saved: readonly SavedView[], drafts: ViewDrafts, activeId: string | null): SavedView | null {
  const tabs = viewTabs(saved, drafts)
  return (tabs.find((tab) => tab.view.id === activeId) ?? tabs[0])?.view ?? null
}

/**
 * The drafts while Stone runs. They were the view's own state, so switching to another view, or away from the views,
 * dropped the changes without a word (decision 575, the third audit's canvas-views 13).
 */
export const useViewDrafts = create<{
  drafts: ViewDrafts
  hold: (next: SavedView, saved: readonly SavedView[]) => void
  drop: (id: string) => void
}>((set) => ({
  drafts: {},
  hold: (next, saved) => set((state) => ({ drafts: withDraft(state.drafts, next, saved) })),
  drop: (id) =>
    set((state) => {
      const { [id]: _dropped, ...others } = state.drafts
      return { drafts: others }
    })
}))
