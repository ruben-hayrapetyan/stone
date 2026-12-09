#!/usr/bin/env node
/**
 * stone-ctl: drive Stone from a terminal.
 *
 * `launch` starts a copy of Stone in control mode, with a settings folder and
 * (unless given one) a vault of its own, invisible unless `--visible`. Every
 * other command is sent to that copy over a local socket. `stone-ctl help`
 * lists them. Exit codes: 0 ok, 1 bad input or no such element, 2 Stone is not
 * running, 3 Stone failed.
 */
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { EXIT, Failure } from './lib/failure.mjs'
import { lockOwnerPid, realSystem, stopProcess } from './lib/processes.mjs'
import { readReply } from './lib/reply.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SESSION = path.resolve(process.env.STONE_CTL_DIR || path.join(os.tmpdir(), 'stone-ctl'))
const CONTROL_FILE = path.join(SESSION, 'control.json')
const LOG_FILE = path.join(SESSION, 'app.log')

const USER_DATA = path.join(SESSION, 'user-data')

const HELP = `stone-ctl: drive Stone from a terminal

Start and stop
  launch [--vault DIR] [--as-is] [--visible] [--size 1280x820] [--settings JSON] [--fresh] [--restart] [--no-build] [--timeout SECONDS]
  quit                                       returns once the app has exited, forcing it if it must
  status

Look
  snapshot [--interactive] [--root TARGET]   what is on screen, each line with a reference such as e12
  shot [FILE] [--target TARGET]              a PNG of the window, or of one element
  text TARGET                                an element's text
  state [KEY...]                             the app's state (a summary, or the store keys named)
  doc [PATH]                                 the open note's text, dirty flag and caret
  select ANCHOR [HEAD] [--text TEXT]         put the caret or a selection in the focused editor, its text replaced first
  tree                                       the vault's files on disk
  logs [--clear] | dialogs [--answer JSON]... [--clear] | external

Act as a person would
  click TARGET [--right|--middle] [--double|--triple|--count N] [--mods Shift,Mod] [--at top|bottom|left|right]
                                             lands where the element really is, or says what covers it
  hover TARGET
  type TEXT [--into TARGET]                  \\n presses Enter, \\t presses Tab, \\\\ types a backslash
  press CHORD [--repeat N] [--hold]          Mod+K, Shift+Tab, Escape, Mod+Shift+ArrowUp;
                                             --hold keeps its modifiers down for later presses
  release                                    let go of the modifiers --hold kept down
  drag FROM TO [--at top|bottom] [--steps N] [--mods Alt] [--pause MS]
                                             --pause holds still over TO before dropping
  drop-files TARGET FILE...                  as if dragged in from Finder
  scroll TARGET DY [--dx DX]
  wait TARGET [--gone] [--timeout MS]
  popup [--click LABEL]                      the last right-click menu Stone opened natively

Act through the app
  commands [FILTER]                          the command registry the palette uses
  run COMMAND-ID [--query TEXT]
  call ACTION [JSON-ARG...]                  a store action, e.g. call createNote '"Title"' '"Folder"'
  menu ["File > New note"]                   list the menu bar, or click an item
  eval JS                                    run JavaScript in the page
  resize 1440x900
  crash                                      crash the page, to see that Stone reloads it and says so

Targets
  e12                       a reference from a snapshot; it stays with its element while that is shown
  text=Exact words          has=part of the words     a bare word means text=
  css=.selector             label=aria-label, title or tooltip
  120,340                   a point in the window
  css=.sidebar__list >> text=Welcome    each part searched inside the one before

Every command takes --json. Actions report the toasts, errors, dialogs and
outside effects they caused. The session lives in $STONE_CTL_DIR
(default ${path.join(os.tmpdir(), 'stone-ctl')}).`

/** Flags that take no value, so they must not swallow the word after them. */
const BOOLEAN_FLAGS = new Set([
  'json', 'visible', 'fresh', 'restart', 'no-build', 'interactive', 'right', 'middle', 'double', 'triple', 'clear', 'gone', 'help', 'hold'
])

