/**
 * The control server: one JSON request per connection, one JSON reply.
 *
 * It listens on loopback with a token written beside it in the session folder,
 * because any page in any browser can reach a localhost port, and only the
 * terminal that launched this app can read the folder.
 */
import { app, BrowserWindow, Menu, type MenuItem } from 'electron'
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { parseChord } from './keys'
import type { Aim } from './points'
import {
  aimAt, click, consoleLog, ControlError, drag, dropFiles, evaluate, hover, locate, page, press, screenshot, scroll, settle, type
} from './driver'
import { clickPopupItem, dialogLog, externalLog, popupItems, popupLog, queueAnswers } from './stubs'

type Args = Record<string, any>

const controlled: BrowserWindow[] = []
let current: BrowserWindow | null = null

export function trackWindow(win: BrowserWindow): void {
  controlled.push(win)
  current = win
  win.on('closed', () => {
    controlled.splice(controlled.indexOf(win), 1)
    if (current === win) current = controlled.at(-1) ?? null
  })
}

function target(): BrowserWindow {
  if (!current || current.isDestroyed()) throw new ControlError('No window is open', 'app')
  return current
}

function modifierBits(mods: string | undefined): number {
  return mods ? parseChord(`${mods.split(',').join('+')}+a`, process.platform).modifiers : 0
}

/** Run an action, then report the toasts, errors, dialogs and outside effects it caused. */
async function withEvents(win: BrowserWindow, settleMs: number, act: () => Promise<unknown>): Promise<Args> {
  const mark = {
    toast: await page<number>(win, 'lastToastId'),
    log: consoleLog.length,
    dialog: dialogLog.length,
    external: externalLog.length,
    popup: popupLog.length
  }
  const result = (await act()) ?? {}
  await settle(win, settleMs)
  return {
    ...(typeof result === 'object' ? result : { value: result }),
    events: {
      toasts: await page(win, 'toastsSince', mark.toast),
      errors: consoleLog.slice(mark.log).filter((entry) => entry.level === 'error').map((entry) => entry.text),
      dialogs: dialogLog.slice(mark.dialog),
      external: externalLog.slice(mark.external),
      popups: popupLog.slice(mark.popup)
    }
  }
}

function menuItems(items: MenuItem[], prefix: string[] = []): { path: string; enabled: boolean }[] {
  return items.flatMap((item) => {
    if (item.type === 'separator') return []
    const here = [...prefix, item.label]
    return item.submenu ? menuItems(item.submenu.items, here) : [{ path: here.join(' > '), enabled: item.enabled }]
  })
}

function findMenuItem(items: MenuItem[], parts: string[]): MenuItem | null {
  const [head, ...rest] = parts
  const item = items.find((i) => i.label.toLowerCase() === head.toLowerCase())
  if (!item) return null
  if (rest.length === 0) return item
  return item.submenu ? findMenuItem(item.submenu.items, rest) : null
}

const verbs: Record<string, (args: Args) => Promise<unknown>> = {
  async status() {
    const win = target()
    const ready = await page<{ ready: boolean; vaultPath: string | null }>(win, 'ready')
    return {
      pid: process.pid,
      ready: ready.ready,
      vault: ready.vaultPath ? fs.realpathSync(ready.vaultPath) : null,
      userData: app.getPath('userData'),
      headless: process.env.STONE_CONTROL_HEADLESS === '1',
      windows: controlled.length
    }
  },

  snapshot: async (args) => ({ text: await page(target(), 'snapshot', { interactiveOnly: args.interactive, root: args.root }) }),
  text: async (args) => ({ text: await page(target(), 'text', args.target) }),
  state: async (args) => page(target(), 'state', args.keys ?? []),
  doc: async (args) => page(target(), 'doc', args.relPath ?? null),
  commands: async () => ({ commands: await page(target(), 'commands') }),

  run: async (args) => withEvents(target(), args.settle, () => page(target(), 'run', args.id, args.query ?? '')),
  call: async (args) =>
    withEvents(target(), args.settle, async () => ({ value: await page(target(), 'call', args.action, args.args ?? []) })),

  async click(args) {
    const win = target()
    const at = aimAt(await locate(win, args.target), args.at as Aim)
    return withEvents(win, args.settle, () =>
      click(win, at, { button: args.button, count: args.count, modifiers: modifierBits(args.mods) })
    )
  },

  async hover(args) {
    const win = target()
    const at = aimAt(await locate(win, args.target), args.at as Aim)
    return withEvents(win, args.settle, () => hover(win, at))
  },

  async scroll(args) {
    const win = target()
    const at = aimAt(await locate(win, args.target))
    return withEvents(win, args.settle, () => scroll(win, at, args.dx ?? 0, args.dy ?? 0))
  },

  async type(args) {
    const win = target()
    if (args.into) await click(win, aimAt(await locate(win, args.into)))
    return withEvents(win, args.settle, () => type(win, args.text))
  },

  async press(args) {
    const win = target()
    return withEvents(win, args.settle, async () => {
      for (let i = 0; i < (args.repeat ?? 1); i++) await press(win, args.chord)
    })
  },

  async drag(args) {
    const win = target()
    const from = aimAt(await locate(win, args.from))
    const to = aimAt(await locate(win, args.to), args.at as Aim)
    return withEvents(win, args.settle, () => drag(win, from, to, args.steps))
  },

  async dropFiles(args) {
    const win = target()
    const at = aimAt(await locate(win, args.target), args.at as Aim)
    return withEvents(win, args.settle, () => dropFiles(win, at, args.files.map((f: string) => path.resolve(f))))
  },

  async shot(args) {
    const win = target()
    const rect = args.target ? await locate(win, args.target) : undefined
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
    if (!args.path) return { items: menuItems(menu.items) }
    const item = findMenuItem(menu.items, String(args.path).split(/\s*>\s*/))
    if (!item) throw new ControlError(`No menu item "${args.path}"; \`stone-ctl menu\` lists them`, 'target')
    const win = target()
    return withEvents(win, args.settle, async () => item.click(undefined, win, win.webContents))
  },

  eval: async (args) => ({ value: await evaluate(target(), args.js) }),

  async resize(args) {
    target().setContentSize(args.width, args.height)
    return { width: args.width, height: args.height }
  },

  async wait(args) {
    const win = target()
    const deadline = Date.now() + (args.timeout ?? 5000)
    for (;;) {
      const present = await locate(win, args.target).then(() => true, (e) => {
        if (e instanceof ControlError && e.kind === 'target') return false
        throw e
      })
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

async function handle(request: { verb: string; args?: Args }): Promise<Args> {
  const verb = verbs[request.verb]
  if (!verb) return { ok: false, kind: 'input', error: `Unknown command "${request.verb}"` }
  try {
    const args = { settle: 200, ...(request.args ?? {}) }
    return { ok: true, result: await verb(args) }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const kind = error instanceof ControlError ? (error.kind === 'target' ? 'input' : 'app') : /Unknown key|no key/.test(message) ? 'input' : 'app'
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
