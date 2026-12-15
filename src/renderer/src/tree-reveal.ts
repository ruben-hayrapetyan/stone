import { requestTree, type TreeRequest } from './lib/tree-requests'
import { useStone } from './store'

// The tree is drawn only in the notes view with the sidebar open, and listens once it has drawn.
const WAIT_FRAMES = 30

/**
 * Show a note or a folder in the file tree, bringing the tree out first if it is hidden, as VS Code's Reveal in
 * Explorer opens the explorer (decision 622).
 */
export function revealInTree(request: Extract<TreeRequest, { kind: 'reveal' | 'reveal-folder' }>): void {
  const state = useStone.getState()
  if (state.view !== 'notes') state.setView('notes')
  if (!state.sidebarOpen) state.toggleSidebar()
  let frames = 0
  const attempt = (): void => {
    if (!requestTree(request) && ++frames < WAIT_FRAMES) requestAnimationFrame(attempt)
  }
  attempt()
}