function parseArgv(argv) {
  const positional = []
  const flags = {}
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (!arg.startsWith('--')) {
      positional.push(arg)
      continue
    }
    const [name, inline] = arg.slice(2).split(/=(.*)/s)
    let value = true
    if (inline !== undefined) value = inline
    else if (!BOOLEAN_FLAGS.has(name) && argv[i + 1] !== undefined) value = argv[++i]
    flags[name] = flags[name] === undefined ? value : [].concat(flags[name], value)
  }
  return { positional, flags }
}

function need(value, what) {
  if (value === undefined || value === true) throw new Failure(`Missing ${what}. \`stone-ctl help\` shows usage.`, EXIT.input)
  return value
}

function parseJson(text, what) {
  try {
    return JSON.parse(text)
  } catch {
    throw new Failure(`${what} is not JSON: ${text}`, EXIT.input)
  }
}

function number(value) {
  return value === undefined ? undefined : Number(value)
}

function list(value) {
  return value === undefined ? [] : [].concat(value)
}

function readControl() {
  try {
    return JSON.parse(fs.readFileSync(CONTROL_FILE, 'utf8'))
  } catch {
    return null
  }
}

function send(verb, args = {}, timeoutMs = 90_000) {
  const control = readControl()
  if (!control) return Promise.reject(new Failure('Stone is not running; start it with `stone-ctl launch`', EXIT.notRunning))
  return new Promise((resolve, reject) => {
    const socket = net.connect(control.port, '127.0.0.1')
    let buffer = ''
    const timer = setTimeout(() => {
      socket.destroy()
      reject(new Failure(`Stone did not answer "${verb}" within ${timeoutMs / 1000}s`, EXIT.app))
    }, timeoutMs)
    socket.setEncoding('utf8')
    socket.on('connect', () => socket.write(JSON.stringify({ token: control.token, verb, args }) + '\n'))
    socket.on('data', (chunk) => (buffer += chunk))
    socket.on('error', () => {
      clearTimeout(timer)
      reject(new Failure('Stone is not running; start it with `stone-ctl launch`', EXIT.notRunning))
    })
    socket.on('end', () => {
      clearTimeout(timer)
      try {
        resolve(readReply(buffer, verb))
      } catch (failure) {
        reject(failure)
      }
    })
  })
}

const isAlive = (pid) => realSystem.isAlive(pid)

/**
 * The live process holding this session's settings folder, found from
 * Chromium's lock rather than control.json, which a copy that failed to start
 * or lost its socket may never have written.
 */
function lockOwner() {
  try {
    const pid = lockOwnerPid(fs.readlinkSync(path.join(USER_DATA, 'SingletonLock')))
    return pid !== null && isAlive(pid) ? pid : null
  } catch {
    return null
  }
}

/** Stop a process for certain, giving it `graceMs` to exit by itself first. */
async function stop(pid, graceMs) {
  const how = await stopProcess(pid, realSystem, { graceMs, termMs: 5000, killMs: 3000, pollMs: 100 })
  if (how === 'stuck') throw new Failure(`Stone (pid ${pid}) did not stop even when killed`, EXIT.app)
  return how
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function newestMtime(dir) {
  let newest = 0
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    newest = Math.max(newest, entry.isDirectory() ? newestMtime(full) : fs.statSync(full).mtimeMs)
  }
  return newest
}

function buildIsStale() {
  const outputs = ['out/main/index.js', 'out/preload/index.js', 'out/renderer/index.html'].map((p) => path.join(ROOT, p))
  if (!outputs.every((p) => fs.existsSync(p))) return true
  const built = Math.min(...outputs.map((p) => fs.statSync(p).mtimeMs))
  return newestMtime(path.join(ROOT, 'src')) > built
}

function build() {
  process.stderr.write('Building Stone…\n')
  const result = spawnSync('npm', ['run', 'build'], { cwd: ROOT, stdio: ['ignore', 2, 2] })
  if (result.status !== 0) throw new Failure('The build failed; its output is above', EXIT.app)
}

function tail(file, lines = 30) {
  try {
    return fs.readFileSync(file, 'utf8').trim().split('\n').slice(-lines).join('\n')
  } catch {
    return ''
  }
}

