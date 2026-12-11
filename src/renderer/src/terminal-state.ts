import { Terminal, type ITheme } from '@xterm/xterm'
import { nextActive } from '@shared/terminal-tabs'
import { activeEditor } from './editor/insert'
import { describeError } from './lib/errors'
import { useStone } from './store'
import { IS_MAC } from './lib/keys'

/**
 * The terminal panel's tabs (PROGRESS.md decision 104), kept outside the store
 * like the problems list. Each tab's xterm lives here rather than in the
 * panel, so hiding the panel keeps what every terminal printed.
 */

export interface TerminalTab {
  id: string
  name: string
}

export interface TerminalPanelState {
  open: boolean
  tabs: TerminalTab[]
  active: string | null
  height: number
}

export const TERMINAL_FONT_SIZE = 13
const MIN_HEIGHT = 120

let current: TerminalPanelState = { open: false, tabs: [], active: null, height: 260 }
const listeners = new Set<() => void>()
const xterms = new Map<string, Terminal>()

export const terminalSnapshot = (): TerminalPanelState => current
export const xtermFor = (id: string): Terminal | undefined => xterms.get(id)

export function subscribeTerminal(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function change(next: TerminalPanelState): void {
  current = next
  for (const listener of listeners) listener()
}

const cssVar = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim()

export const terminalFont = (): string => cssVar('--font-mono') || 'Menlo, monospace'

/** The page's own colours, so a terminal follows the theme; ANSI colours stay xterm's. */
function theme(): ITheme {
  return {
    background: cssVar('--bg-page'),
    foreground: cssVar('--text'),
    cursor: cssVar('--text'),
    cursorAccent: cssVar('--bg-page'),
    selectionBackground: cssVar('--bg-selected-strong')
  }
}

/**
 * Chords the app answers keep reaching it from inside a terminal: Ctrl+`, F6 and Shift+F6, which move on to the
 * next part of the window as VS Code's do (decision 175), and on a Mac every Cmd chord.
 */
function leaveToApp(event: KeyboardEvent): boolean {
  if (event.type !== 'keydown') return true
  if (event.ctrlKey && event.code === 'Backquote') return false
  if (event.key === 'F6' && !event.ctrlKey && !event.altKey && !event.metaKey) return false
  return !(IS_MAC && event.metaKey)
}

export async function newTerminal(notePath: string | null): Promise<void> {
  const opened = await window.stone.terminal.open({ notePath, cols: 80, rows: 24 }).catch((err: unknown) => {
    useStone.getState().toast(describeError(err), 'error')
    return null
  })
  if (!opened) return
  const { id, name } = opened
  // xterm measures a character once, so the font has to be there first, not a fallback standing in for it.
  await document.fonts.load(`${TERMINAL_FONT_SIZE}px ${terminalFont()}`).catch(() => undefined)
  const early = endedEarly.get(id)
  if (early !== undefined) {
    endedEarly.delete(id)
    useStone.getState().toast(`The shell “${name}” ended as soon as it started${early ? ` (exit code ${early})` : ''}.`, 'error')
    return
  }
  const term = new Terminal({
    fontFamily: terminalFont(),
    fontSize: TERMINAL_FONT_SIZE,
    cursorBlink: true,
    scrollback: 5000,
    macOptionIsMeta: true,
    theme: theme()
  })
  term.onData((data) => window.stone.terminal.write(id, data))
  term.attachCustomKeyEventHandler(leaveToApp)
  xterms.set(id, term)
  change({ ...current, open: true, tabs: [...current.tabs, { id, name }], active: id })
}

// The terminal Ctrl+` is opening, if one is: a second press before it opened saw no tab and opened another (decision 170).
let opening: Promise<void> | null = null

export function toggleTerminal(): void {
  if (opening) return
  if (current.tabs.length === 0) {
    opening = newTerminal(null).finally(() => {
      opening = null
    })
    return
  }
  const open = !current.open
  change({ ...current, open })
  if (!open) activeEditor()?.focus()
}

export const showTerminalTab = (id: string): void => change({ ...current, open: true, active: id })

/** Shells whose tabs were closed, which may end with a signal's exit code and are not to be reported. */
const closing = new Set<string>()
/** Shells that ended before their tab was made, with their exit codes. */
const endedEarly = new Map<string, number>()

export const closeTerminal = (id: string): Promise<void> => {
  closing.add(id)
  return window.stone.terminal.close(id)
}

/** A shell that ends with an error says so, as VS Code's terminal does, rather than its tab just going (decision 163). */
function shellEnded(id: string, code: number): void {
  const asked = closing.delete(id)
  const tab = current.tabs.find((each) => each.id === id)
  if (!tab) {
    if (!asked) endedEarly.set(id, code)
    return
  }
  if (!asked && code !== 0) useStone.getState().toast(`The shell “${tab.name}” ended with exit code ${code}.`, 'error')
  removeTab(id)
}

export const setTerminalHeight = (height: number): void => change({ ...current, height: Math.max(MIN_HEIGHT, Math.round(height)) })

function removeTab(id: string): void {
  xterms.get(id)?.dispose()
  xterms.delete(id)
  const ids = current.tabs.map((tab) => tab.id)
  const tabs = current.tabs.filter((tab) => tab.id !== id)
  const wasOpen = current.open
  change({ ...current, tabs, active: nextActive(ids, id, current.active), open: tabs.length > 0 && current.open })
  if (wasOpen && tabs.length === 0) activeEditor()?.focus()
}

/** Feeds each terminal its shell's output, closes the tab of a shell that ends, and follows the theme. */
export function followTerminals(): () => void {
  const offData = window.stone.terminal.onData(({ id, data }) => xterms.get(id)?.write(data))
  const offExit = window.stone.terminal.onExit(({ id, code }) => shellEnded(id, code))
  const retheme = (): void => {
    for (const term of xterms.values()) term.options.theme = theme()
  }
  const observer = new MutationObserver(retheme)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] })
  const scheme = window.matchMedia('(prefers-color-scheme: dark)')
  scheme.addEventListener('change', retheme)
  return () => {
    offData()
    offExit()
    observer.disconnect()
    scheme.removeEventListener('change', retheme)
  }
}
