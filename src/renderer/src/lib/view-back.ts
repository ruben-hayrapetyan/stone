import type { View } from '../store'

/**
 * The view Back returns to, or null when Back steps through the tab's history instead. The trash is laid over the
 * notes; the boards are a view of their own, so Back from them returns to the view they were opened from, a note
 * followed into a board among them (decision 640).
 */
export function viewBackTo(view: View, boardsOpenedFrom: View | null): View | null {
  if (view === 'trash') return 'notes'
  if (view === 'canvas') return boardsOpenedFrom ?? 'notes'
  return null
}