async function launch(flags) {
  const running = readControl()
  const runningPid = running && isAlive(running.pid) ? running.pid : lockOwner()
  if (runningPid !== null) {
    if (!flags.restart) throw new Failure(`Stone is already running here (pid ${runningPid}); use --restart`, EXIT.input)
    await quit()
  }
  fs.mkdirSync(SESSION, { recursive: true })
  fs.rmSync(CONTROL_FILE, { force: true })
  if (flags.fresh) fs.rmSync(USER_DATA, { recursive: true, force: true })
  fs.mkdirSync(USER_DATA, { recursive: true })

  if (flags.settings) {
    const file = path.join(USER_DATA, 'settings.json')
    const existing = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}
    fs.writeFileSync(file, JSON.stringify({ ...existing, ...parseJson(flags.settings, '--settings') }, null, 2))
  }

  const vault = path.resolve(flags.vault && flags.vault !== true ? flags.vault : path.join(SESSION, 'vault'))
  // --as-is leaves a missing or unreadable vault as it is, to see what Stone says about it.
  if (!flags['as-is']) fs.mkdirSync(vault, { recursive: true })

  if (!flags['no-build'] && buildIsStale()) build()

  const electron = createRequire(import.meta.url)('electron')
  const env = {
    ...process.env,
    STONE_CONTROL_DIR: SESSION,
    STONE_CONTROL_VAULT: vault,
    STONE_CONTROL_HEADLESS: flags.visible ? '0' : '1'
  }
  if (flags.size) env.STONE_CONTROL_SIZE = flags.size
  delete env.ELECTRON_RUN_AS_NODE

  const timeoutSeconds = flags.timeout === undefined ? 60 : Number(flags.timeout)
  if (!(timeoutSeconds > 0)) throw new Failure('--timeout is a number of seconds above 0', EXIT.input)

  const log = fs.openSync(LOG_FILE, 'w')
  const child = spawn(electron, [ROOT], { cwd: ROOT, env, detached: true, stdio: ['ignore', log, log] })
  let exit = null
  child.on('exit', (code, signal) => (exit = signal ?? `exit code ${code}`))
  child.unref()

  // A launch that gives up must not leave its app running, holding the session's lock.
  const giveUp = async (reason) => {
    if (isAlive(child.pid)) await stop(child.pid, 0).catch(() => undefined)
    fs.rmSync(CONTROL_FILE, { force: true })
    const logText = tail(LOG_FILE)
    return new Failure(`${reason}. ${logText ? `Its log:\n${logText}` : 'Its log is empty.'}`, EXIT.app)
  }

  // Interrupted while waiting (Ctrl-C, a closed terminal, a test runner's timeout), stone-ctl would exit and
  // leave a detached, invisible app holding the session. It stops that app first. The handlers go in before
  // the app is announced: a signal sent on seeing that line once killed stone-ctl outright (decision 134).
  const interrupted = async (signal) => {
    if (isAlive(child.pid)) await stop(child.pid, 0).catch(() => undefined)
    fs.rmSync(CONTROL_FILE, { force: true })
    process.exit(128 + os.constants.signals[signal])
  }
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP']
  for (const signal of signals) process.on(signal, interrupted)
  process.stderr.write(`Started Stone (pid ${child.pid}); waiting for it to be ready…\n`)
  try {
    const deadline = Date.now() + timeoutSeconds * 1000
    while (Date.now() < deadline) {
      if (!isAlive(child.pid)) throw await giveUp(`Stone exited while starting (${exit ?? 'no exit code'})`)
      const status = await send('status', {}, 5000).catch(() => null)
      if (status?.ready && (status.vault || flags['as-is'])) return { ...status, session: SESSION, log: LOG_FILE }
      await sleep(Math.min(250, Math.max(0, deadline - Date.now())))
    }
    throw await giveUp(`Stone did not become ready within ${timeoutSeconds}s`)
  } finally {
    for (const signal of signals) process.off(signal, interrupted)
  }
}

