import { create } from 'zustand'
import { useStone } from '../store'
import { tabLabel } from './Panes'
import { IconPin, IconX } from '../ui/icons'

/**
 * VS Code's Open Editors: every tab in every split, in one list at the top of
 * the sidebar. Off until asked for, as it is in VS Code now; whether it is
 * shown is remembered.
 */

const SHOWN_KEY = 'stone.openEditors'

function readShown(): boolean {
  try {
    return localStorage.getItem(SHOWN_KEY) === 'on'
  } catch {
    return false
  }
}

export const useOpenEditors = create<{ shown: boolean }>(() => ({ shown: readShown() }))

export function toggleOpenEditors(): void {
  const shown = !useOpenEditors.getState().shown
  useOpenEditors.setState({ shown })
  try {
    localStorage.setItem(SHOWN_KEY, shown ? 'on' : 'off')
  } catch {
    // Not remembered; it is still shown for now.
  }
}

export function OpenEditors() {
  const shown = useOpenEditors((s) => s.shown)
  const panes = useStone((s) => s.panes)
  const activePane = useStone((s) => s.activePane)
  const dirty = useStone((s) => s.docs)
  const focusPane = useStone((s) => s.focusPane)
  const focusTab = useStone((s) => s.focusTab)
  const closeTab = useStone((s) => s.closeTab)

  if (!shown) return null
  const split = panes.length > 1

  return (
    <section className="open-editors" aria-label="Open editors">
      <div className="open-editors__title">Open editors</div>
      {panes.map((pane, p) => (
        <div key={pane.id} className="open-editors__group">
          {split && <div className="open-editors__split">Split {p + 1}</div>}
          {pane.tabs.map((tab, t) => (
            <div
              key={tab.id}
              className="open-editors__row"
              data-pane={p}
              data-active={p === activePane && t === pane.active}
              role="button"
              tabIndex={0}
              onClick={() => {
                focusPane(p)
                focusTab(p, t)
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return
                focusPane(p)
                focusTab(p, t)
              }}
            >
              {dirty[tab.relPath]?.dirty && <span className="tab__dot" />}
              <span className="truncate">{tabLabel(tab.relPath)}</span>
              {tab.pinned ? (
                <IconPin size={11} />
              ) : (
                <button
                  type="button"
                  className="open-editors__close"
                  aria-label={`Close ${tabLabel(tab.relPath)}`}
                  onClick={(event) => {
                    event.stopPropagation()
                    closeTab(p, tab.id)
                  }}
                >
                  <IconX size={11} />
                </button>
              )}
            </div>
          ))}
        </div>
      ))}
    </section>
  )
}
