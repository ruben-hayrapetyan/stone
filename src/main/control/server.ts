/**
 * The control server: one JSON request per connection, one JSON reply.
 *
 * It listens on loopback with a token written beside it in the session folder,
 * because any page in any browser can reach a localhost port, and only the
 * terminal that launched this app can read the folder.
 */
import { app, BrowserWindow, Menu, screen, type MenuItem } from 'electron'
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import type { Aim } from '@shared/control-geometry'
import {
  click, consoleLog, ControlError, drag, dropFiles, evaluate, hover, loadCount, locate, page, press, release, screenshot, scroll, settle, type,
  waitForBridge
} from './driver'
import { withEvents as reportEvents, type ActionPage } from './events'
import { parseChord, unescapeTyping } from './keys'
import { findMenuItem, listMenu, roleAction, type MenuNode } from './menu'
import { clickPopupItem, dialogLog, externalLog, popupItems, popupLog, queueAnswers } from './stubs'

type Args = Record<string, any>

const controlled: BrowserWindow[] = []
let current: BrowserWindow | null = null
/** Modifiers left down by `press --hold`, until `release`. */
let heldModifiers = 0

export function trackWindow(win: BrowserWindow): void {
  controlled.push(win)
  current = win
  win.on('closed', () => {
    controlled.splice(controlled.indexOf(win), 1)
    if (current === win) current = controlled.at(-1) ?? null
    heldModifiers = 0
  })
}

function target(): BrowserWindow {
  if (!current || current.isDestroyed()) throw new ControlError('No window is open', 'app')
  return current
}

function modifierBits(mods: string | undefined): number {
  return mods ? parseChord(`${mods.split(',').join('+')}+a`, process.platform).modifiers : 0
}

function actionPage(win: BrowserWindow): ActionPage {
  return {
    isClosed: () => win.isDestroyed(),
    loads: () => loadCount(win),
    call: (name, ...args) => page(win, name, ...args),
    settle: (ms) => settle(win, ms),
    waitUntilLoaded: () => waitForBridge(win)
  }
}

/** Run an action, then report the toasts, errors, dialogs and outside effects it caused. */
function withEvents(win: BrowserWindow, settleMs: number, act: () => Promise<unknown>): Promise<Args> {
  const sources = { console: consoleLog, dialogs: dialogLog, external: externalLog, popups: popupLog }
  return reportEvents(actionPage(win), sources, settleMs, act)
}

/** Where a pointer action should land: a point the element really receives. */
async function aimFor(win: BrowserWindow, target: string, at?: Aim): Promise<{ x: number; y: number }> {
  return (await locate(win, target, { aim: at, hit: true })).point
}

/**
 * Click a menu item. An item with a role is performed here, because on macOS
 * Electron leaves roles to the OS, which would send them to the key window,
 * and a controlled window never is one.
 */
function clickMenuItem(item: MenuItem, win: BrowserWindow, label: string): void {
  if (!item.role) {
    item.click(undefined, win, win.webContents)
    return
  }
  const action = roleAction(item.role)
  if (!action) throw new ControlError(`"${label}" is a menu of the OS itself (role ${item.role}), which stone-ctl can't press`, 'target')
  const contents = win.webContents as unknown as Record<string, () => void>
  if (action.on === 'window') win[action.method]()
  else if (action.on === 'page') contents[action.method].call(win.webContents)
  else if (action.on === 'zoom') win.webContents.setZoomLevel(action.step === null ? 0 : win.webContents.getZoomLevel() + action.step)
  else app[action.method]()
}

