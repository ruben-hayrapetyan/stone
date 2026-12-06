import { useStone } from './store'
import { COLUMN_BOUNDS } from './components/ColumnResizer'
import { foldForWidth, panelFits } from './lib/panel-fold'

/**
 * Fold the side panel while the window is too narrow for it, and open it again
 * when there is room (`lib/panel-fold`). A panel the person opens or closes
 * meanwhile is theirs: it is not opened again for them.
 */
export function followWindowWidth(): () => void {
  let foldedForWidth = false
  let folding = false

  const fit = (): void => {
    const state = useStone.getState()
    const fits = panelFits({
      window: window.innerWidth,
      sidebar: state.sidebarOpen ? (state.settings?.sidebarWidth ?? COLUMN_BOUNDS.sidebar.reset) : 0,
      panel: state.settings?.inspectorWidth ?? COLUMN_BOUNDS.inspector.reset
    })
    const next = foldForWidth({ open: state.panelOpen, foldedForWidth }, fits)
    foldedForWidth = next.foldedForWidth
    if (next.open === state.panelOpen) return
    folding = true
    useStone.setState({ panelOpen: next.open })
    folding = false
  }

  const unsubscribe = useStone.subscribe((state, before) => {
    if (state.panelOpen !== before.panelOpen && !folding) foldedForWidth = false
    if (state.sidebarOpen !== before.sidebarOpen) fit()
  })
  window.addEventListener('resize', fit)
  fit()
  return () => {
    window.removeEventListener('resize', fit)
    unsubscribe()
  }
}
