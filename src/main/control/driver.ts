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
import { pointIn, type Aim, type Rect } from '@shared/control-geometry'
import { chordEvents, keyEvents, parseChord, releaseEvents, typingStrokes, type CdpKeyEvent } from './keys'
import { logEntry, type LogEntry } from './log-text'
import { clickEvents, dragMoves, straightPath, DRAG_NUDGE, type Button, type MouseEvent, HOLD_BEAT_MS, holdBeats } from './mouse'
import { waitForPage } from './page-wait'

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
const loadCounts = new Map<number, number>()

/** How many documents have loaded in the window, so a command can tell that it reloaded. */
export function loadCount(win: BrowserWindow): number {
  return loadCounts.get(win.id) ?? 0
}

function cdp(win: BrowserWindow, method: string, params: Record<string, unknown> = {}): Promise<any> {
  return win.webContents.debugger.sendCommand(method, params)
}

function remember(entry: LogEntry): void {
  consoleLog.push(entry)
  if (consoleLog.length > 500) consoleLog.splice(0, consoleLog.length - 500)
}

export function attachDriver(win: BrowserWindow): void {
  const dbg = win.webContents.debugger
  dbg.attach('1.3')
  const id = win.id
  dbg.on('message', (_event, method, params) => {
    if (method === 'Input.dragIntercepted') dragData.set(id, params.data)
    const entry = logEntry(method, params)
    if (entry) remember(entry)
  })
  // A command sent before the page has a renderer is never answered, so the
  // domains are switched on once the document exists, and again after a reload.
  win.webContents.on('dom-ready', () => {
    loadCounts.set(id, (loadCounts.get(id) ?? 0) + 1)
    void cdp(win, 'Runtime.enable').catch(() => undefined)
    void cdp(win, 'Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => undefined)
  })
}

/**
 * Run JavaScript in the page and return its value. This goes through the
 * debugger rather than `executeJavaScript`, which waits for the page to finish
 * loading and so never answers while anything is still loading.
 */
export async function evaluate(win: BrowserWindow, expression: string, options: { repl?: boolean } = {}): Promise<unknown> {
  if (options.repl) return evaluateAsConsole(win, expression)
  const reply = await cdp(win, 'Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true })
  throwIfFailed(reply)
  return reply.result.value
}

const CONSOLE_GROUP = 'stone-ctl-eval'

/**
 * Run code the way the DevTools console does, where each call may declare
 * names again. That mode hands back a promise the code gives as it is, which
 * answered `{}`, so a promise is waited for here (decision 128).
 */
async function evaluateAsConsole(win: BrowserWindow, expression: string): Promise<unknown> {
  const reply = await cdp(win, 'Runtime.evaluate', {
    expression,
    awaitPromise: true,
    objectGroup: CONSOLE_GROUP,
    userGesture: true,
    replMode: true
  })
  try {
    throwIfFailed(reply)
    const { objectId, subtype } = reply.result
    if (objectId === undefined) return reply.result.value
    const settled =
      subtype === 'promise'
        ? await cdp(win, 'Runtime.awaitPromise', { promiseObjectId: objectId, returnByValue: true })
        : await cdp(win, 'Runtime.callFunctionOn', { objectId, functionDeclaration: 'function () { return this }', returnByValue: true })
    throwIfFailed(settled)
    return settled.result.value
  } finally {
    await cdp(win, 'Runtime.releaseObjectGroup', { objectGroup: CONSOLE_GROUP })
  }
}

function throwIfFailed(reply: { exceptionDetails?: { text: string; exception?: { description?: string } } }): void {
  const details = reply.exceptionDetails
  if (details) throw new ControlError(details.exception?.description ?? details.text, 'app')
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

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/** Wait for a page that reloaded to answer again with the app in it booted, or for its window to close. */
export async function waitForBridge(win: BrowserWindow, timeoutMs = 15_000): Promise<void> {
  const window = {
    isClosed: () => win.isDestroyed(),
    booted: () => page<{ ready: boolean }>(win, 'ready').then((state) => state.ready)
  }
  const outcome = await waitForPage(window, { now: Date.now, sleep: wait }, timeoutMs)
  if (outcome === 'timed out') throw new ControlError('The window did not finish loading', 'app')
}

export interface Located {
  box: Rect
  point: { x: number; y: number }
}

/**
 * Find a target. With `hit`, the point is one where a click really reaches the
 * element, after scrolling it into view; without, it is the box's own point.
 */
export async function locate(win: BrowserWindow, target: string, options: { aim?: Aim; hit?: boolean } = {}): Promise<Located> {
  const point = /^(\d+(?:\.\d+)?),\s*(\d+(?:\.\d+)?)$/.exec(target.trim())
  if (point) {
    const at = { x: Number(point[1]), y: Number(point[2]) }
    return { box: { ...at, width: 0, height: 0 }, point: at }
  }
  const found = await page<{ box: Rect; point: { x: number; y: number } | null }>(win, 'locate', target, options)
  return { box: found.box, point: found.point ?? pointIn(found.box, options.aim ?? 'center') }
}

async function mouse(win: BrowserWindow, event: MouseEvent): Promise<void> {
  await cdp(win, 'Input.dispatchMouseEvent', event as unknown as Record<string, unknown>)
}

export async function click(
  win: BrowserWindow,
  at: { x: number; y: number },
  options: { button?: Button; count?: number; modifiers?: number } = {}
): Promise<void> {
  for (const event of clickEvents(at, options)) await mouse(win, event)
}

export async function hover(win: BrowserWindow, at: { x: number; y: number }): Promise<void> {
  await mouse(win, { type: 'mouseMoved', ...at, modifiers: 0 })
}

export async function scroll(win: BrowserWindow, at: { x: number; y: number }, deltaX: number, deltaY: number): Promise<void> {
  await cdp(win, 'Input.dispatchMouseEvent', { type: 'mouseWheel', ...at, deltaX, deltaY })
}

async function sendKeys(win: BrowserWindow, events: CdpKeyEvent[]): Promise<void> {
  for (const event of events) await cdp(win, 'Input.dispatchKeyEvent', event as unknown as Record<string, unknown>)
}

/** Press a chord with the modifiers in `held` already down; gives back the modifiers down afterwards. */
export async function press(win: BrowserWindow, chord: string, held: number, hold: boolean): Promise<number> {
  const result = chordEvents(parseChord(chord, process.platform), held, hold)
  await sendKeys(win, result.events)
  return result.held
}

export async function release(win: BrowserWindow, held: number): Promise<void> {
  await sendKeys(win, releaseEvents(held))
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
  steps = 8,
  modifiers = 0,
  pauseMs?: number
): Promise<{ html: boolean }> {
  const moves = dragMoves(from, to, steps, modifiers)
  const [hover, press, nudge] = moves
  dragData.delete(win.id)
  await cdp(win, 'Input.setInterceptDrags', { enabled: true })
  try {
    for (const event of [hover, press, nudge]) await mouse(win, event)
    await wait(60)

    const data = dragData.get(win.id)
    if (data) {
      const start = { x: from.x + DRAG_NUDGE, y: from.y + DRAG_NUDGE }
      const path = straightPath(start, to, steps)
      const event = (type: string, p: { x: number; y: number }) =>
        cdp(win, 'Input.dispatchDragEvent', { type, x: p.x, y: p.y, data, modifiers })
      await event('dragEnter', path[0])
      for (const point of path) await event('dragOver', point)
      // Held still over the target first, for what opens or reacts to a hovering drag.
      for (let beat = 0; beat < holdBeats(pauseMs); beat++) {
        await wait(HOLD_BEAT_MS)
        await event('dragOver', to)
      }
      await event('drop', to)
      await mouse(win, moves[moves.length - 1])
      return { html: true }
    }

    for (const event of moves.slice(3)) await mouse(win, event)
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


/** Two frames and a pause, so the page has drawn what the last input did. */
export async function settle(win: BrowserWindow, ms: number): Promise<void> {
  await page(win, 'settle')
  await wait(ms)
}