const verbs: Record<string, (args: Args) => Promise<unknown>> = {
  async status() {
    // An app whose last window closed is still running, and status must say so rather than fail.
    const win = current && !current.isDestroyed() ? current : null
    const ready = win ? await page<{ ready: boolean; vaultPath: string | null }>(win, 'ready') : { ready: false, vaultPath: null }
    return {
      pid: process.pid,
      ready: ready.ready,
      vault: ready.vaultPath ? fs.realpathSync(ready.vaultPath) : null,
      userData: app.getPath('userData'),
      headless: process.env.STONE_CONTROL_HEADLESS === '1',
      windows: controlled.length,
      shown: win ? win.isVisible() : false,
      window: win ? win.getBounds() : null,
      displays: screen.getAllDisplays().map((display) => display.bounds)
    }
  },

  snapshot: async (args) => ({ text: await page(target(), 'snapshot', { interactiveOnly: args.interactive, root: args.root }) }),
  text: async (args) => ({ text: await page(target(), 'text', args.target) }),
  state: async (args) => page(target(), 'state', args.keys ?? []),
  doc: async (args) => page(target(), 'doc', args.relPath ?? null),
  select: async (args) => page(target(), 'select', args.anchor, args.head, args.text ?? null),
  commands: async () => ({ commands: await page(target(), 'commands') }),

  run: async (args) => withEvents(target(), args.settle, () => page(target(), 'run', args.id, args.query ?? '')),
  call: async (args) =>
    withEvents(target(), args.settle, async () => ({ value: await page(target(), 'call', args.action, args.args ?? []) })),

  async click(args) {
    const win = target()
    const at = await aimFor(win, args.target, args.at)
    return withEvents(win, args.settle, () =>
      click(win, at, { button: args.button, count: args.count, modifiers: modifierBits(args.mods) })
    )
  },

  async hover(args) {
    const win = target()
    const at = await aimFor(win, args.target, args.at)
    return withEvents(win, args.settle, () => hover(win, at))
  },

  async scroll(args) {
    const win = target()
    const { point } = await locate(win, args.target)
    return withEvents(win, args.settle, () => scroll(win, point, args.dx ?? 0, args.dy ?? 0))
  },

  async type(args) {
    const win = target()
    if (args.into) await click(win, await aimFor(win, args.into))
    return withEvents(win, args.settle, () => type(win, unescapeTyping(String(args.text))))
  },

  async press(args) {
    const win = target()
    return withEvents(win, args.settle, async () => {
      for (let i = 0; i < (args.repeat ?? 1); i++) heldModifiers = await press(win, args.chord, heldModifiers, Boolean(args.hold))
    })
  },

  async release(args) {
    const win = target()
    return withEvents(win, args.settle, async () => {
      await release(win, heldModifiers)
      heldModifiers = 0
    })
  },

  async drag(args) {
    const win = target()
    const from = await aimFor(win, args.from)
    const to = await aimFor(win, args.to, args.at)
    return withEvents(win, args.settle, () => drag(win, from, to, args.steps, modifierBits(args.mods), args.pause))
  },

  async dropFiles(args) {
    const win = target()
    const at = await aimFor(win, args.target, args.at)
    return withEvents(win, args.settle, () => dropFiles(win, at, args.files.map((f: string) => path.resolve(f))))
  },

  async shot(args) {
    const win = target()
    const rect = args.target ? (await locate(win, args.target)).box : undefined
    const png = await screenshot(win, rect)
    fs.mkdirSync(path.dirname(args.file), { recursive: true })
    fs.writeFileSync(args.file, png)
    return { file: args.file, bytes: png.length }
  },

  async logs(args) {
    const entries = [...consoleLog]
    if (args.clear) consoleLog.length = 0
    return { logs: entries }
  },

  async dialogs(args) {
    if (args.answers) queueAnswers(args.answers)
    const entries = [...dialogLog]
    if (args.clear) dialogLog.length = 0
    return { dialogs: entries }
  },

  external: async () => ({ external: [...externalLog] }),

  async popup(args) {
    const win = target()
    if (!args.click) return { items: popupItems() }
    return withEvents(win, args.settle, async () => clickPopupItem(args.click, win.webContents))
  },

  async menu(args) {
    const menu = Menu.getApplicationMenu()
    if (!menu) throw new ControlError('The app has no menu', 'app')
    const items = menu.items as unknown as MenuNode[]
    if (!args.path) return { items: listMenu(items) }
    const item = findMenuItem(items, String(args.path)) as unknown as MenuItem | null
    if (!item) throw new ControlError(`No menu item "${args.path}"; \`stone-ctl menu\` lists them`, 'target')
    // A person can't choose a greyed item, so neither can stone-ctl (decision 634).
    if (!item.enabled) throw new ControlError(`"${args.path}" is greyed out: it does not apply to what is in front`, 'target')
    // With every window closed, as macOS leaves the app, the item is clicked as the menu bar would click it.
    if (!current || current.isDestroyed()) {
      if (item.role) throw new ControlError(`"${args.path}" needs a window, and none is open`, 'app')
      item.click(undefined, undefined, undefined)
      return { clicked: String(args.path) }
    }
    const win = target()
    return withEvents(win, args.settle, async () => clickMenuItem(item, win, String(args.path)))
  },

  eval: async (args) => ({ value: await evaluate(target(), args.js, { repl: true }) }),

  async crash() {
    target().webContents.forcefullyCrashRenderer()
    return { crashed: true }
  },

  async resize(args) {
    target().setContentSize(args.width, args.height)
    return { width: args.width, height: args.height }
  },

  async wait(args) {
    const win = target()
    const deadline = Date.now() + (args.timeout ?? 5000)
    for (;;) {
      const present = await page(win, 'exists', args.target).then(
        () => true,
        (e) => {
          if (e instanceof ControlError && e.kind === 'target') return false
          throw e
        }
      )
      if (present !== Boolean(args.gone)) return { waited: true }
      if (Date.now() > deadline) {
        throw new ControlError(`Timed out waiting for ${args.target} to ${args.gone ? 'go' : 'appear'}`, 'target')
      }
      await new Promise((r) => setTimeout(r, 100))
    }
  },

  async quit() {
    setTimeout(() => app.quit(), 50)
    return { quitting: true }
  }
}

