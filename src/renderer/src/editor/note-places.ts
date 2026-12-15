import type { EditorView } from '@codemirror/view'
import { createTabPlaces } from '../lib/tab-places'
import { pageScroller } from './page-scroller'

/** The line at the top of each tab's page in each note it showed, to come back to when shown again (decision 626). */
export const tabTopLines = createTabPlaces<number>()

/** Where in the note the first line in sight in a view's page starts. */
export function firstLineInSight(view: EditorView): number {
  const above = pageScroller(view).getBoundingClientRect().top - view.documentTop
  return view.lineBlockAtHeight(Math.max(0, above)).from
}
