/**
 * Real input for a controlled window, through its own in-process debugger.
 *
 * Input goes in as the same events a person's hands produce, so React's
 * handlers, CodeMirror's keymaps and HTML drag and drop all run as they would.
 * The debugger stays attached for the window's life, which is what keeps focus
 * emulation on: an invisible window is never the key window, and without it
 * the page would believe it had lost focus.
 */
import type { BrowserWindow } from 'electron'
import { keyEvents, parseChord, typingStrokes } from './keys'
import { pointIn, type Aim, type Rect } from './points'

export interface LogEntry {
  level: 'log' | 'info' | 'warning' | 'error'
  text: string
}

export class ControlError extends Error {
  constructor(
    message: string,
    readonly kind: 'target' | 'app'
  ) {
    super(message)
  }
}

export const consoleLog: LogEntry[] = []
const dragData = new Map<number, unknown>()

function cdp(win: BrowserWindow, method: string, params: Record<string, unknown> = {}): Promise<any> {
  return win.webContents.debugger.sendCommand(method, params)
}

function remember(entry: LogEntry): void {
  consoleLog.push(entry)
  if (consoleLog.length > 500) consoleLog.splice(0, consoleLog.length - 500)
}

function previewArgs(args: { value?: unknown; description?: string }[]): string {
  return args.map((a) => (a.value !== undefined ? String(a.value) : (a.description ?? ''))).join(' ')
}

