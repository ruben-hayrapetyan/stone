import { useStone } from './store'

/**
 * Open quick open with something already typed. Go to line is quick open with
 * `:` typed, as in VS Code, so a line jump lands in Back and Forward the way
 * any other jump does instead of going through CodeMirror's own panel.
 */
let initialQuery = ''

export function openQuickOpen(pane: number, query = ''): void {
  initialQuery = query
  useStone.getState().setQuickOpen(pane)
}

/** What to start with, once; the next plain open starts empty. */
export function takeInitialQuery(): string {
  const query = initialQuery
  initialQuery = ''
  return query
}

export function goToLine(): boolean {
  openQuickOpen(useStone.getState().activePane, ':')
  return true
}