/** Errors that mean the request itself was wrong, which exit with code 1. */
const INPUT_ERROR = /Unknown key|Unknown modifier|no key|click count/

async function handle(request: { verb: string; args?: Args }): Promise<Args> {
  const verb = verbs[request.verb]
  if (!verb) return { ok: false, kind: 'input', error: `Unknown command "${request.verb}"` }
  try {
    const args = { settle: 200, ...(request.args ?? {}) }
    return { ok: true, result: await verb(args) }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const kind = error instanceof ControlError ? (error.kind === 'target' ? 'input' : 'app') : INPUT_ERROR.test(message) ? 'input' : 'app'
    return { ok: false, kind, error: message }
  }
}

export function startServer(dir: string): void {
  const token = crypto.randomBytes(24).toString('hex')
  const server = net.createServer((socket) => {
    let buffer = ''
    socket.setEncoding('utf8')
    socket.on('data', (chunk) => {
      buffer += chunk
      const end = buffer.indexOf('\n')
      if (end < 0) return
      let request: { token?: string; verb: string; args?: Args }
      try {
        request = JSON.parse(buffer.slice(0, end))
      } catch {
        socket.end(JSON.stringify({ ok: false, kind: 'input', error: 'The request was not JSON' }) + '\n')
        return
      }
      if (request.token !== token) {
        socket.end(JSON.stringify({ ok: false, kind: 'input', error: 'Wrong token' }) + '\n')
        return
      }
      void handle(request).then((reply) => socket.end(JSON.stringify(reply) + '\n'))
    })
  })
  server.listen(0, '127.0.0.1', () => {
    const { port } = server.address() as net.AddressInfo
    const file = path.join(dir, 'control.json')
    fs.writeFileSync(file, JSON.stringify({ port, token, pid: process.pid }), { mode: 0o600 })
    app.on('will-quit', () => fs.rmSync(file, { force: true }))
  })
}