export function attachDriver(win: BrowserWindow): void {
  const dbg = win.webContents.debugger
  dbg.attach('1.3')
  dbg.on('message', (_event, method, params) => {
    if (method === 'Runtime.consoleAPICalled') {
      const level = params.type === 'error' ? 'error' : params.type === 'warning' ? 'warning' : 'log'
      remember({ level, text: previewArgs(params.args) })
    } else if (method === 'Runtime.exceptionThrown') {
      const details = params.exceptionDetails
      remember({ level: 'error', text: details.exception?.description ?? details.text })
    } else if (method === 'Input.dragIntercepted') {
      dragData.set(win.id, params.data)
    }
  })
  // A command sent before the page has a renderer is never answered, so the
  // domains are switched on once the document exists, and again after a reload.
  win.webContents.on('dom-ready', () => {
    void cdp(win, 'Runtime.enable').catch(() => undefined)
    void cdp(win, 'Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => undefined)
  })
}

/**
 * Run JavaScript in the page and return its value. This goes through the
 * debugger rather than `executeJavaScript`, which waits for the page to finish
 * loading and so never answers while anything is still loading.
 */
export async function evaluate(win: BrowserWindow, expression: string): Promise<unknown> {
  const reply = await cdp(win, 'Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true })
  if (reply.exceptionDetails) {
    const details = reply.exceptionDetails
    throw new ControlError(details.exception?.description ?? details.text, 'app')
  }
  return reply.result.value
}

/** Call a function of the page's control bridge. */
export async function page<T>(win: BrowserWindow, name: string, ...args: unknown[]): Promise<T> {
  const reply = (await evaluate(
    win,
    `window.__stoneControl
      ? window.__stoneControl.invoke(${JSON.stringify(name)}, ${JSON.stringify(args)})
      : { ok: false, error: 'The page has not loaded its control bridge yet', kind: 'app' }`
  )) as { ok: boolean; value?: unknown; error?: string; kind?: 'target' | 'app' }
  if (!reply.ok) throw new ControlError(reply.error ?? 'The page failed', reply.kind ?? 'app')
  return reply.value as T
}

export async function locate(win: BrowserWindow, target: string): Promise<Rect> {
  const point = /^(\d+(?:\.\d+)?),\s*(\d+(?:\.\d+)?)$/.exec(target.trim())
  if (point) return { x: Number(point[1]), y: Number(point[2]), width: 0, height: 0 }
  const { box } = await page<{ box: Rect }>(win, 'locate', target)
  return box
}

const BUTTON_BITS = { left: 1, right: 2, middle: 4 } as const
type Button = keyof typeof BUTTON_BITS

async function mouse(win: BrowserWindow, type: string, x: number, y: number, extra: Record<string, unknown> = {}): Promise<void> {
  await cdp(win, 'Input.dispatchMouseEvent', { type, x, y, ...extra })
}

export async function click(
  win: BrowserWindow,
  at: { x: number; y: number },
  options: { button?: Button; count?: number; modifiers?: number } = {}
): Promise<void> {
  const button = options.button ?? 'left'
  const count = options.count ?? 1
  const modifiers = options.modifiers ?? 0
  await mouse(win, 'mouseMoved', at.x, at.y, { modifiers })
  for (let n = 1; n <= count; n++) {
    const press = { button, buttons: BUTTON_BITS[button], clickCount: n, modifiers }
    await mouse(win, 'mousePressed', at.x, at.y, press)
    await mouse(win, 'mouseReleased', at.x, at.y, { ...press, buttons: 0 })
  }
}

export async function hover(win: BrowserWindow, at: { x: number; y: number }): Promise<void> {
  await mouse(win, 'mouseMoved', at.x, at.y)
}

export async function scroll(win: BrowserWindow, at: { x: number; y: number }, deltaX: number, deltaY: number): Promise<void> {
  await mouse(win, 'mouseWheel', at.x, at.y, { deltaX, deltaY })
}

export async function press(win: BrowserWindow, chord: string): Promise<void> {
  for (const event of keyEvents(parseChord(chord, process.platform))) {
    await cdp(win, 'Input.dispatchKeyEvent', event as unknown as Record<string, unknown>)
  }
}

export async function type(win: BrowserWindow, text: string): Promise<void> {
  for (const stroke of typingStrokes(text, process.platform)) {
    if ('insertText' in stroke) {
      await cdp(win, 'Input.insertText', { text: stroke.insertText })
      continue
    }
    for (const event of keyEvents(stroke)) {
      await cdp(win, 'Input.dispatchKeyEvent', event as unknown as Record<string, unknown>)
    }
  }
}

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

function along(from: { x: number; y: number }, to: { x: number; y: number }, steps: number): { x: number; y: number }[] {
  return Array.from({ length: steps }, (_, i) => ({
    x: Math.round(from.x + ((to.x - from.x) * (i + 1)) / steps),
    y: Math.round(from.y + ((to.y - from.y) * (i + 1)) / steps)
  }))
}

/**
 * Drag from one point to another. An HTML drag is caught as it starts and
 * replayed as drag events, since Chromium's own drag session would hand the
 * pointer to the OS; anything else, a resizer or a canvas card, gets plain
 * moves with the button held.
 */
export async function drag(
  win: BrowserWindow,
  from: { x: number; y: number },
  to: { x: number; y: number },
  steps = 8
): Promise<{ html: boolean }> {
  dragData.delete(win.id)
  await cdp(win, 'Input.setInterceptDrags', { enabled: true })
  try {
    await mouse(win, 'mouseMoved', from.x, from.y)
    await mouse(win, 'mousePressed', from.x, from.y, { button: 'left', buttons: 1, clickCount: 1 })
    const start = { x: from.x + 6, y: from.y + 6 }
    await mouse(win, 'mouseMoved', start.x, start.y, { button: 'left', buttons: 1 })
    await wait(60)

    const data = dragData.get(win.id)
    if (data) {
      const path = along(start, to, steps)
      await cdp(win, 'Input.dispatchDragEvent', { type: 'dragEnter', x: path[0].x, y: path[0].y, data })
      for (const point of path) {
        await cdp(win, 'Input.dispatchDragEvent', { type: 'dragOver', x: point.x, y: point.y, data })
      }
      await cdp(win, 'Input.dispatchDragEvent', { type: 'drop', x: to.x, y: to.y, data })
      await mouse(win, 'mouseReleased', to.x, to.y, { button: 'left', buttons: 0, clickCount: 1 })
      return { html: true }
    }

    for (const point of along(start, to, steps)) {
      await mouse(win, 'mouseMoved', point.x, point.y, { button: 'left', buttons: 1 })
    }
    await mouse(win, 'mouseReleased', to.x, to.y, { button: 'left', buttons: 0, clickCount: 1 })
    return { html: false }
  } finally {
    dragData.delete(win.id)
    await cdp(win, 'Input.setInterceptDrags', { enabled: false }).catch(() => undefined)
  }
}

/** Drop files from outside the app, as if dragged in from Finder. */
export async function dropFiles(win: BrowserWindow, at: { x: number; y: number }, files: string[]): Promise<void> {
  const data = { items: [], files, dragOperationsMask: 1 }
  await cdp(win, 'Input.dispatchDragEvent', { type: 'dragEnter', x: at.x, y: at.y, data })
  await cdp(win, 'Input.dispatchDragEvent', { type: 'dragOver', x: at.x, y: at.y, data })
  await cdp(win, 'Input.dispatchDragEvent', { type: 'drop', x: at.x, y: at.y, data })
}

export async function screenshot(win: BrowserWindow, rect?: Rect): Promise<Buffer> {
  const area = rect && rect.width > 0 ? {
    x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height)
  } : undefined
  const image = await win.webContents.capturePage(area)
  return image.toPNG()
}

export function aimAt(rect: Rect, aim: Aim = 'center'): { x: number; y: number } {
  return pointIn(rect, aim)
}

/** Two frames and a pause, so the page has drawn what the last input did. */
export async function settle(win: BrowserWindow, ms: number): Promise<void> {
  await page(win, 'settle')
  await wait(ms)
}