/** Quit, and return only once the app has exited; a copy without its control file is stopped by its lock. */
async function quit() {
  const control = readControl()
  const pid = control && isAlive(control.pid) ? control.pid : lockOwner()
  if (pid === null) {
    fs.rmSync(CONTROL_FILE, { force: true })
    throw new Failure('Stone is not running', EXIT.notRunning)
  }
  const asked = control?.pid === pid && (await send('quit', {}, 5000).then(() => true, () => false))
  const how = await stop(pid, asked ? 10_000 : 0)
  fs.rmSync(CONTROL_FILE, { force: true })
  return { quit: true, pid, how }
}

async function status() {
  if (!readControl()) {
    const orphan = lockOwner()
    if (orphan !== null) {
      throw new Failure(`Stone is running here without its control file (pid ${orphan}); \`stone-ctl quit\` stops it`, EXIT.notRunning)
    }
  }
  return send('status')
}

function walkVault(root, dir = root) {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name === '.stone' || entry.name === '.git' || entry.name === '.DS_Store') continue
    const full = path.join(dir, entry.name)
    const rel = path.relative(root, full)
    if (entry.isDirectory()) out.push(`${rel}/`, ...walkVault(root, full))
    else out.push(rel)
  }
  return out
}

/** Map a command line onto a request, or handle it here when it never needs the app. */
async function dispatch(verb, positional, flags) {
  const settle = number(flags.settle)
  const common = settle === undefined ? {} : { settle }
  switch (verb) {
    case 'launch':
      return launch(flags)
    case 'quit':
      return quit()
    case 'tree': {
      const status = await send('status')
      return { vault: status.vault, files: walkVault(status.vault) }
    }
    case 'status':
      return status()
    case 'external':
      return send(verb)
    case 'snapshot':
      return send('snapshot', { interactive: Boolean(flags.interactive), root: flags.root })
    case 'shot': {
      const file = path.resolve(positional[0] ?? path.join(SESSION, 'shots', `shot-${Date.now()}.png`))
      return send('shot', { file, target: flags.target })
    }
    case 'text':
      return send('text', { target: need(positional[0], 'a target') })
    case 'state':
      return send('state', { keys: positional })
    case 'doc':
      return send('doc', { relPath: positional[0] })
    case 'select': {
      const anchor = Number(need(positional[0], 'a position'))
      const head = positional[1] === undefined ? anchor : Number(positional[1])
      if (!Number.isInteger(anchor) || !Number.isInteger(head)) throw new Failure('select takes positions as whole numbers: select ANCHOR [HEAD]', EXIT.input)
      return send('select', { anchor, head, text: flags.text === undefined ? null : String(flags.text) })
    }
    case 'logs':
      return send('logs', { clear: Boolean(flags.clear) })
    case 'dialogs':
      return send('dialogs', {
        clear: Boolean(flags.clear),
        answers: flags.answer === undefined ? undefined : list(flags.answer).map((a) => parseJson(a, '--answer'))
      })
    case 'click':
      return send('click', {
        ...common,
        target: need(positional[0], 'a target'),
        button: flags.right ? 'right' : flags.middle ? 'middle' : 'left',
        count: flags.count !== undefined ? number(flags.count) : flags.triple ? 3 : flags.double ? 2 : 1,
        mods: flags.mods,
        at: flags.at
      })
    case 'hover':
      return send('hover', { ...common, target: need(positional[0], 'a target'), at: flags.at })
    case 'type':
      return send('type', { ...common, text: need(positional[0], 'the text to type'), into: flags.into })
    case 'press':
      return send('press', { ...common, chord: need(positional[0], 'a chord'), repeat: number(flags.repeat), hold: Boolean(flags.hold) })
    case 'release':
      return send('release', { ...common })
    case 'drag':
      return send('drag', {
        ...common,
        from: need(positional[0], 'where to drag from'),
        to: need(positional[1], 'where to drop'),
        at: flags.at,
        steps: number(flags.steps),
        mods: flags.mods,
        pause: number(flags.pause)
      })
    case 'drop-files':
      return send('dropFiles', { ...common, target: need(positional[0], 'a target'), files: positional.slice(1), at: flags.at })
    case 'scroll':
      return send('scroll', { ...common, target: need(positional[0], 'a target'), dy: number(positional[1]) ?? 300, dx: number(flags.dx) })
    case 'wait':
      return send('wait', { target: need(positional[0], 'a target'), gone: Boolean(flags.gone), timeout: number(flags.timeout) })
    case 'popup':
      return send('popup', { ...common, click: flags.click })
    case 'commands': {
      const { commands } = await send('commands')
      const filter = (positional[0] ?? '').toLowerCase()
      return { commands: commands.filter((c) => `${c.id} ${c.label}`.toLowerCase().includes(filter)) }
    }
    case 'run':
      return send('run', { ...common, id: need(positional[0], 'a command id'), query: flags.query })
    case 'call':
      return send('call', {
        ...common,
        action: need(positional[0], 'a store action'),
        args: positional.slice(1).map((a) => parseJson(a, 'Each argument'))
      })
    case 'menu':
      return send('menu', { ...common, path: positional[0] })
    case 'eval':
      return send('eval', { js: need(positional[0], 'JavaScript to run') })
    case 'crash':
      return send('crash', {})
    case 'resize': {
      const match = /^(\d+)x(\d+)$/.exec(need(positional[0], 'a size such as 1440x900'))
      if (!match) throw new Failure('A size looks like 1440x900', EXIT.input)
      return send('resize', { width: Number(match[1]), height: Number(match[2]) })
    }
    default:
      throw new Failure(`Unknown command "${verb}". \`stone-ctl help\` lists them.`, EXIT.input)
  }
}

