import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent
} from 'react'
import '@xterm/xterm/css/xterm.css'
import '../styles/terminal.css'
import { gridSize, panelHeight, tabToFocus } from '@shared/terminal-tabs'
import {
  TERMINAL_FONT_SIZE,
  closeTerminal,
  newTerminal,
  setTerminalHeight,
  showTerminalTab,
  subscribeTerminal,
  terminalFont,
  terminalSnapshot,
  toggleTerminal,
  xtermFor
} from '../terminal-state'
import { IconPlus, IconX } from '../ui/icons'

/**
 * The terminal panel under the editor (PROGRESS.md decision 104), as VS
 * Code's: tabs along its top, one shell each. It stays in the page while
 * hidden, so nothing a terminal printed is lost by hiding it.
 */
export function TerminalPanel() {
  const panel = useSyncExternalStore(subscribeTerminal, terminalSnapshot)
  const [room, place] = useColumnHeight()
  if (panel.tabs.length === 0) return null
  const height = panelHeight(panel.height, room)

  const startResize = (event: ReactPointerEvent<HTMLDivElement>): void => {
    event.preventDefault()
    const startY = event.clientY
    const startHeight = height
    const move = (e: PointerEvent): void => setTerminalHeight(panelHeight(startHeight + startY - e.clientY, room))
    const up = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  return (
    <section ref={place} className="terminal-panel" hidden={!panel.open} style={{ height }} aria-label="Terminal">
      <div className="terminal-panel__resize" onPointerDown={startResize} aria-hidden="true" />
      <header className="terminal-panel__bar">
        <div className="terminal-panel__tabs" role="tablist">
          {panel.tabs.map((tab) => (
            <div
              key={tab.id}
              role="tab"
              className="terminal-panel__tab"
              aria-selected={tab.id === panel.active}
              tabIndex={tab.id === panel.active ? 0 : -1}
              onClick={() => showTerminalTab(tab.id)}
              onKeyDown={(event) => onTabKey(event, tab.id)}
            >
              <span className="terminal-panel__name">{tab.name}</span>
              <button
                type="button"
                className="terminal-panel__close"
                aria-label={`Close ${tab.name}`}
                onClick={(event) => {
                  event.stopPropagation()
                  void closeTerminal(tab.id)
                }}
              >
                <IconX size={10} />
              </button>
            </div>
          ))}
        </div>
        <button type="button" className="terminal-panel__action" aria-label="New terminal" title="New terminal (Ctrl+Shift+`)" onClick={() => void newTerminal(null)}>
          <IconPlus size={12} />
        </button>
        <button type="button" className="terminal-panel__action" aria-label="Hide the terminal panel" title="Hide (Ctrl+`)" onClick={toggleTerminal}>
          ⌄
        </button>
      </header>
      <div className="terminal-panel__views">
        {panel.tabs.map((tab) => (
          <TerminalView key={tab.id} id={tab.id} active={tab.id === panel.active} shown={panel.open} height={height} />
        ))}
      </div>
    </section>
  )
}

/**
 * The keys of a row of tabs (decision 175). The arrows only move the keyboard, since showing a terminal puts
 * the keyboard in its shell; Enter or Space shows the tab it is on.
 */
function onTabKey(event: ReactKeyboardEvent<HTMLDivElement>, id: string): void {
  if (event.target !== event.currentTarget) return
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    showTerminalTab(id)
    return
  }
  const row = [...(event.currentTarget.parentElement?.children ?? [])] as HTMLElement[]
  const to = tabToFocus(row.indexOf(event.currentTarget), row.length, event.key)
  if (to === null) return
  event.preventDefault()
  row[to].focus()
}

/** Room kept for xterm's scrollbar, which sits over the right edge of the text. */
const SCROLLBAR = 14

/** The height of the column the panel shares with the editor, followed as the window changes size. */
function useColumnHeight(): [number, (section: HTMLElement | null) => void] {
  const [room, setRoom] = useState(Infinity)
  const watching = useRef<ResizeObserver | null>(null)
  const place = useCallback((section: HTMLElement | null) => {
    watching.current?.disconnect()
    watching.current = null
    const column = section?.parentElement
    if (!column) return
    // What the editor and the panel share: the column less its padding and the gap between them.
    const measure = (): void => {
      const style = getComputedStyle(column)
      const taken = [style.paddingTop, style.paddingBottom, style.rowGap].map((value) => parseFloat(value) || 0)
      setRoom(column.clientHeight - taken.reduce((sum, value) => sum + value, 0))
    }
    const observer = new ResizeObserver(measure)
    observer.observe(column)
    watching.current = observer
  }, [])
  return [room, place]
}

/**
 * The width of one character and the height of one row. Once xterm has drawn,
 * its own grid says exactly; a measured string comes out slightly narrower,
 * which let the last column fall off the edge.
 */
function cellSize(host: HTMLElement, cols: number, rows: number): { width: number; height: number } {
  const screen = host.querySelector('.xterm-screen')?.getBoundingClientRect()
  if (screen && screen.width > 0 && screen.height > 0) return { width: screen.width / cols, height: screen.height / rows }
  const probe = document.createElement('span')
  probe.style.cssText = `position:absolute;visibility:hidden;white-space:pre;font-family:${terminalFont()};font-size:${TERMINAL_FONT_SIZE}px`
  probe.textContent = 'W'.repeat(64)
  host.append(probe)
  const box = probe.getBoundingClientRect()
  probe.remove()
  const row = host.querySelector('.xterm-rows > div')?.getBoundingClientRect().height
  return { width: box.width / 64, height: row || box.height }
}

function TerminalView({ id, active, shown, height }: { id: string; active: boolean; shown: boolean; height: number }) {
  const host = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const term = xtermFor(id)
    if (term && host.current && !term.element) term.open(host.current)
  }, [id])

  useEffect(() => {
    const element = host.current
    const term = xtermFor(id)
    if (!element || !term || !active || !shown) return
    const fit = (): void => {
      if (element.clientWidth === 0) return
      const style = getComputedStyle(element)
      const width = element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - SCROLLBAR
      const tall = element.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
      const { cols, rows } = gridSize(width, tall, cellSize(element, term.cols, term.rows))
      element.dataset.cols = String(cols)
      element.dataset.rows = String(rows)
      if (cols === term.cols && rows === term.rows) return
      term.resize(cols, rows)
      window.stone.terminal.resize(id, cols, rows)
    }
    fit()
    term.focus()
    const observer = new ResizeObserver(fit)
    observer.observe(element)
    return () => observer.disconnect()
  }, [id, active, shown, height])

  return <div className="terminal-panel__view" hidden={!active} ref={host} />
}
