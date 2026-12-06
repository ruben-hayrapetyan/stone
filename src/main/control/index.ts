/**
 * Terminal control: `scripts/stone-ctl.mjs` launches Stone with
 * `STONE_CONTROL_DIR` set, and only then does any of this switch on.
 *
 * This module must be imported before anything else in main, because the
 * settings folder has to be moved before the single-instance lock and the
 * settings file are touched. A controlled app keeps its settings, window state
 * and lock in the session folder, so it never meets the user's own Stone.
 */
import { app, screen, type BrowserWindow, type BrowserWindowConstructorOptions } from 'electron'
import path from 'node:path'
import { attachDriver } from './driver'
import { outsideDisplays } from './placement'
import { startServer, trackWindow } from './server'
import { installStubs } from './stubs'

const dir = process.env.STONE_CONTROL_DIR ?? ''
export const controlMode = dir !== ''
const headless = controlMode && process.env.STONE_CONTROL_HEADLESS === '1'

if (controlMode) {
  app.setPath('userData', path.join(dir, 'user-data'))
  // An invisible or covered window is one Chromium would stop drawing and stop
  // running timers for, and then screenshots come back stale.
  app.commandLine.appendSwitch('disable-renderer-backgrounding')
  app.commandLine.appendSwitch('disable-background-timer-throttling')
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
}

// Hiding the Dock icon once the app is ready is too late: macOS has shown it
// and set it bouncing by then, on every launch. An accessory app never gets
// one, as long as it says so before launching finishes.
if (headless && process.platform === 'darwin') {
  app.on('will-finish-launching', () => app.setActivationPolicy('accessory'))
}

/** True for a copy of Stone driven by stone-ctl with its window hidden: it must not take over the screen. */
export function isHeadlessControl(): boolean {
  return headless
}

export function controlVault(): string | null {
  return controlMode ? process.env.STONE_CONTROL_VAULT || null : null
}

function controlSize(): { width: number; height: number } {
  const match = /^(\d+)x(\d+)$/.exec(process.env.STONE_CONTROL_SIZE ?? '')
  return match ? { width: Number(match[1]), height: Number(match[2]) } : { width: 1280, height: 820 }
}

export function controlWindowOptions(options: BrowserWindowConstructorOptions): BrowserWindowConstructorOptions {
  return {
    ...options,
    ...controlSize(),
    x: undefined,
    y: undefined,
    skipTaskbar: headless,
    // macOS otherwise pulls a window back onto a display, and a hidden one must stay off them all.
    enableLargerThanScreen: headless,
    webPreferences: {
      ...options.webPreferences,
      additionalArguments: ['--stone-control'],
      backgroundThrottling: false
    }
  }
}

/** Show a controlled window: invisible, click-through and off every display when headless, never taking focus. */
export function revealControlWindow(win: BrowserWindow): void {
  if (headless) {
    win.setOpacity(0)
    win.setIgnoreMouseEvents(true)
    win.setAlwaysOnTop(true, 'floating')
    const displays = screen.getAllDisplays().map((display) => display.bounds)
    const [width, height] = win.getSize()
    const at = outsideDisplays(displays, { width, height })
    win.setPosition(at.x, at.y)
  }
  win.showInactive()
}

export function attachControl(win: BrowserWindow): void {
  trackWindow(win)
  attachDriver(win)
}

export function startControl(): void {
  installStubs()
  startServer(dir)
}