function printEvents(events) {
  if (!events) return
  if (events.window) console.log(`  window ${events.window}`)
  for (const toast of events.toasts) console.log(`  toast (${toast.tone}): ${toast.message}`)
  for (const error of events.errors) console.log(`  error: ${error}`)
  for (const dialog of events.dialogs) {
    console.log(`  dialog ${dialog.kind}: ${dialog.title || dialog.message}${dialog.answered ? ` -> ${JSON.stringify(dialog.answer)}` : ' (cancelled)'}`)
  }
  for (const effect of events.external) console.log(`  ${effect.kind}: ${effect.target}`)
  for (const popup of events.popups) console.log(`  popup menu: ${popup.map((i) => i.label || i.role).join(' | ')}`)
}

function printHuman(verb, result) {
  switch (verb) {
    case 'snapshot':
    case 'text':
      console.log(result.text)
      return
    case 'tree':
      console.log(result.files.join('\n'))
      return
    case 'shot':
      console.log(result.file)
      return
    case 'commands':
      for (const c of result.commands) console.log(`${c.id.padEnd(26)} ${c.label}${c.keys.length ? `  [${c.keys.join(', ')}]` : ''}`)
      return
    case 'logs':
      for (const entry of result.logs) console.log(`${entry.level}: ${entry.text}`)
      return
    case 'popup':
      if (result.items === null) {
        console.log("No native menu is open. Stone's own menus are part of the page: `stone-ctl snapshot` shows them.")
        return
      }
      break
    case 'menu':
      if (result.items) {
        for (const item of result.items) console.log(`${item.path}${item.enabled ? '' : ' (disabled)'}${item.accelerator ? `  ${item.accelerator}` : ''}`)
        return
      }
      break
  }
  const { events, ...rest } = result
  if (events) {
    const value = rest.value !== undefined ? rest.value : Object.keys(rest).length ? rest : null
    console.log(value === null ? 'ok' : JSON.stringify(value, null, 2))
    printEvents(events)
  } else {
    console.log(JSON.stringify(result, null, 2))
  }
}

async function main() {
  const { positional, flags } = parseArgv(process.argv.slice(2))
  const [verb, ...rest] = positional
  if (!verb || verb === 'help' || flags.help) {
    console.log(HELP)
    return
  }
  try {
    const result = await dispatch(verb, rest, flags)
    if (flags.json) console.log(JSON.stringify(result))
    else printHuman(verb, result)
  } catch (error) {
    const code = error instanceof Failure ? error.code : EXIT.app
    const message = error instanceof Error ? error.message : String(error)
    if (flags.json) console.log(JSON.stringify({ error: message }))
    else console.error(message)
    process.exitCode = code
  }
}

await main()
