import { useEffect } from 'react'
import { create } from 'zustand'
import { isDocTarget, useStone } from '../store'
import { focusPaneEditor } from '../lib/pane-focus'
import { cycleIndex } from '../lib/tab-moves'
import { byRecency, firstHighlight, touchRecent } from '../lib/tab-recency'
import { tabLabel } from './Panes'

interface Switch {
  pane: number
  /** The pane's tabs, most recently used first; the current one is first. */
  tabs: { id: string; relPath: string }[]
  highlight: number
}

const useSwitch = create<{ open: Switch | null }>(() => ({ open: null }))

let recent: string[] = []

function activeTabId(): string | undefined {
  const { panes, activePane } = useStone.getState()
  const pane = panes[activePane]
  return pane?.tabs[pane.active]?.id
}

/** Ctrl+Tab and Ctrl+Shift+Tab: list the focused pane's tabs by use, one step from the current one. */
export function startTabSwitch(step: 1 | -1): void {
  const open = useSwitch.getState().open
  if (open) return move(step)
  const { panes, activePane } = useStone.getState()
  const current = activeTabId()
  if (current) recent = touchRecent(recent, current)
  const tabs = byRecency(panes[activePane]?.tabs ?? [], recent)
  if (tabs.length < 2) return
  useSwitch.setState({ open: { pane: activePane, tabs, highlight: firstHighlight(tabs.length, step) } })
}

function move(step: 1 | -1): void {
  const open = useSwitch.getState().open
  if (open) useSwitch.setState({ open: { ...open, highlight: cycleIndex(open.tabs.length, open.highlight, step) } })
}

function close(): void {
  useSwitch.setState({ open: null })
}

/** Open the tab at `index` in the list, or the highlighted one, and put the keyboard in it. */
function commit(index?: number): void {
  const open = useSwitch.getState().open
  if (!open) return
  close()
  const chosen = open.tabs[index ?? open.highlight]
  const at = useStone.getState().panes[open.pane]?.tabs.findIndex((tab) => tab.id === chosen.id) ?? -1
  if (at === -1) return
  useStone.getState().focusTab(open.pane, at)
  focusPaneEditor(open.pane, chosen.relPath)
}

const MODIFIER_KEYS = new Set(['Control', 'Meta', 'Alt', 'Shift'])

// While the list is up it owns the keyboard. These listeners stay attached and
// do nothing while it is closed: attached on opening, they could miss the
// release of a quick Ctrl+Tab, which arrives before an effect would run.
function onKeyDown(event: KeyboardEvent): void {
  if (!useSwitch.getState().open || MODIFIER_KEYS.has(event.key)) return
  event.preventDefault()
  event.stopPropagation()
  if (event.key === 'Tab') move(event.shiftKey ? -1 : 1)
  else if (event.key === 'ArrowDown') move(1)
  else if (event.key === 'ArrowUp') move(-1)
  else if (event.key === 'Enter') commit()
  else if (event.key === 'Escape') close()
}

/** Letting go of the last modifier picks the highlighted tab, as a quick Ctrl+Tab does. */
function onKeyUp(event: KeyboardEvent): void {
  if (!useSwitch.getState().open) return
  if (!event.ctrlKey && !event.metaKey && !event.altKey) commit()
}

export function TabSwitcher() {
  const open = useSwitch((s) => s.open)

  useEffect(() => {
    const first = activeTabId()
    if (first) recent = touchRecent(recent, first)
    const unsubscribe = useStone.subscribe(() => {
      const id = activeTabId()
      if (id) recent = touchRecent(recent, id)
    })
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp, true)
    window.addEventListener('blur', close)
    return () => {
      unsubscribe()
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp, true)
      window.removeEventListener('blur', close)
    }
  }, [])

  if (!open) return null

  return (
    <div className="overlay overlay--top" role="presentation" onMouseDown={close}>
      <ul className="palette tabswitch" role="listbox" aria-label="Recently used tabs">
        {open.tabs.map((tab, index) => {
          const folder = !isDocTarget(tab.relPath) && tab.relPath.includes('/') ? tab.relPath.slice(0, tab.relPath.lastIndexOf('/')) : ''
          return (
            <li
              key={tab.id}
              role="option"
              aria-selected={index === open.highlight}
              className="palette__row tabswitch__row"
              data-active={index === open.highlight}
              onMouseDown={(event) => {
                event.preventDefault()
                event.stopPropagation()
                commit(index)
              }}
            >
              <span className="palette__label tabswitch__name">{tabLabel(tab.relPath)}</span>
              {folder && <span className="palette__sub">{folder}</span>}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
