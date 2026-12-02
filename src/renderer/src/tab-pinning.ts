import { useStone } from './store'
import { pinTab, unpinTab } from './lib/tab-pins'

/** Pin or unpin a tab, keeping the tab in front where it is. */
export function setTabPinned(paneIndex: number, tabId: string, pinned: boolean): void {
  useStone.setState((state) => {
    const pane = state.panes[paneIndex]
    if (!pane) return {}
    const front = pane.tabs[pane.active]
    const tabs = pinned ? pinTab(pane.tabs, tabId) : unpinTab(pane.tabs, tabId)
    if (tabs === pane.tabs) return {}
    const panes = state.panes.map((p, i) => (i === paneIndex ? { ...p, tabs, active: tabs.findIndex((t) => t.id === front?.id) } : p))
    return { panes }
  })
}

export function toggleActiveTabPin(): void {
  const { panes, activePane } = useStone.getState()
  const tab = panes[activePane]?.tabs[panes[activePane].active]
  if (tab) setTabPinned(activePane, tab.id, !tab.pinned)
}
