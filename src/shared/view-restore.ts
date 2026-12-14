import type { SavedView } from './types'

/**
 * The saved views with a deleted one put back at `index`, its place before, or last when fewer are left; unchanged
 * when it is there already. Delete view took a view at once with no Undo (third audit, canvas-views 5).
 */
export function viewRestored(views: SavedView[], view: SavedView, index: number): SavedView[] {
  if (views.some((one) => one.id === view.id)) return views
  return [...views.slice(0, index), view, ...views.slice(index)]
}
