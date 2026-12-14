import type { SavedView } from '@shared/types'
import { viewRestored } from '@shared/view-restore'
import { useStone } from './store'

/**
 * Delete a saved view, and say so with an Undo that puts it back where it stood and shows it again. It went at once,
 * filters, sorts and rollups with it, with no word (third audit, canvas-views 5).
 */
export async function deleteViewWithUndo(view: SavedView): Promise<void> {
  const store = useStone.getState()
  const index = store.settings?.savedViews.findIndex((one) => one.id === view.id) ?? -1
  if (index === -1) return
  await store.deleteView(view.id)
  store.toast(`Deleted the view “${view.name}”.`, 'success', { label: 'Undo', run: () => void putBack(view, index) })
}

async function putBack(view: SavedView, index: number): Promise<void> {
  const store = useStone.getState()
  await store.updateSettings({ savedViews: viewRestored(store.settings?.savedViews ?? [], view, index) })
  store.setActiveView(view.id)
}
